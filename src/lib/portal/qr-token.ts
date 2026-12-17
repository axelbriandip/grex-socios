import crypto from "crypto";

function getQrSigningSecret(): string {
  const secret =
    process.env.CRON_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "grex-dev-qr-secret";
  return secret;
}

export interface QrTokenPayload {
  memberId: string;
  clubId: string;
  issuedAt: number;
}

/**
 * Genera un token HMAC-SHA256 compacto para el QR del Carnet Digital:
 * `base64url(memberId|clubId|issuedAtMs).hmacHex16`
 * Válido por ventana corta (por defecto 15 minutos) para disuadir capturas viejas.
 */
export function signMemberQrToken(
  clubId: string,
  memberId: string,
  nowMs = Date.now()
): string {
  const raw = `${memberId}|${clubId}|${nowMs}`;
  const encoded = Buffer.from(raw, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getQrSigningSecret())
    .update(encoded)
    .digest("hex")
    .slice(0, 24);
  return `${encoded}.${sig}`;
}

export function verifyMemberQrToken(
  token: string,
  expectedClubId?: string,
  maxAgeMs = 15 * 60 * 1000
):
  | { valid: true; payload: QrTokenPayload; expired: boolean }
  | { valid: false } {
  const parts = token.trim().split(".");
  if (parts.length !== 2) return { valid: false };

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return { valid: false };

  const expectedSig = crypto
    .createHmac("sha256", getQrSigningSecret())
    .update(encoded)
    .digest("hex")
    .slice(0, 24);

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }

  let decoded: string;
  try {
    decoded = Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    return { valid: false };
  }

  const [memberId, clubId, issuedAtStr] = decoded.split("|");
  const issuedAt = Number(issuedAtStr);
  if (!memberId || !clubId || Number.isNaN(issuedAt)) {
    return { valid: false };
  }

  if (expectedClubId && clubId !== expectedClubId) {
    return { valid: false };
  }

  const age = Date.now() - issuedAt;
  const expired = age < -60_000 || age > maxAgeMs;

  return {
    valid: true,
    payload: { memberId, clubId, issuedAt },
    expired,
  };
}
