import crypto from "crypto";
import {
  formatObligationPeriod,
  validateChronologicalSelection,
} from "@/lib/billing/chronological";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const MP_API_BASE = "https://api.mercadopago.com";
const MP_AUTH_BASE = "https://auth.mercadopago.com.ar/authorization";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getAppBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

function getOAuthStateSecret(): string {
  const secret =
    process.env.CRON_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) {
    throw new Error("Falta secreto server-side para firmar state OAuth.");
  }
  return secret;
}

export function getMpOAuthRedirectUri(): string {
  return `${getAppBaseUrl()}/api/mercadopago/oauth/callback`;
}

export function hasMpOAuthEnvConfigured(): boolean {
  return Boolean(
    process.env.MP_CLIENT_ID?.trim() && process.env.MP_CLIENT_SECRET?.trim()
  );
}

/**
 * Construye un token `state` firmado vía HMAC-SHA256 (`clubId.timestamp.sig`)
 * para evitar ataques CSRF en el flujo OAuth de Mercado Pago.
 */
export function buildSignedOAuthState(clubId: string): string {
  const ts = String(Date.now());
  const payload = `${clubId}.${ts}`;
  const sig = crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySignedOAuthState(
  state: string
): { valid: true; clubId: string } | { valid: false } {
  const parts = state.split(".");
  if (parts.length !== 3) return { valid: false };

  const [clubId, ts, providedSig] = parts;
  if (!clubId || !ts || !providedSig) return { valid: false };

  // Ventana máxima de 20 minutos
  const ageMs = Date.now() - Number(ts);
  if (Number.isNaN(ageMs) || ageMs < 0 || ageMs > 20 * 60 * 1000) {
    return { valid: false };
  }

  const expectedSig = crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(`${clubId}.${ts}`)
    .digest("hex");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }

  return { valid: true, clubId };
}

export function buildOAuthAuthorizeUrl(clubId: string): string {
  const clientId = process.env.MP_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("MP_CLIENT_ID no está configurado.");
  }

  const state = buildSignedOAuthState(clubId);
  const url = new URL(MP_AUTH_BASE);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("platform_id", "mp");
  url.searchParams.set("state", state);
  url.searchParams.set("redirect_uri", getMpOAuthRedirectUri());
  return url.toString();
}

export interface MpOAuthTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  user_id: number | string;
}

export async function exchangeOAuthCode(
  code: string
): Promise<MpOAuthTokenResponse> {
  const clientId = process.env.MP_CLIENT_ID?.trim();
  const clientSecret = process.env.MP_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Faltan credenciales MP_CLIENT_ID / MP_CLIENT_SECRET.");
  }

  const res = await fetch(`${MP_API_BASE}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: getMpOAuthRedirectUri(),
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(
      `Mercado Pago OAuth error (${res.status}): ${errBody.slice(0, 200)}`
    );
  }

  return (await res.json()) as MpOAuthTokenResponse;
}

export async function getMpUserAccountInfo(
  accessToken: string
): Promise<{ id: string; accountName: string }> {
  const res = await fetch(`${MP_API_BASE}/users/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    return { id: "", accountName: "Cuenta Mercado Pago" };
  }

  const data = (await res.json()) as {
    id?: number | string;
    nickname?: string;
    first_name?: string;
    last_name?: string;
    email?: string;
  };

  const fullName = [data.first_name, data.last_name].filter(Boolean).join(" ");
  return {
    id: data.id ? String(data.id) : "",
    accountName:
      data.nickname || fullName || data.email || "Cuenta Mercado Pago",
  };
}

/**
 * Obtiene un `mp_access_token` vigente para el club. Si está próximo a vencer
 * (< 5 min), ejecuta automáticamente `refresh_token` y guarda el nuevo token en
 * `club_integrations` vía `service_role`.
 */
export async function refreshClubMpToken(
  clubId: string
): Promise<{ accessToken: string; mpUserId: string }> {
  const admin = createAdminSupabaseClient();
  const { data: integration, error } = await admin
    .from("club_integrations")
    .select(
      "mp_user_id, mp_access_token, mp_refresh_token, mp_token_expires_at"
    )
    .eq("club_id", clubId)
    .maybeSingle();

  if (error || !integration?.mp_access_token || !integration.mp_user_id) {
    throw new Error("El club no tiene una cuenta de Mercado Pago vinculada.");
  }

  const expiresAtMs = integration.mp_token_expires_at
    ? new Date(integration.mp_token_expires_at).getTime()
    : 0;
  const needsRefresh =
    Boolean(integration.mp_refresh_token) &&
    expiresAtMs > 0 &&
    expiresAtMs - Date.now() < 5 * 60 * 1000;

  if (!needsRefresh) {
    return {
      accessToken: integration.mp_access_token,
      mpUserId: integration.mp_user_id,
    };
  }

  const clientId = process.env.MP_CLIENT_ID?.trim();
  const clientSecret = process.env.MP_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !integration.mp_refresh_token) {
    return {
      accessToken: integration.mp_access_token,
      mpUserId: integration.mp_user_id,
    };
  }

  const res = await fetch(`${MP_API_BASE}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: integration.mp_refresh_token,
    }),
  });

  if (!res.ok) {
    throw new Error(
      "No pudimos renovar el token OAuth de Mercado Pago del club. Reconectá la cuenta en Configuración."
    );
  }

  const refreshed = (await res.json()) as MpOAuthTokenResponse;
  const nextExpiresAt = new Date(
    Date.now() + (refreshed.expires_in || 21600) * 1000
  ).toISOString();

  await admin
    .from("club_integrations")
    .update({
      mp_access_token: refreshed.access_token,
      mp_refresh_token:
        refreshed.refresh_token ?? integration.mp_refresh_token,
      mp_token_expires_at: nextExpiresAt,
    })
    .eq("club_id", clubId);

  return {
    accessToken: refreshed.access_token,
    mpUserId: integration.mp_user_id,
  };
}

export interface CheckoutPreferenceResult {
  preferenceId: string;
  initPoint: string;
  breakdown: {
    subtotal: number;
    surchargePct: number;
    surchargeAmount: number;
    total: number;
  };
}

/**
 * Crea una Preferencia de Pago en la cuenta oficial de Mercado Pago del club:
 * - Valida conexión MP y regla cronológica estricta (HU-06, CB-02).
 * - Toma montos actualizados con recargo por mora al instante (CB-04).
 * - Calcula recargo opcional por pago online (`online_payment_surcharge_pct`, HU-02)
 *   y agrega línea transparente si > 0.
 */
export async function createCheckoutPreference(params: {
  clubId: string;
  memberId: string;
  obligationIds: string[];
}): Promise<CheckoutPreferenceResult> {
  const { clubId, memberId, obligationIds } = params;
  if (obligationIds.length === 0) {
    throw new Error("Debés seleccionar al menos una cuota para pagar.");
  }

  const uniqueIds = Array.from(new Set(obligationIds));
  const admin = createAdminSupabaseClient();

  const [{ data: club }, { data: settings }, { data: member }, { data: allUnpaid }] =
    await Promise.all([
      admin
        .from("clubs")
        .select("id, slug, name, saas_status")
        .eq("id", clubId)
        .single(),
      admin
        .from("club_settings")
        .select("online_payment_surcharge_pct")
        .eq("club_id", clubId)
        .single(),
      admin
        .from("members")
        .select("id, first_name, last_name, email, dni")
        .eq("club_id", clubId)
        .eq("id", memberId)
        .single(),
      admin
        .from("obligations")
        .select("*")
        .eq("club_id", clubId)
        .eq("member_id", memberId)
        .in("status", ["pending", "overdue"]),
    ]);

  if (!club || club.saas_status !== "active") {
    throw new Error("El club no se encuentra activo para recibir pagos.");
  }
  if (!settings || !member) {
    throw new Error("No se encontraron los datos del club o del socio.");
  }

  const unpaidList = allUnpaid ?? [];
  const unpaidById = new Map(unpaidList.map((o) => [o.id, o]));
  const selectedObligations = uniqueIds
    .map((id) => unpaidById.get(id))
    .filter((o): o is NonNullable<typeof o> => Boolean(o));

  if (selectedObligations.length !== uniqueIds.length) {
    throw new Error(
      "Una o más cuotas seleccionadas ya fueron pagadas o anuladas."
    );
  }

  // Regla cronológica estricta (HU-06 / CB-02)
  const chrono = validateChronologicalSelection(unpaidList, uniqueIds);
  if (!chrono.valid) {
    throw new Error(
      chrono.errorMessage ??
        "Debés seleccionar primero las cuotas más antiguas."
    );
  }

  // Obtener access_token vigente del club (dinero directo al club)
  const { accessToken } = await refreshClubMpToken(clubId);

  const subtotal = round2(
    selectedObligations.reduce((acc, ob) => acc + Number(ob.total_amount), 0)
  );
  const surchargePct = Math.max(
    0,
    Number(settings.online_payment_surcharge_pct ?? 0)
  );
  const surchargeAmount =
    surchargePct > 0 ? round2(subtotal * (surchargePct / 100)) : 0;
  const total = round2(subtotal + surchargeAmount);

  const mpItems = selectedObligations.map((ob) => ({
    id: ob.id,
    title: `${ob.concept_name} (${formatObligationPeriod(ob)})`,
    quantity: 1,
    currency_id: "ARS",
    unit_price: round2(Number(ob.total_amount)),
  }));

  if (surchargeAmount > 0) {
    mpItems.push({
      id: "online_service_surcharge",
      title: `Costo de servicio pago online (${surchargePct}%)`,
      quantity: 1,
      currency_id: "ARS",
      unit_price: surchargeAmount,
    });
  }

  const appUrl = getAppBaseUrl();
  const portalCuotasUrl = `${appUrl}/c/${club.slug}/portal/cuotas`;
  const notificationUrl = `${appUrl}/api/webhooks/mercadopago?club_id=${encodeURIComponent(clubId)}`;

  const res = await fetch(`${MP_API_BASE}/checkout/preferences`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      items: mpItems,
      payer: {
        name: member.first_name,
        surname: member.last_name,
        email: member.email || undefined,
      },
      external_reference: `${clubId}:${memberId}:${Date.now()}`,
      metadata: {
        club_id: clubId,
        member_id: memberId,
        obligation_ids: uniqueIds,
        subtotal_amount: subtotal,
        online_surcharge_amount: surchargeAmount,
      },
      back_urls: {
        success: `${portalCuotasUrl}?payment=success`,
        pending: `${portalCuotasUrl}?payment=pending`,
        failure: `${portalCuotasUrl}?payment=failure`,
      },
      auto_return: "approved",
      notification_url: notificationUrl,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Error al crear preferencia de Mercado Pago (${res.status}): ${errText.slice(0, 200)}`
    );
  }

  const pref = (await res.json()) as {
    id: string;
    init_point: string;
    sandbox_init_point?: string;
  };

  return {
    preferenceId: pref.id,
    initPoint: pref.init_point,
    breakdown: {
      subtotal,
      surchargePct,
      surchargeAmount,
      total,
    },
  };
}

export interface MpPaymentDetails {
  id: string;
  status: string;
  transaction_amount: number;
  external_reference?: string | null;
  metadata?: {
    club_id?: string;
    member_id?: string;
    obligation_ids?: string[];
    subtotal_amount?: number;
    online_surcharge_amount?: number;
  };
}

export async function getMpPaymentDetails(
  clubAccessToken: string,
  paymentId: string
): Promise<MpPaymentDetails> {
  const res = await fetch(
    `${MP_API_BASE}/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { Authorization: `Bearer ${clubAccessToken}` },
    }
  );

  if (!res.ok) {
    throw new Error(
      `No pudimos consultar el pago ${paymentId} en Mercado Pago (${res.status}).`
    );
  }

  const raw = (await res.json()) as {
    id: number | string;
    status: string;
    transaction_amount: number;
    external_reference?: string | null;
    metadata?: MpPaymentDetails["metadata"];
  };

  return {
    id: String(raw.id),
    status: raw.status,
    transaction_amount: Number(raw.transaction_amount ?? 0),
    external_reference: raw.external_reference,
    metadata: raw.metadata,
  };
}

/**
 * Verifica la firma `x-signature` oficial de Mercado Pago usando `MP_WEBHOOK_SECRET`.
 * Formato header: `ts=1704908010,v1=<hex_hmac>`
 * Manifest: `id:${dataId};request-id:${requestId};ts:${ts};`
 */
export function verifyMpWebhookSignature(params: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
}): boolean {
  const secret = process.env.MP_WEBHOOK_SECRET?.trim();
  if (!secret) {
    // Si no está configurado en entorno local/dev, no bloqueamos pruebas manuales;
    // en producción debe estar siempre configurado.
    return process.env.NODE_ENV !== "production";
  }

  if (!params.xSignature) {
    return false;
  }

  let ts = "";
  let v1 = "";
  for (const part of params.xSignature.split(",")) {
    const [k, v] = part.trim().split("=");
    if (k === "ts") ts = v ?? "";
    if (k === "v1") v1 = v ?? "";
  }

  if (!ts || !v1) return false;

  const manifest = `id:${params.dataId.toLowerCase()};request-id:${params.xRequestId ?? ""};ts:${ts};`;
  const computed = crypto
    .createHmac("sha256", secret)
    .update(manifest)
    .digest("hex");

  const a = Buffer.from(v1, "utf8");
  const b = Buffer.from(computed, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
