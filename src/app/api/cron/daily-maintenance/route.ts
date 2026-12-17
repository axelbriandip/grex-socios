import { NextRequest, NextResponse } from "next/server";

/**
 * Placeholder Sprint 3/4 — Cron diario de mantenimiento (protegido por CRON_SECRET).
 * Ejecutará: emisión mensual en `emission_day`, vencimientos/recargos por mora,
 * estado `moroso`/`suspended`, alertas de aptos médicos, liquidación 3% día 1
 * y suspensión automática día 11 00:00 hs (CB-09).
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    status: "ok",
    message: "Cron diario configurado. Lógica de negocio programada en Sprint 3.",
    timestamp: new Date().toISOString(),
  });
}
