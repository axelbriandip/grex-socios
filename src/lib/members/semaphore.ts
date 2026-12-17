import {
  parseRequiredDocumentsConfig,
  parseSemaphoreRules,
} from "@/lib/settings-defaults";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type {
  MemberFinancialStatus,
  SemaphoreStatus,
} from "@/types/database";

const AR_TIMEZONE = "America/Argentina/Buenos_Aires";

export function getArgentinaDateString(referenceDate = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: AR_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(referenceDate);
}

function diffDaysBetweenIsoDates(laterIso: string, earlierIso: string): number {
  const later = Date.parse(`${laterIso}T00:00:00Z`);
  const earlier = Date.parse(`${earlierIso}T00:00:00Z`);
  return Math.floor((later - earlier) / 86_400_000);
}

/**
 * Calcula el estado documental según fecha de vencimiento y `medical_alert_days` (Sección 3.4).
 */
export function computeDocumentStatus(params: {
  hasFile: boolean;
  expiresAt: string | null;
  hasExpiration: boolean;
  alertDays: number;
  referenceDate?: Date;
}): {
  status: "missing" | "valid" | "expiring_soon" | "expired";
  daysUntilExpiration: number | null;
} {
  const { hasFile, expiresAt, hasExpiration, alertDays, referenceDate } = params;
  const todayIso = getArgentinaDateString(referenceDate);

  if (hasExpiration && expiresAt) {
    const daysLeft = diffDaysBetweenIsoDates(expiresAt, todayIso);
    if (daysLeft < 0) {
      return { status: "expired", daysUntilExpiration: daysLeft };
    }
    if (daysLeft <= alertDays) {
      return { status: "expiring_soon", daysUntilExpiration: daysLeft };
    }
    return { status: "valid", daysUntilExpiration: daysLeft };
  }

  if (hasFile) {
    return { status: "valid", daysUntilExpiration: null };
  }

  return { status: "missing", daysUntilExpiration: null };
}

export interface SemaphoreRecalcResult {
  memberId: string;
  financial_status: MemberFinancialStatus;
  semaphore_status: SemaphoreStatus;
  semaphore_reasons: string[];
}

/**
 * Recalcula en tiempo real `financial_status`, `semaphore_status` y
 * `semaphore_reasons` de un socio según `club_settings` (Secciones 3.3, 3.4, 3.5).
 * Usa `service_role` para ser invocable desde Server Actions, Cron Jobs y Webhooks.
 */
export async function recalculateMemberSemaphore(
  clubId: string,
  memberId: string,
  referenceDate = new Date()
): Promise<SemaphoreRecalcResult | null> {
  const admin = createAdminSupabaseClient();
  const todayIso = getArgentinaDateString(referenceDate);

  const [
    { data: member },
    { data: settings },
    { data: obligations },
    { data: documents },
  ] = await Promise.all([
    admin
      .from("members")
      .select("id, status")
      .eq("club_id", clubId)
      .eq("id", memberId)
      .maybeSingle(),
    admin
      .from("club_settings")
      .select("*")
      .eq("club_id", clubId)
      .maybeSingle(),
    admin
      .from("obligations")
      .select("id, status, due_date")
      .eq("club_id", clubId)
      .eq("member_id", memberId)
      .in("status", ["pending", "overdue"]),
    admin
      .from("member_documents")
      .select("doc_type, status, expires_at")
      .eq("club_id", clubId)
      .eq("member_id", memberId),
  ]);

  if (!member || !settings) {
    return null;
  }

  const docsConfig = parseRequiredDocumentsConfig(
    settings.required_documents_config
  );
  const rules = parseSemaphoreRules(settings.semaphore_rules);

  const unpaidList = obligations ?? [];
  const overdueList = unpaidList.filter(
    (o) => o.status === "overdue" || o.due_date < todayIso
  );
  const pendingList = unpaidList.filter(
    (o) => o.status === "pending" && o.due_date >= todayIso
  );

  // 1. Estado financiero (Sección 3.3)
  let maxDaysOverdue = 0;
  for (const ob of overdueList) {
    const days = Math.max(0, diffDaysBetweenIsoDates(todayIso, ob.due_date));
    if (days > maxDaysOverdue) {
      maxDaysOverdue = days;
    }
  }

  let financialStatus: MemberFinancialStatus = "up_to_date";
  if (overdueList.length > 0) {
    if (
      settings.days_to_suspended !== null &&
      maxDaysOverdue >= settings.days_to_suspended
    ) {
      financialStatus = "suspended";
    } else if (maxDaysOverdue >= settings.days_to_moroso) {
      financialStatus = "moroso";
    }
  }

  // 2. Evaluar documentos vigentes/por vencer/vencidos/faltantes (Sección 3.4)
  const docStatusByType = new Map<
    string,
    "missing" | "valid" | "expiring_soon" | "expired"
  >();
  for (const doc of documents ?? []) {
    let effectiveStatus = doc.status;
    if (doc.expires_at) {
      const daysUntilExpire = diffDaysBetweenIsoDates(doc.expires_at, todayIso);
      if (daysUntilExpire < 0) {
        effectiveStatus = "expired";
      } else if (daysUntilExpire <= settings.medical_alert_days) {
        effectiveStatus = "expiring_soon";
      } else {
        effectiveStatus = "valid";
      }
    }
    docStatusByType.set(doc.doc_type, effectiveStatus);
  }

  // 3. Evaluar Semáforo (Rojo > Amarillo > Verde — Sección 3.5)
  const redReasons: string[] = [];
  const yellowReasons: string[] = [];

  if (rules.red.inactive_triggers_red && member.status === "inactive") {
    redReasons.push("Socio inactivo / dado de baja");
  }

  if (rules.red.suspended_triggers_red && financialStatus === "suspended") {
    redReasons.push("Socio suspendido por mora prolongada");
  }

  if (overdueList.length >= rules.red.min_overdue_obligations) {
    redReasons.push(
      overdueList.length === 1
        ? "1 cuota vencida"
        : `${overdueList.length} cuotas vencidas`
    );
  }

  for (const docType of rules.red.critical_docs_expired_or_missing) {
    const cfg = docsConfig[docType];
    if (!cfg?.enabled) continue;
    const status = docStatusByType.get(docType) ?? "missing";
    if (status === "expired") {
      redReasons.push(`${cfg.label} vencido`);
    } else if (status === "missing") {
      redReasons.push(`${cfg.label} faltante`);
    }
  }

  for (const docType of rules.yellow.warn_docs_expiring_soon) {
    const cfg = docsConfig[docType];
    if (!cfg?.enabled || !cfg.has_expiration) continue;
    const status = docStatusByType.get(docType) ?? "missing";
    if (status === "expiring_soon") {
      yellowReasons.push(`${cfg.label} por vencer`);
    }
  }

  for (const docType of rules.yellow.warn_docs_missing) {
    const cfg = docsConfig[docType];
    if (!cfg?.enabled) continue;
    const status = docStatusByType.get(docType) ?? "missing";
    if (status === "missing") {
      yellowReasons.push(`Falta ${cfg.label}`);
    }
  }

  if (
    rules.yellow.pending_obligation_triggers_yellow &&
    pendingList.length > 0
  ) {
    yellowReasons.push(
      pendingList.length === 1
        ? "1 cuota emitida pendiente"
        : `${pendingList.length} cuotas emitidas pendientes`
    );
  }

  let semaphoreStatus: SemaphoreStatus = "green";
  let reasons: string[] = [];

  if (redReasons.length > 0) {
    semaphoreStatus = "red";
    reasons = redReasons;
  } else if (yellowReasons.length > 0) {
    semaphoreStatus = "yellow";
    reasons = yellowReasons;
  }

  await admin
    .from("members")
    .update({
      financial_status: financialStatus,
      semaphore_status: semaphoreStatus,
      semaphore_reasons: reasons,
    })
    .eq("club_id", clubId)
    .eq("id", memberId);

  return {
    memberId,
    financial_status: financialStatus,
    semaphore_status: semaphoreStatus,
    semaphore_reasons: reasons,
  };
}
