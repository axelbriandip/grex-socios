import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { PaymentMethod } from "@/types/database";

const AR_TIMEZONE = "America/Argentina/Buenos_Aires";

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia Bancaria",
  mercadopago: "Link de Pago Online (Mercado Pago)",
};

export function formatReceiptNumber(receiptNumber: number): string {
  return `0001-${String(receiptNumber).padStart(8, "0")}`;
}

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatArgentinaDateTime(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: AR_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) {
    return { r: 15 / 255, g: 118 / 255, b: 110 / 255 };
  }
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
  };
}

/**
 * Sanitiza texto para WinAnsi (StandardFonts de pdf-lib), preservando
 * tildes y signos del español sin fallar con emojis o caracteres no soportados.
 */
function safePdfText(value: string): string {
  return value
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .trim();
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(0, maxLen - 3))}...`;
}

async function tryEmbedClubLogo(
  pdfDoc: PDFDocument,
  logoUrl: string | null
): Promise<Awaited<ReturnType<PDFDocument["embedPng"]>> | null> {
  if (!logoUrl) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(logoUrl, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > 3 * 1024 * 1024) {
      return null;
    }

    if (contentType.includes("png") || logoUrl.toLowerCase().includes(".png")) {
      return await pdfDoc.embedPng(bytes);
    }
    if (
      contentType.includes("jpeg") ||
      contentType.includes("jpg") ||
      logoUrl.toLowerCase().includes(".jpg") ||
      logoUrl.toLowerCase().includes(".jpeg")
    ) {
      return await pdfDoc.embedJpg(bytes);
    }
    return null;
  } catch {
    return null;
  }
}

export interface GenerateReceiptPdfResult {
  pdfBytes: Uint8Array;
  storagePath: string;
  receiptNumberFormatted: string;
}

/**
 * Genera el Recibo Interno PDF (No Fiscal) A4 con `pdf-lib`, lo sube al bucket
 * privado `receipts-pdf` en `{club_id}/{receipt_number}.pdf` y actualiza
 * `receipts.pdf_storage_path`.
 */
export async function generateAndStoreReceiptPdf(
  receiptId: string
): Promise<GenerateReceiptPdfResult> {
  const admin = createAdminSupabaseClient();

  const { data: receipt, error: receiptError } = await admin
    .from("receipts")
    .select("*")
    .eq("id", receiptId)
    .single();

  if (receiptError || !receipt) {
    throw new Error("No se encontró el recibo solicitado.");
  }

  const [{ data: club }, { data: member }, { data: items }] = await Promise.all(
    [
      admin.from("clubs").select("*").eq("id", receipt.club_id).single(),
      admin
        .from("members")
        .select("id, member_number, first_name, last_name, dni, email")
        .eq("id", receipt.member_id)
        .single(),
      admin
        .from("receipt_items")
        .select("*")
        .eq("receipt_id", receipt.id)
        .order("created_at", { ascending: true }),
    ]
  );

  if (!club || !member) {
    throw new Error("Faltan datos del club o socio para generar el recibo.");
  }

  let collectorName = "Cobro Automático Online";
  if (receipt.collected_by_user_id) {
    const { data: collector } = await admin
      .from("users_club")
      .select("full_name")
      .eq("club_id", receipt.club_id)
      .eq("auth_user_id", receipt.collected_by_user_id)
      .maybeSingle();
    if (collector?.full_name) {
      collectorName = collector.full_name;
    }
  }

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const primary = hexToRgb(club.primary_color);
  const primaryColor = rgb(primary.r, primary.g, primary.b);
  const darkText = rgb(0.08, 0.1, 0.14);
  const mutedText = rgb(0.38, 0.43, 0.5);
  const borderColor = rgb(0.84, 0.87, 0.9);
  const lightBg = rgb(0.96, 0.97, 0.98);
  const redColor = rgb(0.85, 0.15, 0.22);

  const margin = 44;
  const contentWidth = width - margin * 2;
  const formattedNumber = formatReceiptNumber(receipt.receipt_number);

  // Franja superior institucional
  page.drawRectangle({
    x: 0,
    y: height - 16,
    width,
    height: 16,
    color: primaryColor,
  });

  // Banner superior de comprobante no fiscal
  let y = height - 48;
  page.drawRectangle({
    x: margin,
    y: y - 10,
    width: contentWidth,
    height: 26,
    color: lightBg,
    borderColor,
    borderWidth: 1,
  });
  const headerBanner = "RECIBO X - DOCUMENTO NO VALIDO COMO FACTURA";
  const bannerWidth = fontBold.widthOfTextAtSize(headerBanner, 10);
  page.drawText(headerBanner, {
    x: margin + (contentWidth - bannerWidth) / 2,
    y: y - 1,
    size: 10,
    font: fontBold,
    color: darkText,
  });

  // Cabecera: Logo + Datos del Club (izq) | N° Recibo y Fecha (der)
  y -= 42;
  const logoImage = await tryEmbedClubLogo(pdfDoc, club.logo_url);
  let clubTextX = margin;

  if (logoImage) {
    const maxDim = 54;
    const scale = Math.min(
      maxDim / logoImage.width,
      maxDim / logoImage.height
    );
    const drawW = logoImage.width * scale;
    const drawH = logoImage.height * scale;
    page.drawImage(logoImage, {
      x: margin,
      y: y - drawH + 14,
      width: drawW,
      height: drawH,
    });
    clubTextX = margin + drawW + 14;
  }

  page.drawText(safePdfText(truncateText(club.name, 40)), {
    x: clubTextX,
    y,
    size: 16,
    font: fontBold,
    color: primaryColor,
  });

  const clubInfoLines: string[] = [];
  if (club.address) clubInfoLines.push(safePdfText(club.address));
  const contactParts = [club.contact_email, club.contact_phone]
    .filter(Boolean)
    .map((v) => safePdfText(String(v)));
  if (contactParts.length > 0) {
    clubInfoLines.push(contactParts.join("  |  "));
  }

  let infoY = y - 16;
  for (const line of clubInfoLines) {
    page.drawText(truncateText(line, 58), {
      x: clubTextX,
      y: infoY,
      size: 9,
      font: fontRegular,
      color: mutedText,
    });
    infoY -= 13;
  }

  // Caja derecha: N° Recibo y Fecha
  const rightBoxW = 195;
  const rightBoxX = width - margin - rightBoxW;
  page.drawRectangle({
    x: rightBoxX,
    y: y - 42,
    width: rightBoxW,
    height: 58,
    borderColor,
    borderWidth: 1,
    color: rgb(1, 1, 1),
  });

  page.drawText("N° DE RECIBO", {
    x: rightBoxX + 10,
    y: y + 2,
    size: 8,
    font: fontBold,
    color: mutedText,
  });
  page.drawText(formattedNumber, {
    x: rightBoxX + 10,
    y: y - 14,
    size: 13,
    font: fontBold,
    color: darkText,
  });
  page.drawText(
    safePdfText(`Fecha: ${formatArgentinaDateTime(receipt.created_at)} hs`),
    {
      x: rightBoxX + 10,
      y: y - 31,
      size: 8.5,
      font: fontRegular,
      color: mutedText,
    }
  );

  // Separador
  y -= 62;
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 1,
    color: borderColor,
  });

  // Datos del Socio
  y -= 22;
  page.drawText("RECIBIMOS DE", {
    x: margin,
    y,
    size: 8.5,
    font: fontBold,
    color: mutedText,
  });
  y -= 16;
  page.drawText(
    safePdfText(`${member.last_name}, ${member.first_name}`),
    {
      x: margin,
      y,
      size: 13,
      font: fontBold,
      color: darkText,
    }
  );
  y -= 16;
  page.drawText(
    safePdfText(
      `DNI: ${member.dni}   |   N° de Socio: #${member.member_number}`
    ),
    {
      x: margin,
      y,
      size: 9.5,
      font: fontRegular,
      color: mutedText,
    }
  );

  // Tabla de Conceptos Abonados
  y -= 28;
  page.drawRectangle({
    x: margin,
    y: y - 8,
    width: contentWidth,
    height: 24,
    color: primaryColor,
  });

  page.drawText("CONCEPTO", {
    x: margin + 10,
    y,
    size: 9,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("PERIODO", {
    x: margin + 275,
    y,
    size: 9,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("IMPORTE", {
    x: width - margin - 70,
    y,
    size: 9,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  y -= 26;
  const receiptItems = items ?? [];

  for (let i = 0; i < receiptItems.length; i++) {
    const item = receiptItems[i];
    if (i % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: y - 6,
        width: contentWidth,
        height: 22,
        color: lightBg,
      });
    }

    page.drawText(safePdfText(truncateText(item.concept_name, 42)), {
      x: margin + 10,
      y,
      size: 9.5,
      font: fontRegular,
      color: darkText,
    });
    page.drawText(safePdfText(truncateText(item.period_label ?? "-", 24)), {
      x: margin + 275,
      y,
      size: 9.5,
      font: fontRegular,
      color: mutedText,
    });

    const amountStr = safePdfText(formatArs(Number(item.amount)));
    const amountW = fontBold.widthOfTextAtSize(amountStr, 9.5);
    page.drawText(amountStr, {
      x: width - margin - 10 - amountW,
      y,
      size: 9.5,
      font: fontBold,
      color: darkText,
    });

    y -= 22;
    if (y < 210) break; // Seguridad para no pisar el pie de totales
  }

  // Línea inferior de tabla
  page.drawLine({
    start: { x: margin, y: y + 8 },
    end: { x: width - margin, y: y + 8 },
    thickness: 1,
    color: borderColor,
  });

  // Totales (Subtotal, Recargo online si aplica, Total Abonado)
  y -= 14;
  const totalsLabelX = width - margin - 210;
  const subtotalStr = safePdfText(formatArs(Number(receipt.subtotal_amount)));
  const onlineSurcharge = Number(receipt.online_surcharge_amount ?? 0);
  const totalStr = safePdfText(formatArs(Number(receipt.total_amount)));

  page.drawText("Subtotal:", {
    x: totalsLabelX,
    y,
    size: 9.5,
    font: fontRegular,
    color: mutedText,
  });
  page.drawText(subtotalStr, {
    x: width - margin - 10 - fontRegular.widthOfTextAtSize(subtotalStr, 9.5),
    y,
    size: 9.5,
    font: fontRegular,
    color: darkText,
  });

  if (onlineSurcharge > 0) {
    y -= 16;
    const surchargeStr = safePdfText(formatArs(onlineSurcharge));
    page.drawText("Costo servicio pago online:", {
      x: totalsLabelX,
      y,
      size: 9.5,
      font: fontRegular,
      color: mutedText,
    });
    page.drawText(surchargeStr, {
      x: width - margin - 10 - fontRegular.widthOfTextAtSize(surchargeStr, 9.5),
      y,
      size: 9.5,
      font: fontRegular,
      color: darkText,
    });
  }

  y -= 24;
  page.drawRectangle({
    x: totalsLabelX - 10,
    y: y - 8,
    width: 220,
    height: 28,
    color: lightBg,
    borderColor: primaryColor,
    borderWidth: 1.2,
  });
  page.drawText("TOTAL ABONADO", {
    x: totalsLabelX,
    y: y + 2,
    size: 10.5,
    font: fontBold,
    color: primaryColor,
  });
  page.drawText(totalStr, {
    x: width - margin - 10 - fontBold.widthOfTextAtSize(totalStr, 12),
    y: y + 1,
    size: 12,
    font: fontBold,
    color: darkText,
  });

  // Información de pago y cobrador
  y -= 38;
  page.drawRectangle({
    x: margin,
    y: y - 44,
    width: contentWidth,
    height: 58,
    borderColor,
    borderWidth: 1,
    color: rgb(1, 1, 1),
  });

  const methodLabel =
    PAYMENT_METHOD_LABELS[receipt.payment_method] ?? receipt.payment_method;
  const referenceSuffix =
    receipt.payment_method === "mercadopago" && receipt.mp_payment_id
      ? ` (ID Operacion MP: ${receipt.mp_payment_id})`
      : receipt.payment_reference
        ? ` (Ref: ${receipt.payment_reference})`
        : "";

  page.drawText(safePdfText(`Medio de pago: ${methodLabel}${referenceSuffix}`), {
    x: margin + 12,
    y: y - 4,
    size: 9.5,
    font: fontBold,
    color: darkText,
  });
  page.drawText(safePdfText(`Registrado por: ${collectorName}`), {
    x: margin + 12,
    y: y - 22,
    size: 9,
    font: fontRegular,
    color: mutedText,
  });
  page.drawText(
    safePdfText(
      `Estado del comprobante: ${receipt.status === "voided" ? "ANULADO" : "CONFIRMADO"}`
    ),
    {
      x: margin + 12,
      y: y - 36,
      size: 8.5,
      font: fontBold,
      color: receipt.status === "voided" ? redColor : primaryColor,
    }
  );

  // Si está ANULADO: marca de agua diagonal roja + pie con fecha y motivo
  if (receipt.status === "voided") {
    page.drawText("ANULADO", {
      x: width / 2 - 155,
      y: height / 2 - 40,
      size: 82,
      font: fontBold,
      color: redColor,
      opacity: 0.22,
      rotate: degrees(35),
    });

    const voidedAtStr = receipt.voided_at
      ? formatArgentinaDateTime(receipt.voided_at)
      : "-";
    const reasonStr = safePdfText(
      truncateText(receipt.voided_reason ?? "Anulacion administrativa", 95)
    );

    page.drawRectangle({
      x: margin,
      y: 66,
      width: contentWidth,
      height: 44,
      color: rgb(1, 0.94, 0.94),
      borderColor: redColor,
      borderWidth: 1,
    });
    page.drawText(safePdfText(`COMPROBANTE ANULADO EL ${voidedAtStr} hs`), {
      x: margin + 12,
      y: 94,
      size: 9,
      font: fontBold,
      color: redColor,
    });
    page.drawText(safePdfText(`Motivo: ${reasonStr}`), {
      x: margin + 12,
      y: 78,
      size: 8.5,
      font: fontRegular,
      color: darkText,
    });
  }

  // Pie de página institucional GREX
  const footerText =
    "Comprobante interno no fiscal emitido mediante GREX Socios.";
  const footerW = fontRegular.widthOfTextAtSize(footerText, 8);
  page.drawText(footerText, {
    x: (width - footerW) / 2,
    y: 34,
    size: 8,
    font: fontRegular,
    color: mutedText,
  });

  const pdfBytes = await pdfDoc.save();
  const storagePath = `${receipt.club_id}/${receipt.receipt_number}.pdf`;

  const { error: uploadError } = await admin.storage
    .from("receipts-pdf")
    .upload(storagePath, Buffer.from(pdfBytes), {
      contentType: "application/pdf",
      upsert: true,
    });

  if (!uploadError) {
    await admin
      .from("receipts")
      .update({ pdf_storage_path: storagePath })
      .eq("id", receipt.id);
  }

  return {
    pdfBytes,
    storagePath,
    receiptNumberFormatted: formattedNumber,
  };
}
