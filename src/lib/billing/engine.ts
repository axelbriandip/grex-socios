import {
  getArgentinaDateString,
  recalculateMemberSemaphore,
} from "@/lib/members/semaphore";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

type ObligationInsert = Database["public"]["Tables"]["obligations"]["Insert"];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getDatePartsFromIso(iso: string): {
  year: number;
  month: number;
  day: number;
} {
  const [y, m, d] = iso.split("-").map(Number);
  return { year: y, month: m, day: d };
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function buildClampedIsoDate(
  year: number,
  month: number,
  targetDay: number
): string {
  const day = Math.min(Math.max(1, targetDay), lastDayOfMonth(year, month));
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function diffDaysIso(laterIso: string, earlierIso: string): number {
  const later = Date.parse(`${laterIso}T00:00:00Z`);
  const earlier = Date.parse(`${earlierIso}T00:00:00Z`);
  return Math.floor((later - earlier) / 86_400_000);
}

export interface MonthlyEmissionSummary {
  clubId: string;
  createdCount: number;
  skippedCount: number;
}

/**
 * Emisión idempotente de cuotas recurrentes (`monthly`, `semiannual`, `annual`)
 * para todos los socios `active` del club que tengan `member_fees` activos.
 */
export async function runMonthlyEmissionForClub(
  clubId: string,
  referenceDate = new Date()
): Promise<MonthlyEmissionSummary> {
  const admin = createAdminSupabaseClient();
  const todayIso = getArgentinaDateString(referenceDate);
  const { year: curYear, month: curMonth } = getDatePartsFromIso(todayIso);

  const [{ data: club }, { data: settings }] = await Promise.all([
    admin
      .from("clubs")
      .select("id, saas_status")
      .eq("id", clubId)
      .maybeSingle(),
    admin
      .from("club_settings")
      .select("*")
      .eq("club_id", clubId)
      .maybeSingle(),
  ]);

  if (!club || club.saas_status !== "active" || !settings) {
    return { clubId, createdCount: 0, skippedCount: 0 };
  }

  const [{ data: activeMembers }, { data: memberFees }, { data: feeConcepts }] =
    await Promise.all([
      admin
        .from("members")
        .select("id")
        .eq("club_id", clubId)
        .eq("status", "active"),
      admin
        .from("member_fees")
        .select("id, member_id, fee_concept_id, starts_at, ends_at")
        .eq("club_id", clubId)
        .eq("is_active", true),
      admin
        .from("fee_concepts")
        .select("*")
        .eq("club_id", clubId)
        .eq("is_active", true),
    ]);

  const activeMemberIds = new Set((activeMembers ?? []).map((m) => m.id));
  const conceptById = new Map((feeConcepts ?? []).map((fc) => [fc.id, fc]));

  if (activeMemberIds.size === 0 || !memberFees || memberFees.length === 0) {
    return { clubId, createdCount: 0, skippedCount: 0 };
  }

  // Cargar obligaciones recurrentes no anuladas del año actual para verificación de idempotencia en memoria
  const { data: existingObligations } = await admin
    .from("obligations")
    .select("member_id, fee_concept_id, period_year, period_month, status")
    .eq("club_id", clubId)
    .eq("kind", "recurrent")
    .neq("status", "voided");

  const existingKeys = new Set<string>();
  for (const ob of existingObligations ?? []) {
    if (ob.fee_concept_id && ob.period_year && ob.period_month) {
      existingKeys.add(
        `${ob.member_id}|${ob.fee_concept_id}|${ob.period_year}|${ob.period_month}`
      );
    }
  }

  const toInsert: ObligationInsert[] = [];
  const affectedMemberIds = new Set<string>();
  let skippedCount = 0;

  for (const mf of memberFees) {
    if (!activeMemberIds.has(mf.member_id)) continue;
    if (mf.starts_at && mf.starts_at > todayIso) continue;
    if (mf.ends_at && mf.ends_at < todayIso) continue;

    const concept = conceptById.get(mf.fee_concept_id);
    if (!concept || concept.periodicity === "one_time") continue;

    let periodYear = curYear;
    let periodMonth = curMonth;
    let issueDate = buildClampedIsoDate(
      curYear,
      curMonth,
      settings.emission_day
    );
    let dueDate = buildClampedIsoDate(curYear, curMonth, settings.due_day);

    if (
      concept.periodicity === "semiannual" ||
      concept.periodicity === "annual"
    ) {
      // Respeta fixed_start_date y fixed_due_date sin generar recobros mensuales intermedios
      if (!concept.fixed_start_date || !concept.fixed_due_date) {
        skippedCount += 1;
        continue;
      }
      // Solo se emite si la fecha de referencia llegó o superó fixed_start_date
      if (todayIso < concept.fixed_start_date) {
        skippedCount += 1;
        continue;
      }
      const startParts = getDatePartsFromIso(concept.fixed_start_date);
      periodYear = startParts.year;
      periodMonth = startParts.month;
      issueDate = concept.fixed_start_date;
      dueDate = concept.fixed_due_date;
    }

    const idempotencyKey = `${mf.member_id}|${concept.id}|${periodYear}|${periodMonth}`;
    if (existingKeys.has(idempotencyKey)) {
      skippedCount += 1;
      continue;
    }

    existingKeys.add(idempotencyKey);
    const baseAmount = round2(Number(concept.base_amount));

    toInsert.push({
      club_id: clubId,
      member_id: mf.member_id,
      fee_concept_id: concept.id,
      concept_name: concept.name,
      kind: "recurrent",
      period_year: periodYear,
      period_month: periodMonth,
      issue_date: issueDate,
      due_date: dueDate,
      base_amount: baseAmount,
      surcharge_amount: 0,
      total_amount: baseAmount,
      status: "pending",
    });
    affectedMemberIds.add(mf.member_id);
  }

  let createdCount = 0;
  if (toInsert.length > 0) {
    const { error } = await admin.from("obligations").insert(toInsert);
    if (error) {
      throw new Error(`Error al emitir cuotas del club: ${error.message}`);
    }
    createdCount = toInsert.length;

    for (const memberId of affectedMemberIds) {
      await recalculateMemberSemaphore(clubId, memberId, referenceDate);
    }
  }

  return { clubId, createdCount, skippedCount };
}

export interface DailyOverdueSummary {
  clubId: string;
  markedOverdueCount: number;
  surchargesAppliedCount: number;
  documentsUpdatedCount: number;
  membersRecalculatedCount: number;
}

/**
 * Chequeo diario de mora, recargo único post-vencimiento, vencimiento de
 * documentación (`valid` -> `expiring_soon` -> `expired`) y recálculo de semáforos.
 */
export async function runDailyOverdueAndStatusCheck(
  clubId: string,
  referenceDate = new Date()
): Promise<DailyOverdueSummary> {
  const admin = createAdminSupabaseClient();
  const todayIso = getArgentinaDateString(referenceDate);

  const { data: settings } = await admin
    .from("club_settings")
    .select("*")
    .eq("club_id", clubId)
    .maybeSingle();

  if (!settings) {
    return {
      clubId,
      markedOverdueCount: 0,
      surchargesAppliedCount: 0,
      documentsUpdatedCount: 0,
      membersRecalculatedCount: 0,
    };
  }

  const affectedMembers = new Set<string>();
  let markedOverdueCount = 0;
  let surchargesAppliedCount = 0;

  // 1. Obligaciones `pending` vencidas (`due_date < hoy`) -> `overdue` + recargo único
  const { data: newlyOverdue } = await admin
    .from("obligations")
    .select("id, member_id, base_amount, surcharge_amount, total_amount")
    .eq("club_id", clubId)
    .eq("status", "pending")
    .lt("due_date", todayIso);

  for (const ob of newlyOverdue ?? []) {
    const baseAmount = round2(Number(ob.base_amount));
    let surcharge = round2(Number(ob.surcharge_amount));

    if (surcharge === 0 && settings.late_fee_type !== "none") {
      const feeVal = Number(settings.late_fee_value);
      if (settings.late_fee_type === "percentage") {
        surcharge = round2(baseAmount * (feeVal / 100));
      } else if (settings.late_fee_type === "fixed_amount") {
        surcharge = round2(feeVal);
      }
      if (surcharge > 0) {
        surchargesAppliedCount += 1;
      }
    }

    const totalAmount = round2(baseAmount + surcharge);

    const { error } = await admin
      .from("obligations")
      .update({
        status: "overdue",
        surcharge_amount: surcharge,
        total_amount: totalAmount,
      })
      .eq("id", ob.id)
      .eq("club_id", clubId);

    if (!error) {
      markedOverdueCount += 1;
      affectedMembers.add(ob.member_id);
    }
  }

  // También agregar socios que ya tenían obligaciones `overdue` (por si cruzaron umbral Moroso -> Suspendido hoy)
  const { data: existingOverdue } = await admin
    .from("obligations")
    .select("member_id")
    .eq("club_id", clubId)
    .eq("status", "overdue");

  for (const row of existingOverdue ?? []) {
    affectedMembers.add(row.member_id);
  }

  // 2. Actualizar estados de documentos con fecha de vencimiento
  let documentsUpdatedCount = 0;
  const { data: docsWithExpiration } = await admin
    .from("member_documents")
    .select("id, member_id, expires_at, status")
    .eq("club_id", clubId)
    .not("expires_at", "is", null);

  for (const doc of docsWithExpiration ?? []) {
    if (!doc.expires_at) continue;
    const daysLeft = diffDaysIso(doc.expires_at, todayIso);
    const nextStatus =
      daysLeft < 0
        ? "expired"
        : daysLeft <= settings.medical_alert_days
          ? "expiring_soon"
          : "valid";

    if (nextStatus !== doc.status) {
      const { error } = await admin
        .from("member_documents")
        .update({ status: nextStatus })
        .eq("id", doc.id)
        .eq("club_id", clubId);

      if (!error) {
        documentsUpdatedCount += 1;
        affectedMembers.add(doc.member_id);
      }
    }
  }

  // 3. Recalcular financial_status y semáforo para todos los socios afectados
  for (const memberId of affectedMembers) {
    await recalculateMemberSemaphore(clubId, memberId, referenceDate);
  }

  return {
    clubId,
    markedOverdueCount,
    surchargesAppliedCount,
    documentsUpdatedCount,
    membersRecalculatedCount: affectedMembers.size,
  };
}

export interface FounderSettlementsCheckSummary {
  settlementsCreated: number;
  clubsSuspended: number;
}

/**
 * Liquidación mensual de Clubes Fundadores (3%) el día 1 (con aplicación de
 * notas de crédito CB-08) y suspensión automática el día 11+ (CB-09).
 */
export async function runFounderSettlementsCheck(
  referenceDate = new Date(),
  options?: { forceClosePreviousMonth?: boolean }
): Promise<FounderSettlementsCheckSummary> {
  const admin = createAdminSupabaseClient();
  const todayIso = getArgentinaDateString(referenceDate);
  const { year: curYear, month: curMonth, day: curDay } =
    getDatePartsFromIso(todayIso);

  let settlementsCreated = 0;
  let clubsSuspended = 0;

  // 1. Día 1 (o cierre manual): liquidar mes calendario anterior para clubes `founder_3pct`
  if (curDay === 1 || options?.forceClosePreviousMonth) {
    const prevYear = curMonth === 1 ? curYear - 1 : curYear;
    const prevMonth = curMonth === 1 ? 12 : curMonth - 1;
    const prevStartIso = `${String(prevYear).padStart(4, "0")}-${String(prevMonth).padStart(2, "0")}-01T00:00:00-03:00`;
    const curStartIso = `${String(curYear).padStart(4, "0")}-${String(curMonth).padStart(2, "0")}-01T00:00:00-03:00`;
    const dueDate = buildClampedIsoDate(curYear, curMonth, 10);

    const { data: founderClubs } = await admin
      .from("clubs")
      .select("id")
      .eq("plan_type", "founder_3pct");

    for (const club of founderClubs ?? []) {
      const { data: existingSettlement } = await admin
        .from("founder_settlements")
        .select("id")
        .eq("club_id", club.id)
        .eq("period_year", prevYear)
        .eq("period_month", prevMonth)
        .maybeSingle();

      if (existingSettlement) continue;

      const [{ data: periodReceipts }, { data: pendingCredits }] =
        await Promise.all([
          admin
            .from("receipts")
            .select("id, total_amount, status")
            .eq("club_id", club.id)
            .gte("created_at", prevStartIso)
            .lt("created_at", curStartIso),
          admin
            .from("founder_credit_notes")
            .select("id, credit_amount")
            .eq("club_id", club.id)
            .is("applied_settlement_id", null),
        ]);

      let grossCollected = 0;
      let voidedSamePeriod = 0;
      for (const r of periodReceipts ?? []) {
        const amt = Number(r.total_amount);
        if (r.status === "confirmed") {
          grossCollected += amt;
        } else if (r.status === "voided") {
          voidedSamePeriod += amt;
        }
      }

      grossCollected = round2(grossCollected);
      voidedSamePeriod = round2(voidedSamePeriod);

      const priorCreditsApplied = round2(
        (pendingCredits ?? []).reduce(
          (acc, note) => acc + Number(note.credit_amount),
          0
        )
      );

      // Base neta cobrada (confirmados del período) y comisión 3% descontando créditos CB-08
      const netBaseAmount = grossCollected;
      const rawCommission = round2(netBaseAmount * 0.03);
      const commissionAmount = Math.max(
        0,
        round2(rawCommission - priorCreditsApplied)
      );

      const { data: inserted, error } = await admin
        .from("founder_settlements")
        .insert({
          club_id: club.id,
          period_year: prevYear,
          period_month: prevMonth,
          gross_collected: grossCollected,
          voided_same_period: voidedSamePeriod,
          prior_credits_applied: priorCreditsApplied,
          net_base_amount: netBaseAmount,
          commission_pct: 3.0,
          commission_amount: commissionAmount,
          status: commissionAmount === 0 ? "paid" : "pending",
          due_date: dueDate,
          paid_at: commissionAmount === 0 ? new Date().toISOString() : null,
        })
        .select("id")
        .single();

      if (!error && inserted) {
        settlementsCreated += 1;

        const creditIds = (pendingCredits ?? []).map((c) => c.id);
        if (creditIds.length > 0) {
          await admin
            .from("founder_credit_notes")
            .update({ applied_settlement_id: inserted.id })
            .in("id", creditIds);
        }
      }
    }
  }

  // 2. Día 11 o posterior: suspender clubes con liquidación Fundadores impaga (CB-09)
  if (curDay >= 11) {
    const { data: overdueSettlements } = await admin
      .from("founder_settlements")
      .select("id, club_id")
      .eq("status", "pending")
      .lt("due_date", todayIso);

    for (const settlement of overdueSettlements ?? []) {
      const { error: settlementErr } = await admin
        .from("founder_settlements")
        .update({ status: "overdue_suspended" })
        .eq("id", settlement.id);

      if (!settlementErr) {
        await admin
          .from("clubs")
          .update({ saas_status: "suspended_saas" })
          .eq("id", settlement.club_id);
        clubsSuspended += 1;
      }
    }
  }

  return { settlementsCreated, clubsSuspended };
}
