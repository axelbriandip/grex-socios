import QRCode from "qrcode";
import { requireMemberSession } from "@/lib/auth/session";
import { computeDocumentStatus } from "@/lib/members/semaphore";
import { signMemberQrToken } from "@/lib/portal/qr-token";
import { parseRequiredDocumentsConfig } from "@/lib/settings-defaults";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  DigitalCardClient,
  type PortalRequirementCheckItem,
} from "@/components/portal/digital-card-client";

interface MemberPortalPageProps {
  params: Promise<{ clubSlug: string }>;
}

function formatIsoToDdMmYyyy(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export default async function MemberPortalCardPage({
  params,
}: MemberPortalPageProps) {
  const { clubSlug } = await params;
  const { member, club, settings } = await requireMemberSession(clubSlug);
  const supabase = await createServerSupabaseClient();

  const [
    { data: memberCategories },
    { data: categories },
    { data: disciplines },
    { data: obligations },
    { data: documents },
  ] = await Promise.all([
    supabase
      .from("member_categories")
      .select("category_id")
      .eq("club_id", club.id)
      .eq("member_id", member.id),
    supabase
      .from("categories")
      .select("id, discipline_id, name")
      .eq("club_id", club.id),
    supabase.from("disciplines").select("id, name").eq("club_id", club.id),
    supabase
      .from("obligations")
      .select("id, status")
      .eq("club_id", club.id)
      .eq("member_id", member.id)
      .in("status", ["pending", "overdue"]),
    supabase
      .from("member_documents")
      .select("doc_type, file_path, expires_at, status")
      .eq("club_id", club.id)
      .eq("member_id", member.id),
  ]);

  const disciplineMap = new Map(
    (disciplines ?? []).map((d) => [d.id, d.name])
  );
  const categoryMap = new Map((categories ?? []).map((c) => [c.id, c]));

  const categoryLabels = (memberCategories ?? [])
    .map((mc) => {
      const cat = categoryMap.get(mc.category_id);
      if (!cat) return null;
      const disc = disciplineMap.get(cat.discipline_id);
      return disc ? `${disc} · ${cat.name}` : cat.name;
    })
    .filter((v): v is string => Boolean(v));

  // Generar token QR firmado HMAC-SHA256 + data URL nítido
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
    "http://localhost:3000";
  const token = signMemberQrToken(club.id, member.id);
  const verifyUrl = `${appUrl}/c/${club.slug}/verificar?t=${encodeURIComponent(token)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 240,
    margin: 1,
    color: { dark: "#0f172a", light: "#ffffff" },
  });

  // Armar detalle ítem por ítem (Cuotas + Documentación habilitada)
  const overdueCount = (obligations ?? []).filter(
    (o) => o.status === "overdue"
  ).length;
  const pendingCount = (obligations ?? []).filter(
    (o) => o.status === "pending"
  ).length;

  const requirements: PortalRequirementCheckItem[] = [
    {
      key: "cuotas",
      label: "Cuotas sociales y deportivas",
      state: overdueCount > 0 ? "error" : pendingCount > 0 ? "warn" : "ok",
      detail:
        overdueCount > 0
          ? `${overdueCount} cuota(s) vencida(s) pendiente(s) de pago`
          : pendingCount > 0
            ? `${pendingCount} cuota(s) emitida(s) dentro del plazo de pago`
            : "Al día sin cuotas vencidas",
    },
  ];

  const docsConfig = parseRequiredDocumentsConfig(
    settings.required_documents_config
  );
  const docByType = new Map((documents ?? []).map((d) => [d.doc_type, d]));
  let expiredMedicalDateFormatted: string | null = null;

  for (const [docType, cfg] of Object.entries(docsConfig)) {
    if (!cfg.enabled) continue;
    const row = docByType.get(docType);
    const computed = computeDocumentStatus({
      hasFile: Boolean(row?.file_path),
      expiresAt: row?.expires_at ?? null,
      hasExpiration: cfg.has_expiration,
      alertDays: settings.medical_alert_days,
    });

    if (
      docType === "apto_medico" &&
      computed.status === "expired" &&
      row?.expires_at
    ) {
      expiredMedicalDateFormatted = formatIsoToDdMmYyyy(row.expires_at);
    }

    const detail =
      computed.status === "valid"
        ? row?.expires_at
          ? `Vigente hasta el ${formatIsoToDdMmYyyy(row.expires_at)}`
          : "Cargado correctamente"
        : computed.status === "expiring_soon"
          ? `Por vencer el ${row?.expires_at ? formatIsoToDdMmYyyy(row.expires_at) : ""} (${computed.daysUntilExpiration ?? 0} días)`
          : computed.status === "expired"
            ? `Venció el ${row?.expires_at ? formatIsoToDdMmYyyy(row.expires_at) : "—"}`
            : "Faltante — presentar en secretaría";

    requirements.push({
      key: docType,
      label: cfg.label,
      state:
        computed.status === "valid"
          ? "ok"
          : computed.status === "expiring_soon"
            ? "warn"
            : "error",
      detail,
    });
  }

  return (
    <DigitalCardClient
      clubName={club.name}
      clubLogoUrl={club.logo_url}
      memberNumber={member.member_number}
      fullName={`${member.first_name} ${member.last_name}`}
      dni={member.dni}
      photoUrl={member.photo_url}
      categoryLabels={categoryLabels}
      semaphoreStatus={member.semaphore_status}
      qrDataUrl={qrDataUrl}
      requirements={requirements}
      expiredMedicalDateFormatted={expiredMedicalDateFormatted}
    />
  );
}
