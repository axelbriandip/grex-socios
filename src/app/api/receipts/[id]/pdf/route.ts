import { NextRequest, NextResponse } from "next/server";
import { canUserCollect, getCurrentSessionContext } from "@/lib/auth/session";
import {
  formatReceiptNumber,
  generateAndStoreReceiptPdf,
} from "@/lib/pdf/receipt-pdf";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Descarga segura de Recibo Interno PDF (No Fiscal).
 * Autoriza exclusivamente a:
 * - Usuarios del mismo `club_id` con permiso de cobro (`admin`, `treasurer` o `secretary` habilitado)
 * - O al propio socio dueño del recibo.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
  const { id: receiptId } = await context.params;
  const ctx = await getCurrentSessionContext();

  if (ctx.kind !== "club_user" && ctx.kind !== "member") {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const admin = createAdminSupabaseClient();
  const { data: receipt } = await admin
    .from("receipts")
    .select("id, club_id, member_id, receipt_number, status, pdf_storage_path")
    .eq("id", receiptId)
    .maybeSingle();

  if (!receipt) {
    return NextResponse.json(
      { error: "Recibo no encontrado" },
      { status: 404 }
    );
  }

  // Control de acceso multi-tenant + RBAC
  if (ctx.kind === "club_user") {
    if (
      ctx.club.id !== receipt.club_id ||
      !canUserCollect(ctx.clubUser.role, ctx.settings)
    ) {
      return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
    }
  } else {
    // Socio: solo sus propios recibos en su club
    if (
      ctx.club.id !== receipt.club_id ||
      ctx.member.id !== receipt.member_id
    ) {
      return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
    }
  }

  const formattedNum = formatReceiptNumber(receipt.receipt_number);
  let pdfBuffer: Buffer | null = null;

  // Si existe en Storage y NO está anulado, intentar descargarlo;
  // si falta o está anulado (asegurar sello "ANULADO"), regenerar al vuelo.
  if (receipt.pdf_storage_path && receipt.status !== "voided") {
    const { data: downloaded } = await admin.storage
      .from("receipts-pdf")
      .download(receipt.pdf_storage_path);
    if (downloaded) {
      pdfBuffer = Buffer.from(await downloaded.arrayBuffer());
    }
  }

  if (!pdfBuffer) {
    const generated = await generateAndStoreReceiptPdf(receipt.id);
    pdfBuffer = Buffer.from(generated.pdfBytes);
  }

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Recibo-${formattedNum}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
