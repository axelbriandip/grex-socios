import { NextRequest, NextResponse } from "next/server";
import { formatObligationPeriod } from "@/lib/billing/chronological";
import { sendEmail } from "@/lib/email/client";
import { recalculateMemberSemaphore } from "@/lib/members/semaphore";
import {
  getMpPaymentDetails,
  refreshClubMpToken,
  verifyMpWebhookSignature,
} from "@/lib/mercadopago/client";
import {
  formatReceiptNumber,
  generateAndStoreReceiptPdf,
} from "@/lib/pdf/receipt-pdf";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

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

/**
 * Webhook Idempotente de Mercado Pago (HU-07, CB-05).
 * - Acepta formato webhook v1 (`data.id` + `type === 'payment'`) y query `topic=payment&id=...`.
 * - Valida firma `x-signature` con `MP_WEBHOOK_SECRET`.
 * - Consulta siempre el estado real del pago en la API de Mercado Pago usando el token del club.
 * - Garantiza idempotencia estricta por `receipts.mp_payment_id`.
 * - Maneja concurrencia / doble pago (CB-05) acreditando en `members.credit_balance` + alerta al club.
 */
export async function POST(request: NextRequest) {
  const clubIdFromQuery = request.nextUrl.searchParams.get("club_id")?.trim();
  const topicQuery = request.nextUrl.searchParams.get("topic")?.trim();
  const idQuery =
    request.nextUrl.searchParams.get("data.id")?.trim() ||
    request.nextUrl.searchParams.get("id")?.trim();

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const eventType =
    (typeof body.type === "string" ? body.type : null) ||
    (typeof body.topic === "string" ? body.topic : null) ||
    topicQuery ||
    "";

  const dataObj =
    body.data && typeof body.data === "object"
      ? (body.data as Record<string, unknown>)
      : null;

  const paymentId =
    (dataObj?.id !== undefined ? String(dataObj.id) : null) ||
    idQuery ||
    "";

  if (eventType !== "payment" || !paymentId) {
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }

  // 1. Validar firma HMAC x-signature
  const signatureOk = verifyMpWebhookSignature({
    xSignature: request.headers.get("x-signature"),
    xRequestId: request.headers.get("x-request-id"),
    dataId: paymentId,
  });

  if (!signatureOk) {
    return NextResponse.json({ error: "Firma inválida" }, { status: 401 });
  }

  if (!clubIdFromQuery) {
    return NextResponse.json(
      { error: "Falta parámetro club_id en notification_url." },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();

  // 2. Idempotencia rápida antes de consultar MP o escribir en BD
  const { data: existingReceipt } = await admin
    .from("receipts")
    .select("id")
    .eq("mp_payment_id", paymentId)
    .maybeSingle();

  if (existingReceipt) {
    return NextResponse.json(
      { status: "already_processed", receiptId: existingReceipt.id },
      { status: 200 }
    );
  }

  // 3. Consultar pago real en Mercado Pago usando el access_token del club
  let mpPayment;
  try {
    const { accessToken } = await refreshClubMpToken(clubIdFromQuery);
    mpPayment = await getMpPaymentDetails(accessToken, paymentId);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Error consultando pago en Mercado Pago.",
      },
      { status: 502 }
    );
  }

  if (mpPayment.status !== "approved") {
    return NextResponse.json(
      { status: "ignored_status", mpStatus: mpPayment.status },
      { status: 200 }
    );
  }

  const metadata = mpPayment.metadata ?? {};
  const clubId = metadata.club_id || clubIdFromQuery;
  const memberId = metadata.member_id;
  const obligationIds = Array.isArray(metadata.obligation_ids)
    ? metadata.obligation_ids.map(String)
    : [];

  if (!memberId || obligationIds.length === 0) {
    return NextResponse.json(
      { status: "ignored_missing_metadata" },
      { status: 200 }
    );
  }

  // 4. Cargar club, socio y estado actual de las obligaciones
  const [{ data: club }, { data: member }, { data: obligations }] =
    await Promise.all([
      admin
        .from("clubs")
        .select("id, name, slug, contact_email")
        .eq("id", clubId)
        .maybeSingle(),
      admin
        .from("members")
        .select("id, first_name, last_name, email, credit_balance")
        .eq("club_id", clubId)
        .eq("id", memberId)
        .maybeSingle(),
      admin
        .from("obligations")
        .select("*")
        .eq("club_id", clubId)
        .eq("member_id", memberId)
        .in("id", obligationIds),
    ]);

  if (!club || !member || !obligations || obligations.length === 0) {
    return NextResponse.json(
      { status: "ignored_not_found" },
      { status: 200 }
    );
  }

  const unpaidObligations = obligations.filter(
    (o) => o.status === "pending" || o.status === "overdue"
  );
  const alreadyPaidObligations = obligations.filter((o) => o.status === "paid");

  const paidAmount = round2(Number(mpPayment.transaction_amount));

  // 5. Caso borde CB-05: TODAS las obligaciones ya estaban pagadas -> acreditar saldo a favor
  if (unpaidObligations.length === 0) {
    const nextCredit = round2(Number(member.credit_balance ?? 0) + paidAmount);
    await admin
      .from("members")
      .update({ credit_balance: nextCredit })
      .eq("club_id", clubId)
      .eq("id", memberId);

    if (club.contact_email) {
      await sendEmail({
        to: club.contact_email,
        subject: `[Alerta Doble Pago] ${member.last_name}, ${member.first_name} — ${club.name}`,
        html: `
          <div style="font-family: sans-serif; line-height: 1.5;">
            <h3>Doble pago detectado (CB-05)</h3>
            <p>Ingresó un pago aprobado por Mercado Pago (<strong>ID ${paymentId}</strong>) por <strong>${formatArs(paidAmount)}</strong> del socio <strong>${member.last_name}, ${member.first_name}</strong>, pero las cuotas seleccionadas ya figuraban como pagadas.</p>
            <p>El monto fue acreditado automáticamente como <strong>Saldo a favor del socio</strong> (nuevo saldo: <strong>${formatArs(nextCredit)}</strong>).</p>
          </div>
        `,
      });
    }

    return NextResponse.json(
      { status: "credited_duplicate_payment", creditBalance: nextCredit },
      { status: 200 }
    );
  }

  // 6. Registrar recibo para las obligaciones impagas + acreditar eventual excedente CB-05
  const unpaidSubtotal = round2(
    unpaidObligations.reduce((acc, o) => acc + Number(o.total_amount), 0)
  );
  const onlineSurcharge = round2(
    Math.max(0, Number(metadata.online_surcharge_amount ?? 0))
  );
  const receiptTotal = round2(unpaidSubtotal + onlineSurcharge);
  const leftoverCredit =
    alreadyPaidObligations.length > 0
      ? round2(Math.max(0, paidAmount - receiptTotal))
      : 0;

  const { data: createdReceipt, error: receiptInsertError } = await admin
    .from("receipts")
    .insert({
      club_id: clubId,
      member_id: memberId,
      payment_method: "mercadopago",
      payment_reference: `MP-${paymentId}`,
      mp_payment_id: paymentId,
      subtotal_amount: unpaidSubtotal,
      online_surcharge_amount: onlineSurcharge,
      total_amount: receiptTotal,
      status: "confirmed",
      collected_by_user_id: null,
    })
    .select("*")
    .single();

  if (receiptInsertError) {
    // Si otro webhook concurrente ganó el índice único de mp_payment_id -> idempotente 200
    if (receiptInsertError.code === "23505") {
      return NextResponse.json({ status: "already_processed" }, { status: 200 });
    }
    return NextResponse.json(
      { error: `Error creando recibo: ${receiptInsertError.message}` },
      { status: 500 }
    );
  }

  const receiptItemsPayload = unpaidObligations.map((ob) => ({
    club_id: clubId,
    receipt_id: createdReceipt.id,
    obligation_id: ob.id,
    concept_name: ob.concept_name,
    period_label: formatObligationPeriod(ob),
    amount: round2(Number(ob.total_amount)),
  }));

  await admin.from("receipt_items").insert(receiptItemsPayload);

  await admin
    .from("obligations")
    .update({ status: "paid" })
    .eq("club_id", clubId)
    .in(
      "id",
      unpaidObligations.map((o) => o.id)
    );

  // Si hubo excedente por concurrencia parcial (CB-05), acreditarlo y avisar al club
  if (leftoverCredit > 0) {
    const nextCredit = round2(
      Number(member.credit_balance ?? 0) + leftoverCredit
    );
    await admin
      .from("members")
      .update({ credit_balance: nextCredit })
      .eq("club_id", clubId)
      .eq("id", memberId);

    if (club.contact_email) {
      await sendEmail({
        to: club.contact_email,
        subject: `[Aviso Saldo a Favor] Pago parcial duplicado — ${member.last_name}, ${member.first_name}`,
        html: `
          <p>En el pago de Mercado Pago <strong>${paymentId}</strong> algunas cuotas ya estaban canceladas. Se acreditaron <strong>${formatArs(leftoverCredit)}</strong> al saldo a favor del socio.</p>
        `,
      });
    }
  }

  // 7. Generar Recibo PDF y recalcular Semáforo
  let pdfBytes: Uint8Array | null = null;
  try {
    const pdfResult = await generateAndStoreReceiptPdf(createdReceipt.id);
    pdfBytes = pdfResult.pdfBytes;
  } catch {
    // Si falla la generación en el webhook, GET /api/receipts/[id]/pdf lo genera al vuelo
  }

  await recalculateMemberSemaphore(clubId, memberId);

  // 8. Enviar email de confirmación al socio con el Recibo PDF adjunto
  if (member.email) {
    const formattedNumber = formatReceiptNumber(createdReceipt.receipt_number);
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      "http://localhost:3000";

    await sendEmail({
      to: member.email,
      subject: `${club.name} — Recibo N° ${formattedNumber} (Pago confirmado)`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.5; color: #0f172a;">
          <h2>¡Hola ${member.first_name}!</h2>
          <p>Confirmamos tu pago online en <strong>${club.name}</strong> por <strong>${formatArs(receiptTotal)}</strong>.</p>
          <p><strong>Comprobante N°:</strong> ${formattedNumber} (Operación Mercado Pago #${paymentId})</p>
          <p><a href="${appUrl}/c/${club.slug}/portal" style="color: #0f766e; font-weight: 600;">Ver mi Carnet Digital y estado de cuenta</a></p>
        </div>
      `,
      attachments: pdfBytes
        ? [
            {
              filename: `Recibo-${formattedNumber}.pdf`,
              content: Buffer.from(pdfBytes),
            },
          ]
        : undefined,
    });
  }

  return NextResponse.json(
    { status: "processed", receiptId: createdReceipt.id },
    { status: 200 }
  );
}
