import { requireClubUser } from "@/lib/auth/session";
import { getArgentinaDateString } from "@/lib/members/semaphore";
import {
  parseRequiredDocumentsConfig,
  parseSemaphoreRules,
} from "@/lib/settings-defaults";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ConfigTabsShell } from "@/components/configuracion/config-tabs-shell";
import type { FounderLiveMetrics } from "@/components/configuracion/tab-team-plan";

interface ClubConfigurationPageProps {
  searchParams: Promise<{
    tab?: string;
    mp_connected?: string;
    mp_error?: string;
  }>;
}

export default async function ClubConfigurationPage({
  searchParams,
}: ClubConfigurationPageProps) {
  // Exclusivo para rol Administrador (RBAC)
  const { club, settings } = await requireClubUser(["admin"]);
  const params = await searchParams;
  const supabase = await createServerSupabaseClient();
  const admin = createAdminSupabaseClient();

  const todayAr = getArgentinaDateString();
  const [curYear, curMonth] = todayAr.split("-").map(Number);
  const monthStartIso = `${String(curYear).padStart(4, "0")}-${String(curMonth).padStart(2, "0")}-01T00:00:00-03:00`;
  const prevYear = curMonth === 1 ? curYear - 1 : curYear;
  const prevMonth = curMonth === 1 ? 12 : curMonth - 1;

  const [
    { data: disciplines },
    { data: categories },
    { data: feeConcepts },
    { data: staff },
    { data: settlements },
    { data: mpIntegration },
    { count: activeMembersCount },
    { data: curMonthReceipts },
    { data: pendingCreditNotes },
  ] = await Promise.all([
    supabase
      .from("disciplines")
      .select("*")
      .eq("club_id", club.id)
      .order("name", { ascending: true }),
    supabase
      .from("categories")
      .select("*")
      .eq("club_id", club.id)
      .order("name", { ascending: true }),
    supabase
      .from("fee_concepts")
      .select("*")
      .eq("club_id", club.id)
      .order("name", { ascending: true }),
    supabase
      .from("users_club")
      .select("*")
      .eq("club_id", club.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("founder_settlements")
      .select("*")
      .eq("club_id", club.id)
      .order("period_year", { ascending: false })
      .order("period_month", { ascending: false }),
    // Seguridad: seleccionamos ÚNICAMENTE estado público de conexión, NUNCA tokens
    admin
      .from("club_integrations")
      .select("mp_user_id, mp_account_name, mp_connected_at")
      .eq("club_id", club.id)
      .maybeSingle(),
    supabase
      .from("members")
      .select("id", { count: "exact", head: true })
      .eq("club_id", club.id)
      .eq("status", "active"),
    supabase
      .from("receipts")
      .select("total_amount, status")
      .eq("club_id", club.id)
      .gte("created_at", monthStartIso),
    supabase
      .from("founder_credit_notes")
      .select("credit_amount")
      .eq("club_id", club.id)
      .is("applied_settlement_id", null),
  ]);

  let confirmedCollected = 0;
  let voidedSameMonth = 0;
  for (const r of curMonthReceipts ?? []) {
    const amt = Number(r.total_amount);
    if (r.status === "confirmed") confirmedCollected += amt;
    else if (r.status === "voided") voidedSameMonth += amt;
  }
  const pendingCreditsTotal = (pendingCreditNotes ?? []).reduce(
    (acc, n) => acc + Number(n.credit_amount),
    0
  );
  const projectedCommission = Math.max(
    0,
    Math.round((confirmedCollected * 0.03 - pendingCreditsTotal) * 100) / 100
  );

  const hasPreviousMonthSettlement = (settlements ?? []).some(
    (s) => s.period_year === prevYear && s.period_month === prevMonth
  );

  const founderLiveMetrics: FounderLiveMetrics = {
    activeMembersCount: activeMembersCount ?? 0,
    currentMonthConfirmed: confirmedCollected,
    currentMonthVoided: voidedSameMonth,
    pendingCreditNotes: pendingCreditsTotal,
    projectedNetBase: confirmedCollected,
    projectedCommission,
    hasPreviousMonthSettlement,
  };

  const docsConfig = parseRequiredDocumentsConfig(
    settings.required_documents_config
  );
  const semaphoreRules = parseSemaphoreRules(settings.semaphore_rules);

  const mpStatus = {
    isConnected: Boolean(mpIntegration?.mp_user_id),
    accountName: mpIntegration?.mp_account_name ?? null,
    connectedAt: mpIntegration?.mp_connected_at ?? null,
    hasMpAppCredentials: Boolean(
      process.env.MP_CLIENT_ID?.trim() && process.env.MP_CLIENT_SECRET?.trim()
    ),
  };

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Configuración del Club
        </h1>
        <p className="text-sm text-muted-foreground">
          Personalizá la identidad, estructura deportiva, reglas de cobranza,
          semáforo del carnet y equipo de <strong>{club.name}</strong>.
        </p>
      </div>

      <ConfigTabsShell
        club={club}
        settings={settings}
        appUrl={appUrl}
        disciplines={disciplines ?? []}
        categories={categories ?? []}
        feeConcepts={feeConcepts ?? []}
        mpStatus={mpStatus}
        mpConnected={params.mp_connected === "1"}
        mpError={params.mp_error ?? null}
        initialTab={params.tab ?? "institucion"}
        docsConfig={docsConfig}
        semaphoreRules={semaphoreRules}
        staff={staff ?? []}
        settlements={settlements ?? []}
        founderLiveMetrics={founderLiveMetrics}
      />
    </section>
  );
}
