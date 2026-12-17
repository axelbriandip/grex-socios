"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canUserCollect, requireClubUser } from "@/lib/auth/session";
import {
  formatObligationPeriod,
  validateChronologicalSelection,
  type ChronologicalObligation,
} from "@/lib/billing/chronological";
import { sendEmail } from "@/lib/email/client";
import {
  getArgentinaDateString,
  recalculateMemberSemaphore,
} from "@/lib/members/semaphore";
import {
  formatReceiptNumber,
  generateAndStoreReceiptPdf,
} from "@/lib/pdf/receipt-pdf";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export interface PaymentActionResult<T = undefined> {
  ok: boolean;
  message?: string;
  data?: T;
}

const registerManualPaymentSchema = z.object({
  memberId: z.string().uuid("Seleccioná un socio válido."),
  obligationIds: z
    .array(z.string().uuid())
    .min(1, "Seleccioná al menos una cuota para cobrar."),
  paymentMethod: z.enum(["cash", "transfer"]),
  paymentReference: z.string().trim().max(120).optional(),
});

const voidReceiptSchema = z.object({
  receiptId: z.string().uuid("Recibo inválido."),
  reason: z
    .string()
    .trim()
    .min(
      10,
      "El motivo de anulación es obligatorio y debe tener al menos 10 caracteres."
    )
    .max(500),
});

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export interface MemberForPaymentSummary {
  id: string;
  member_number: number;
  dni: string;
  first_name: string;
  last_name: string;
  phone_whatsapp: string | null;
  email: string | null;
}

/**
 * Carga las obligaciones impagas (`pending` | `overdue`) de un socio para el Modal M-01.
 */
export async function getMemberUnpaidObligationsAction(
  memberId: string
): Promise<
  PaymentActionResult<{
    member: MemberForPaymentSummary;
    obligations: ChronologicalObligation[];
  }>
> {
  const { club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);

  if (!canUserCollect(clubUser.role, settings)) {
    return {
      ok: false,
      message: "Tu rol no tiene permisos para registrar cobros.",
    };
  }

  const admin = createAdminSupabaseClient();
  const [{ data: member }, { data: obligations }] = await Promise.all([
    admin
      .from("members")
      .select(
        "id, member_number, dni, first_name, last_name, phone_whatsapp, email"
      )
      .eq("club_id", club.id)
      .eq("id", memberId)
      .maybeSingle(),
    admin
      .from("obligations")
      .select("*")
      .eq("club_id", club.id)
      .eq("member_id", memberId)
      .in("status", ["pending", "overdue"])
      .order("due_date", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  if (!member) {
    return { ok: false, message: "No encontramos el socio seleccionado." };
  }

  return {
    ok: true,
    data: {
      member,
      obligations: (obligations ?? []).map((o) => ({
        id: o.id,
        fee_concept_id: o.fee_concept_id,
        concept_name: o.concept_name,
        kind: o.kind,
        period_year: o.period_year,
        period_month: o.period_month,
        due_date: o.due_date,
        base_amount: Number(o.base_amount),
        surcharge_amount: Number(o.surcharge_amount),
        total_amount: Number(o.total_amount),
        status: o.status,
        created_at: o.created_at,
      })),
    },
  };
}

export interface RegisterManualPaymentData {
  receiptId: string;
  receiptNumber: number;
  receiptNumberFormatted: string;
  totalAmount: number;
  pdfUrl: string;
  whatsappUrl: string | null;
  whatsappText: string;
}

/**
 * Registra un cobro manual en Efectivo o Transferencia (Modal M-01, HU-06):
 * - Aplica regla cronológica estricta server-side (CB-02).
 * - Bloquea pagos parciales y doble cobro (CB-05).
 * - Genera recibo correlativo, PDF en Storage, recalcula semáforo y envía email.
 */
export async function registerManualPaymentAction(
  input: z.input<typeof registerManualPaymentSchema>
): Promise<PaymentActionResult<RegisterManualPaymentData>> {
  const { user, club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);

  if (!canUserCollect(clubUser.role, settings)) {
    return {
      ok: false,
      message: "Tu rol no tiene permisos para registrar cobros.",
    };
  }

  const parsed = registerManualPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revisá los datos del cobro.",
    };
  }

  const uniqueIds = Array.from(new Set(parsed.data.obligationIds));
  const admin = createAdminSupabaseClient();

  const [{ data: member }, { data: allUnpaid }] = await Promise.all([
    admin
      .from("members")
      .select("id, first_name, last_name, dni, email, phone_whatsapp")
      .eq("club_id", club.id)
      .eq("id", parsed.data.memberId)
      .maybeSingle(),
    admin
      .from("obligations")
      .select("*")
      .eq("club_id", club.id)
      .eq("member_id", parsed.data.memberId)
      .in("status", ["pending", "overdue"]),
  ]);

  if (!member) {
    return { ok: false, message: "No encontramos al socio seleccionado." };
  }

  const unpaidList: ChronologicalObligation[] = (allUnpaid ?? []).map((o) => ({
    id: o.id,
    fee_concept_id: o.fee_concept_id,
    concept_name: o.concept_name,
    kind: o.kind,
    period_year: o.period_year,
    period_month: o.period_month,
    due_date: o.due_date,
    base_amount: Number(o.base_amount),
    surcharge_amount: Number(o.surcharge_amount),
    total_amount: Number(o.total_amount),
    status: o.status,
    created_at: o.created_at,
  }));

  const unpaidById = new Map(unpaidList.map((o) => [o.id, o]));
  const selectedObligations = uniqueIds
    .map((id) => unpaidById.get(id))
    .filter((o): o is ChronologicalObligation => Boolean(o));

  // Bloqueo de doble cobro (CB-05)
  if (selectedObligations.length !== uniqueIds.length) {
    return {
      ok: false,
      message:
        "Una o más cuotas seleccionadas ya fueron pagadas o anuladas por otro canal. Actualizá la pantalla.",
    };
  }

  // Validación cronológica estricta server-side (HU-06 / CB-02)
  const chronoCheck = validateChronologicalSelection(unpaidList, uniqueIds);
  if (!chronoCheck.valid) {
    return {
      ok: false,
      message:
        chronoCheck.errorMessage ??
        "Debés seleccionar primero las cuotas más antiguas.",
    };
  }

  const totalAmount = round2(
    selectedObligations.reduce((acc, ob) => acc + ob.total_amount, 0)
  );

  // 1. Marcar obligaciones como `paid` de manera condicionada (evita race condition CB-05)
  const { data: updatedObs, error: updateObsError } = await admin
    .from("obligations")
    .update({ status: "paid" })
    .eq("club_id", club.id)
    .eq("member_id", member.id)
    .in("id", uniqueIds)
    .in("status", ["pending", "overdue"])
    .select("id");

  if (
    updateObsError ||
    !updatedObs ||
    updatedObs.length !== uniqueIds.length
  ) {
    // Revertir las que eventualmente cambiaron
    if (updatedObs && updatedObs.length > 0) {
      const todayIso = getArgentinaDateString();
      for (const ob of selectedObligations) {
        if (updatedObs.some((u) => u.id === ob.id)) {
          await admin
            .from("obligations")
            .update({ status: ob.due_date < todayIso ? "overdue" : "pending" })
            .eq("id", ob.id);
        }
      }
    }
    return {
      ok: false,
      message:
        "No pudimos confirmar el cobro porque alguna cuota cambió de estado simultáneamente. Intentá nuevamente.",
    };
  }

  // 2. Crear recibo correlativo
  const { data: receipt, error: receiptError } = await admin
    .from("receipts")
    .insert({
      club_id: club.id,
      member_id: member.id,
      payment_method: parsed.data.paymentMethod,
      payment_reference: parsed.data.paymentReference || null,
      subtotal_amount: totalAmount,
      online_surcharge_amount: 0,
      total_amount: totalAmount,
      status: "confirmed",
      collected_by_user_id: user.id,
    })
    .select("*")
    .single();

  if (receiptError || !receipt) {
    // Revertir obligaciones
    const todayIso = getArgentinaDateString();
    for (const ob of selectedObligations) {
      await admin
        .from("obligations")
        .update({ status: ob.due_date < todayIso ? "overdue" : "pending" })
        .eq("id", ob.id);
    }
    return {
      ok: false,
      message: `No pudimos emitir el recibo: ${receiptError?.message ?? "Error interno"}`,
    };
  }

  // 3. Insertar ítems del recibo
  const itemsToInsert = selectedObligations.map((ob) => ({
    club_id: club.id,
    receipt_id: receipt.id,
    obligation_id: ob.id,
    concept_name: ob.concept_name,
    period_label: formatObligationPeriod(ob),
    amount: ob.total_amount,
  }));

  const { error: itemsError } = await admin
    .from("receipt_items")
    .insert(itemsToInsert);

  if (itemsError) {
    return {
      ok: false,
      message:
        "El recibo se emitió pero hubo un error guardando el detalle de ítems.",
    };
  }

  // 4. Generar y subir PDF a Storage + recalcular semáforo
  let pdfBytes: Uint8Array | null = null;
  try {
    const pdfRes = await generateAndStoreReceiptPdf(receipt.id);
    pdfBytes = pdfRes.pdfBytes;
  } catch {
    // Si falla aquí, GET /api/receipts/[id]/pdf lo regenera al vuelo
  }

  await recalculateMemberSemaphore(club.id, member.id);

  const formattedNum = formatReceiptNumber(receipt.receipt_number);
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "http://localhost:3000";
  const pdfUrl = `/api/receipts/${receipt.id}/pdf`;

  // 5. Enviar email de confirmación si el socio tiene correo cargado
  if (member.email) {
    const itemsHtml = itemsToInsert
      .map(
        (it) =>
          `<li>${it.concept_name} (${it.period_label}): <strong>${formatArs(it.amount)}</strong></li>`
      )
      .join("");

    await sendEmail({
      to: member.email,
      subject: `${club.name} — Recibo N° ${formattedNum}`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.5; color: #0f172a;">
          <h2>¡Hola ${member.first_name}!</h2>
          <p>Registramos tu pago en <strong>${club.name}</strong>.</p>
          <p><strong>Comprobante N°:</strong> ${formattedNum}</p>
          <ul>${itemsHtml}</ul>
          <p><strong>Total abonado:</strong> ${formatArs(totalAmount)}</p>
          <p><a href="${appUrl}/c/${club.slug}/portal" style="color: #0f766e; font-weight: 600;">Ingresar a mi Portal del Socio</a></p>
        </div>
      `,
      attachments: pdfBytes
        ? [
            {
              filename: `Recibo-${formattedNum}.pdf`,
              content: Buffer.from(pdfBytes),
            },
          ]
        : undefined,
    });
  }

  const conceptsSummary = itemsToInsert
    .map((i) => `${i.concept_name} (${i.period_label})`)
    .join(", ");
  const whatsappText = `Hola ${member.first_name}! Te enviamos el comprobante de pago de ${club.name} — Recibo N° ${formattedNum} por ${formatArs(totalAmount)} (${conceptsSummary}). Podés consultar tu Carnet Digital y recibos en ${appUrl}/c/${club.slug}/login`;

  const cleanPhone = (member.phone_whatsapp ?? "").replace(/\D/g, "");
  const whatsappUrl = cleanPhone
    ? `https://wa.me/549${cleanPhone}?text=${encodeURIComponent(whatsappText)}`
    : null;

  revalidatePath("/admin");
  revalidatePath("/admin/caja");
  revalidatePath("/admin/socios");
  revalidatePath(`/admin/socios/${member.id}`);

  return {
    ok: true,
    message: `Cobro registrado. Recibo N° ${formattedNum} generado.`,
    data: {
      receiptId: receipt.id,
      receiptNumber: receipt.receipt_number,
      receiptNumberFormatted: formattedNum,
      totalAmount,
      pdfUrl,
      whatsappUrl,
      whatsappText,
    },
  };
}

/**
 * Anulación auditable de un recibo confirmado (Modal M-02, HU-08, CB-08):
 * - Exige motivo obligatorio >= 10 caracteres.
 * - Marca `receipts.status = 'voided'` (sin eliminar nunca el registro).
 * - Revierte las obligaciones asociadas a `pending` o `overdue`.
 * - Regenera el PDF con sello rojo "ANULADO".
 * - Recalcula el semáforo del socio.
 * - Si el club es `founder_3pct` y el recibo pertenecía a un mes ya liquidado
 *   en `founder_settlements`, crea `founder_credit_notes` por el 3% (CB-08).
 */
export async function voidReceiptAction(
  input: z.input<typeof voidReceiptSchema>
): Promise<PaymentActionResult> {
  const { user, club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);

  if (!canUserCollect(clubUser.role, settings)) {
    return {
      ok: false,
      message: "Tu rol no tiene permisos para anular cobros.",
    };
  }

  const parsed = voidReceiptSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Ingresá un motivo válido (mínimo 10 caracteres).",
    };
  }

  const admin = createAdminSupabaseClient();

  const { data: receipt } = await admin
    .from("receipts")
    .select("*")
    .eq("club_id", club.id)
    .eq("id", parsed.data.receiptId)
    .maybeSingle();

  if (!receipt) {
    return { ok: false, message: "No encontramos el recibo indicado." };
  }

  if (receipt.status === "voided") {
    return { ok: false, message: "Este recibo ya se encuentra anulado." };
  }

  // 1. Marcar recibo como `voided`
  const { error: voidError } = await admin
    .from("receipts")
    .update({
      status: "voided",
      voided_at: new Date().toISOString(),
      voided_by_user_id: user.id,
      voided_reason: parsed.data.reason,
    })
    .eq("club_id", club.id)
    .eq("id", receipt.id);

  if (voidError) {
    return {
      ok: false,
      message: `No pudimos anular el recibo: ${voidError.message}`,
    };
  }

  // 2. Revertir obligaciones asociadas a `pending` o `overdue` según fecha actual
  const { data: receiptItems } = await admin
    .from("receipt_items")
    .select("obligation_id")
    .eq("club_id", club.id)
    .eq("receipt_id", receipt.id);

  const obligationIds = (receiptItems ?? []).map((i) => i.obligation_id);
  const todayIso = getArgentinaDateString();

  if (obligationIds.length > 0) {
    const { data: obs } = await admin
      .from("obligations")
      .select("id, due_date")
      .eq("club_id", club.id)
      .in("id", obligationIds);

    for (const ob of obs ?? []) {
      const restoredStatus = ob.due_date < todayIso ? "overdue" : "pending";
      await admin
        .from("obligations")
        .update({ status: restoredStatus })
        .eq("club_id", club.id)
        .eq("id", ob.id);
    }
  }

  // 3. Regla Clubes Fundadores (CB-08): nota de crédito del 3% si el mes ya fue liquidado
  if (club.plan_type === "founder_3pct") {
    const receiptArDate = getArgentinaDateString(new Date(receipt.created_at));
    const [rYear, rMonth] = receiptArDate.split("-").map(Number);

    const { data: closedSettlement } = await admin
      .from("founder_settlements")
      .select("id")
      .eq("club_id", club.id)
      .eq("period_year", rYear)
      .eq("period_month", rMonth)
      .maybeSingle();

    if (closedSettlement) {
      const creditAmount = round2(Number(receipt.total_amount) * 0.03);
      await admin.from("founder_credit_notes").insert({
        club_id: club.id,
        source_receipt_id: receipt.id,
        original_settlement_id: closedSettlement.id,
        applied_settlement_id: null,
        credit_amount: creditAmount,
      });
    }
  }

  // 4. Regenerar PDF con marca de agua diagonal roja "ANULADO"
  try {
    await generateAndStoreReceiptPdf(receipt.id);
  } catch {
    // Si falla aquí, GET /api/receipts/[id]/pdf lo regenerará con sello ANULADO
  }

  // 5. Recalcular estado financiero y semáforo del socio
  await recalculateMemberSemaphore(club.id, receipt.member_id);

  revalidatePath("/admin");
  revalidatePath("/admin/caja");
  revalidatePath("/admin/socios");
  revalidatePath(`/admin/socios/${receipt.member_id}`);

  return {
    ok: true,
    message: `Recibo N° ${formatReceiptNumber(receipt.receipt_number)} anulado correctamente. Las cuotas volvieron a la cuenta corriente del socio.`,
  };
}
