import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { canUserCollect, getCurrentSessionContext } from "@/lib/auth/session";
import { createCheckoutPreference } from "@/lib/mercadopago/client";

const preferenceRequestSchema = z.object({
  memberId: z.string().uuid().optional(),
  obligationIds: z
    .array(z.string().uuid())
    .min(1, "Seleccioná al menos una cuota para generar el link de pago."),
});

export async function POST(request: NextRequest) {
  const ctx = await getCurrentSessionContext();
  if (ctx.kind !== "member" && ctx.kind !== "club_user") {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Cuerpo JSON inválido." },
      { status: 400 }
    );
  }

  const parsed = preferenceRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Datos de pago inválidos.",
      },
      { status: 400 }
    );
  }

  let targetMemberId: string;
  let targetClubId: string;

  if (ctx.kind === "member") {
    targetClubId = ctx.club.id;
    targetMemberId = ctx.member.id;
  } else {
    if (!canUserCollect(ctx.clubUser.role, ctx.settings)) {
      return NextResponse.json(
        { error: "Sin permisos para generar links de pago." },
        { status: 403 }
      );
    }
    if (!parsed.data.memberId) {
      return NextResponse.json(
        { error: "Indicá el socio (`memberId`) para generar el link." },
        { status: 400 }
      );
    }
    targetClubId = ctx.club.id;
    targetMemberId = parsed.data.memberId;
  }

  try {
    const result = await createCheckoutPreference({
      clubId: targetClubId,
      memberId: targetMemberId,
      obligationIds: parsed.data.obligationIds,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "No pudimos generar el link de pago con Mercado Pago.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
