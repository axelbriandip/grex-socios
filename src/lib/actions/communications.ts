"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClubUser } from "@/lib/auth/session";
import { formatObligationPeriod } from "@/lib/billing/chronological";
import { sendEmail } from "@/lib/email/client";
import { computeDocumentStatus } from "@/lib/members/semaphore";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export type CommunicationSegment =
  | "all_active"
  | "morosos"
  | "docs"
  | "by_category";

export type CommunicationTemplateType =
  | "due_reminder"
  | "overdue_notice"
  | "medical_renewal"
  | "institutional";

const sendBulkSchema = z.object({
  segment: z.enum(["all_active", "morosos", "docs", "by_category"]),
  disciplineId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  templateType: z.enum([
    "due_reminder",
    "overdue_notice",
    "medical_renewal",
    "institutional",
  ]),
  subject: z
    .string()
    .trim()
    .min(3, "Ingresá un asunto de al menos 3 caracteres.")
    .max(160),
  body: z
    .string()
    .trim()
    .min(10, "El cuerpo del mensaje debe tener al menos 10 caracteres.")
    .max(5000),
});

export interface SendBulkResult {
  ok: boolean;
  message?: string;
  data?: {
    sentCount: number;
    omittedNoEmailCount: number;
    failedCount: number;
    simulated: boolean;
    failedDetails: string[];
  };
}

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function interpolateVariables(
  template: string,
  vars: {
    nombreSocio: string;
    detalleDeuda: string;
    totalAdeudado: string;
    linkPortal: string;
  }
): string {
  return template
    .replace(/\{Nombre_Socio\}/g, vars.nombreSocio)
    .replace(/\{Detalle_Deuda\}/g, vars.detalleDeuda)
    .replace(/\{Total_Adeudado\}/g, vars.totalAdeudado)
    .replace(/\{Link_Portal\}/g, vars.linkPortal);
}

/**
 * Envío masivo personalizado por Email (A-07, HU-09).
 * Respeta matriz RBAC:
 * - `admin`: todos los segmentos y plantillas.
 * - `treasurer`: solo avisos de deuda/vencimiento.
 * - `secretary`: avisos documentales y comunicados institucionales.
 */
export async function sendBulkCommunicationAction(
  input: z.input<typeof sendBulkSchema>
): Promise<SendBulkResult> {
  const { user, club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);

  const parsed = sendBulkSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revisá el asunto y el mensaje.",
    };
  }

  const { segment, disciplineId, categoryId, templateType, subject, body } =
    parsed.data;

  // Reglas RBAC estrictas por rol
  if (clubUser.role === "treasurer") {
    if (
      segment !== "morosos" ||
      (templateType !== "overdue_notice" && templateType !== "due_reminder")
    ) {
      return {
        ok: false,
        message:
          "El rol Tesorero solo tiene habilitado el envío de avisos de deuda y vencimientos.",
      };
    }
  }

  if (clubUser.role === "secretary") {
    if (
      segment === "morosos" ||
      templateType === "overdue_notice" ||
      templateType === "due_reminder"
    ) {
      return {
        ok: false,
        message:
          "El rol Secretario solo puede enviar avisos documentales y comunicados institucionales.",
      };
    }
  }

  const admin = createAdminSupabaseClient();

  const [
    { data: activeMembers },
    { data: memberCategories },
    { data: categories },
    { data: medicalDocs },
    { data: unpaidObligations },
  ] = await Promise.all([
    admin
      .from("members")
      .select(
        "id, first_name, last_name, email, guardian_email, financial_status"
      )
      .eq("club_id", club.id)
      .eq("status", "active"),
    admin
      .from("member_categories")
      .select("member_id, category_id")
      .eq("club_id", club.id),
    admin
      .from("categories")
      .select("id, discipline_id")
      .eq("club_id", club.id),
    admin
      .from("member_documents")
      .select("member_id, file_path, expires_at")
      .eq("club_id", club.id)
      .eq("doc_type", "apto_medico"),
    admin
      .from("obligations")
      .select(
        "member_id, concept_name, period_year, period_month, due_date, kind, total_amount, status"
      )
      .eq("club_id", club.id)
      .in("status", ["pending", "overdue"])
      .order("due_date", { ascending: true }),
  ]);

  const catDisciplineMap = new Map(
    (categories ?? []).map((c) => [c.id, c.discipline_id])
  );
  const memberCatIds = new Map<string, Set<string>>();
  const memberDiscIds = new Map<string, Set<string>>();

  for (const link of memberCategories ?? []) {
    const cSet = memberCatIds.get(link.member_id) ?? new Set<string>();
    cSet.add(link.category_id);
    memberCatIds.set(link.member_id, cSet);

    const dId = catDisciplineMap.get(link.category_id);
    if (dId) {
      const dSet = memberDiscIds.get(link.member_id) ?? new Set<string>();
      dSet.add(dId);
      memberDiscIds.set(link.member_id, dSet);
    }
  }

  const medDocByMember = new Map(
    (medicalDocs ?? []).map((d) => [d.member_id, d])
  );

  // Filtrar socios según el segmento elegido
  const targetMembers = (activeMembers ?? []).filter((m) => {
    if (segment === "all_active") return true;
    if (segment === "morosos") {
      return (
        m.financial_status === "moroso" || m.financial_status === "suspended"
      );
    }
    if (segment === "docs") {
      const doc = medDocByMember.get(m.id);
      const computed = computeDocumentStatus({
        hasFile: Boolean(doc?.file_path),
        expiresAt: doc?.expires_at ?? null,
        hasExpiration: true,
        alertDays: settings.medical_alert_days,
      });
      return (
        computed.status === "expired" ||
        computed.status === "expiring_soon" ||
        computed.status === "missing"
      );
    }
    if (segment === "by_category") {
      if (categoryId) {
        return memberCatIds.get(m.id)?.has(categoryId) ?? false;
      }
      if (disciplineId) {
        return memberDiscIds.get(m.id)?.has(disciplineId) ?? false;
      }
      return true;
    }
    return false;
  });

  if (targetMembers.length === 0) {
    return {
      ok: false,
      message: "No hay socios activos en el segmento seleccionado.",
    };
  }

  // Agrupar obligaciones impagas por socio
  const obsByMember = new Map<
    string,
    Array<{ label: string; amount: number; status: string }>
  >();
  for (const ob of unpaidObligations ?? []) {
    const list = obsByMember.get(ob.member_id) ?? [];
    list.push({
      label: `${ob.concept_name} (${formatObligationPeriod(ob)})`,
      amount: Number(ob.total_amount),
      status: ob.status,
    });
    obsByMember.set(ob.member_id, list);
  }

  const withEmail: Array<{
    member: (typeof targetMembers)[number];
    targetEmail: string;
  }> = [];
  let omittedNoEmailCount = 0;

  for (const m of targetMembers) {
    const targetEmail = (m.email || m.guardian_email || "").trim();
    if (targetEmail && targetEmail.includes("@")) {
      withEmail.push({ member: m, targetEmail });
    } else {
      omittedNoEmailCount += 1;
    }
  }

  if (withEmail.length === 0) {
    return {
      ok: false,
      message:
        "Ningún socio del segmento seleccionado tiene un correo electrónico válido cargado. Usá el listado de omitidos para contactarlos por WhatsApp.",
    };
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
    "http://localhost:3000";
  const portalUrl = `${appUrl}/c/${club.slug}/login`;

  let sentCount = 0;
  let failedCount = 0;
  let simulatedAny = false;
  const failedDetails: string[] = [];

  // Envío en lotes (chunks de 10) con Promise.allSettled
  const CHUNK_SIZE = 10;
  for (let i = 0; i < withEmail.length; i += CHUNK_SIZE) {
    const chunk = withEmail.slice(i, i + CHUNK_SIZE);
    const settled = await Promise.allSettled(
      chunk.map(async ({ member, targetEmail }) => {
        const memberObs = obsByMember.get(member.id) ?? [];
        const totalDebt = memberObs.reduce((acc, o) => acc + o.amount, 0);
        const detalleDeuda =
          memberObs.length > 0
            ? memberObs
                .map((o) => `• ${o.label}: ${formatArs(o.amount)}`)
                .join("\n")
            : "Sin cuotas adeudadas actualmente";

        const vars = {
          nombreSocio: `${member.first_name} ${member.last_name}`,
          detalleDeuda,
          totalAdeudado: formatArs(totalDebt),
          linkPortal: portalUrl,
        };

        const renderedSubject = interpolateVariables(subject, vars);
        const renderedBody = interpolateVariables(body, vars);
        const htmlBody = escapeHtml(renderedBody).replace(/\n/g, "<br/>");

        const res = await sendEmail({
          to: targetEmail,
          subject: renderedSubject,
          text: renderedBody,
          html: `
            <div style="font-family: sans-serif; line-height: 1.6; color: #0f172a; max-width: 560px; margin: 0 auto;">
              <div style="background: ${club.primary_color}; color: #ffffff; padding: 14px 20px; border-radius: 10px 10px 0 0; font-weight: bold;">
                ${escapeHtml(club.name)}
              </div>
              <div style="border: 1px solid #e2e8f0; border-top: 0; padding: 20px; border-radius: 0 0 10px 10px;">
                <p style="margin: 0 0 16px 0;">${htmlBody}</p>
                <p style="margin-top: 20px;">
                  <a href="${portalUrl}" style="display: inline-block; background: ${club.primary_color}; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 8px; font-weight: 600;">
                    Ir a mi Portal del Socio
                  </a>
                </p>
              </div>
              <p style="font-size: 11px; color: #64748b; text-align: center; margin-top: 12px;">
                Enviado desde GREX Socios · ${escapeHtml(club.name)}
              </p>
            </div>
          `,
        });

        return { member, targetEmail, res };
      })
    );

    for (const outcome of settled) {
      if (outcome.status === "fulfilled") {
        if (outcome.value.res.success) {
          sentCount += 1;
          if (outcome.value.res.simulated) simulatedAny = true;
        } else {
          failedCount += 1;
          failedDetails.push(
            `${outcome.value.member.last_name}, ${outcome.value.member.first_name} (${outcome.value.targetEmail}): ${outcome.value.res.error ?? "Error"}`
          );
        }
      } else {
        failedCount += 1;
        failedDetails.push("Error inesperado en envío de lote.");
      }
    }
  }

  // Registrar en `communication_logs`
  await admin.from("communication_logs").insert({
    club_id: club.id,
    sent_by_user_id: user.id,
    channel: "email",
    template_type: templateType,
    subject,
    recipients_count: sentCount,
    omitted_no_email_count: omittedNoEmailCount,
  });

  revalidatePath("/admin/comunicaciones");

  return {
    ok: true,
    message: simulatedAny
      ? `Envío completado en modo simulación (sin RESEND_API_KEY): ${sentCount} procesado(s), ${omittedNoEmailCount} omitido(s).`
      : `Envío completado: ${sentCount} correo(s) enviado(s), ${omittedNoEmailCount} omitido(s) sin email.`,
    data: {
      sentCount,
      omittedNoEmailCount,
      failedCount,
      simulated: simulatedAny,
      failedDetails,
    },
  };
}
