import { NextRequest, NextResponse } from "next/server";
import {
  exchangeOAuthCode,
  getMpUserAccountInfo,
  verifySignedOAuthState,
} from "@/lib/mercadopago/client";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  const baseUrl = request.nextUrl.origin;
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const errorParam = request.nextUrl.searchParams.get("error");

  if (errorParam) {
    return NextResponse.redirect(
      new URL(
        `/admin/configuracion?tab=mercadopago&mp_error=${encodeURIComponent(errorParam)}`,
        baseUrl
      )
    );
  }

  if (!code || !state) {
    return NextResponse.redirect(
      new URL(
        "/admin/configuracion?tab=mercadopago&mp_error=missing_params",
        baseUrl
      )
    );
  }

  const stateCheck = verifySignedOAuthState(state);
  if (!stateCheck.valid) {
    return NextResponse.redirect(
      new URL(
        "/admin/configuracion?tab=mercadopago&mp_error=invalid_state",
        baseUrl
      )
    );
  }

  try {
    const tokenData = await exchangeOAuthCode(code);
    const userInfo = await getMpUserAccountInfo(tokenData.access_token);
    const expiresAt = new Date(
      Date.now() + (tokenData.expires_in || 21600) * 1000
    ).toISOString();

    const admin = createAdminSupabaseClient();
    const { error: upsertError } = await admin.from("club_integrations").upsert(
      {
        club_id: stateCheck.clubId,
        mp_user_id: String(tokenData.user_id || userInfo.id),
        mp_account_name: userInfo.accountName,
        mp_access_token: tokenData.access_token,
        mp_refresh_token: tokenData.refresh_token ?? null,
        mp_token_expires_at: expiresAt,
        mp_connected_at: new Date().toISOString(),
      },
      { onConflict: "club_id" }
    );

    if (upsertError) {
      return NextResponse.redirect(
        new URL(
          "/admin/configuracion?tab=mercadopago&mp_error=db_error",
          baseUrl
        )
      );
    }

    return NextResponse.redirect(
      new URL(
        "/admin/configuracion?tab=mercadopago&mp_connected=1",
        baseUrl
      )
    );
  } catch {
    return NextResponse.redirect(
      new URL(
        "/admin/configuracion?tab=mercadopago&mp_error=exchange_failed",
        baseUrl
      )
    );
  }
}
