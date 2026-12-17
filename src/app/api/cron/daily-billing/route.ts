import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  runDailyOverdueAndStatusCheck,
  runFounderSettlementsCheck,
  runMonthlyEmissionForClub,
} from "@/lib/billing/engine";
import { getArgentinaDateString } from "@/lib/members/semaphore";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

function isAuthorizedCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization") ?? "";
  if (!secret) return false;

  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function executeDailyBillingCron() {
  const now = new Date();
  const todayIso = getArgentinaDateString(now);
  const todayDay = Number(todayIso.split("-")[2]);

  const admin = createAdminSupabaseClient();
  const { data: activeClubs, error } = await admin
    .from("clubs")
    .select("id, slug, club_settings(emission_day)")
    .eq("saas_status", "active");

  if (error) {
    return NextResponse.json(
      { error: `Error consultando clubes: ${error.message}` },
      { status: 500 }
    );
  }

  const emissions: Array<{
    clubId: string;
    createdCount: number;
    skippedCount: number;
  }> = [];
  const overdueChecks: Array<{
    clubId: string;
    markedOverdueCount: number;
    surchargesAppliedCount: number;
    documentsUpdatedCount: number;
    membersRecalculatedCount: number;
  }> = [];

  for (const club of activeClubs ?? []) {
    const rawSettings = club.club_settings as
      | { emission_day: number }
      | Array<{ emission_day: number }>
      | null;
    const emissionDay = Array.isArray(rawSettings)
      ? (rawSettings[0]?.emission_day ?? 1)
      : (rawSettings?.emission_day ?? 1);

    if (todayDay === emissionDay) {
      const em = await runMonthlyEmissionForClub(club.id, now);
      emissions.push(em);
    }

    const ov = await runDailyOverdueAndStatusCheck(club.id, now);
    overdueChecks.push(ov);
  }

  const founderSettlements = await runFounderSettlementsCheck(now);

  return NextResponse.json({
    status: "ok",
    date_ar: todayIso,
    clubs_processed: (activeClubs ?? []).length,
    emissions,
    overdue_checks: overdueChecks,
    founder_settlements: founderSettlements,
  });
}

export async function GET(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return executeDailyBillingCron();
}

export async function POST(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return executeDailyBillingCron();
}
