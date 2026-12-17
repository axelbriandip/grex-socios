import { NextRequest, NextResponse } from "next/server";
import { getCurrentSessionContext } from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Descarga / visualización segura de un archivo del bucket privado `member-docs`.
 * Verifica aislamiento multi-tenant (`club_id`) y Matriz RBAC:
 * - `admin`, `treasurer`, `secretary` del mismo club
 * - `delegate` únicamente si el socio pertenece a sus `assigned_category_ids`
 * - `member` únicamente sus propios documentos.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
  const { id: docId } = await context.params;
  const ctx = await getCurrentSessionContext();

  if (ctx.kind !== "club_user" && ctx.kind !== "member") {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const admin = createAdminSupabaseClient();
  const { data: doc } = await admin
    .from("member_documents")
    .select("id, club_id, member_id, doc_type, file_path")
    .eq("id", docId)
    .maybeSingle();

  if (!doc || !doc.file_path) {
    return NextResponse.json(
      { error: "Documento no encontrado" },
      { status: 404 }
    );
  }

  if (ctx.kind === "member") {
    if (ctx.club.id !== doc.club_id || ctx.member.id !== doc.member_id) {
      return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
    }
  } else {
    if (ctx.club.id !== doc.club_id) {
      return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
    }

    if (ctx.clubUser.role === "delegate") {
      const assigned = ctx.clubUser.assigned_category_ids ?? [];
      if (assigned.length === 0) {
        return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
      }
      const { data: match } = await admin
        .from("member_categories")
        .select("id")
        .eq("club_id", doc.club_id)
        .eq("member_id", doc.member_id)
        .in("category_id", assigned)
        .limit(1)
        .maybeSingle();

      if (!match) {
        return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
      }
    }
  }

  const { data: fileBlob, error: downloadErr } = await admin.storage
    .from("member-docs")
    .download(doc.file_path);

  if (downloadErr || !fileBlob) {
    return NextResponse.json(
      { error: "No pudimos recuperar el archivo del almacenamiento." },
      { status: 404 }
    );
  }

  const ext = doc.file_path.split(".").pop()?.toLowerCase() ?? "bin";
  const contentType =
    ext === "pdf"
      ? "application/pdf"
      : ext === "png"
        ? "image/png"
        : ext === "webp"
          ? "image/webp"
          : "image/jpeg";

  const arrayBuffer = await fileBlob.arrayBuffer();

  return new NextResponse(new Uint8Array(arrayBuffer), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `inline; filename="${doc.doc_type}.${ext}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
