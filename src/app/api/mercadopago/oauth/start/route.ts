import { NextRequest, NextResponse } from "next/server";
import { getCurrentSessionContext } from "@/lib/auth/session";
import {
  buildOAuthAuthorizeUrl,
  hasMpOAuthEnvConfigured,
} from "@/lib/mercadopago/client";

export async function GET(request: NextRequest) {
  const ctx = await getCurrentSessionContext();
  const baseUrl = request.nextUrl.origin;

  if (ctx.kind !== "club_user" || ctx.clubUser.role !== "admin") {
    return NextResponse.redirect(new URL("/login", baseUrl));
  }

  if (!hasMpOAuthEnvConfigured()) {
    return NextResponse.redirect(
      new URL(
        "/admin/configuracion?tab=mercadopago&mp_error=missing_env",
        baseUrl
      )
    );
  }

  const authorizeUrl = buildOAuthAuthorizeUrl(ctx.club.id);
  return NextResponse.redirect(authorizeUrl);
}
