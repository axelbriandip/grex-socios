import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  FileDown,
  Mail,
  ShieldAlert,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { canUserCollect, requireClubUser } from "@/lib/auth/session";
import {
  computeDocumentStatus,
  getArgentinaDateString,
} from "@/lib/members/semaphore";
import { formatReceiptNumber } from "@/lib/pdf/receipt-pdf";
import {
  CLUB_PLAN_LABELS,
  CLUB_ROLE_LABELS,
  parseRequiredDocumentsConfig,
} from "@/lib/settings-defaults";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { PaymentMethod } from "@/types/database";
import { QuickPaymentModal } from "@/components/billing/quick-payment-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface AdminHomePageProps {
  searchParams: Promise<{ error?: string }>;
}

const AR_TIMEZONE = "America/Argentina/Buenos_Aires";

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia Bancaria",
  mercadopago: "Link Online (Mercado Pago)",
};

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatShortArDate(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: AR_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export default async function AdminHomePage({
  searchParams,
}: AdminHomePageProps) {
  const { club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);
  const params = await searchParams;
  const canCollect = canUserCollect(clubUser.role, settings);
  const showFinancialKpis =
    clubUser.role === "admin" || clubUser.role === "treasurer";
  const canEditMembers =
    clubUser.role === "admin" || clubUser.role === "secretary";

  const supabase = await createServerSupabaseClient();
  const todayAr = getArgentinaDateString();
  const [curYear, curMonth] = todayAr.split("-").map(Number);
  const monthStartIso = `${String(curYear).padStart(4, "0")}-${String(curMonth).padStart(2, "0")}-01T00:00:00-03:00`;

  const [
    { data: activeMembers },
    { data: memberDocs },
    { data: monthObligations },
    { data: monthReceipts },
    { data: latestReceipts },
  ] = await Promise.all([
    supabase
      .from("members")
      .select("id, first_name, last_name, financial_status")
      .eq("club_id", club.id)
      .eq("status", "active"),
    supabase
      .from("member_documents")
      .select("member_id, doc_type, file_path, expires_at")
      .eq("club_id", club.id),
    showFinancialKpis
      ? supabase
          .from("obligations")
          .select("total_amount, status")
          .eq("club_id", club.id)
          .eq("period_year", curYear)
          .eq("period_month", curMonth)
          .neq("status", "voided")
      : Promise.resolve({
          data: [] as Array<{ total_amount: number; status: string }>,
        }),
    showFinancialKpis
      ? supabase
          .from("receipts")
          .select("total_amount, payment_method")
          .eq("club_id", club.id)
          .eq("status", "confirmed")
          .gte("created_at", monthStartIso)
      : Promise.resolve({
          data: [] as Array<{
            total_amount: number;
            payment_method: PaymentMethod;
          }>,
        }),
    canCollect
      ? supabase
          .from("receipts")
          .select(
            "id, receipt_number, member_id, total_amount, status, payment_method, created_at"
          )
          .eq("club_id", club.id)
          .order("created_at", { ascending: false })
          .limit(5)
      : Promise.resolve({
          data: [] as Array<{
            id: string;
            receipt_number: number;
            member_id: string;
            total_amount: number;
            status: string;
            payment_method: PaymentMethod;
            created_at: string;
          }>,
        }),
  ]);

  // KPI Padrón
  const membersList = activeMembers ?? [];
  const activeMemberIds = new Set(membersList.map((m) => m.id));
  const memberNameMap = new Map(
    membersList.map((m) => [m.id, `${m.last_name}, ${m.first_name}`])
  );

  let upToDateCount = 0;
  let morosoCount = 0;
  let suspendedCount = 0;
  for (const m of membersList) {
    if (m.financial_status === "up_to_date") upToDateCount += 1;
    else if (m.financial_status === "moroso") morosoCount += 1;
    else suspendedCount += 1;
  }

  // KPI Documentación con vencimiento (Apto Médico y otros con has_expiration)
  const docsConfig = parseRequiredDocumentsConfig(
    settings.required_documents_config
  );
  const expirableDocTypes = new Set(
    Object.entries(docsConfig)
      .filter(([, cfg]) => cfg.enabled && cfg.has_expiration)
      .map(([key]) => key)
  );

  let expiredDocsCount = 0;
  let expiringSoonDocsCount = 0;
  for (const doc of memberDocs ?? []) {
    if (!activeMemberIds.has(doc.member_id)) continue;
    if (!expirableDocTypes.has(doc.doc_type)) continue;
    const computed = computeDocumentStatus({
      hasFile: Boolean(doc.file_path),
      expiresAt: doc.expires_at,
      hasExpiration: true,
      alertDays: settings.medical_alert_days,
    });
    if (computed.status === "expired") expiredDocsCount += 1;
    else if (computed.status === "expiring_soon") expiringSoonDocsCount += 1;
  }

  // KPIs Financieros del Mes Actual (solo admin / treasurer)
  const expectedAmount = (monthObligations ?? []).reduce(
    (acc, ob) => acc + Number(ob.total_amount),
    0
  );
  let collectedCash = 0;
  let collectedTransfer = 0;
  let collectedMp = 0;

  for (const rec of monthReceipts ?? []) {
    const amt = Number(rec.total_amount);
    if (rec.payment_method === "cash") collectedCash += amt;
    else if (rec.payment_method === "transfer") collectedTransfer += amt;
    else if (rec.payment_method === "mercadopago") collectedMp += amt;
  }

  const totalCollected = collectedCash + collectedTransfer + collectedMp;
  const collectionRate =
    expectedAmount > 0 ? (totalCollected / expectedAmount) * 100 : 0;
  const clampedRate = Math.min(100, Math.max(0, collectionRate));

  const paymentBreakdown: Array<{
    key: PaymentMethod;
    label: string;
    amount: number;
    pct: number;
  }> = [
    {
      key: "cash",
      label: METHOD_LABELS.cash,
      amount: collectedCash,
      pct: totalCollected > 0 ? (collectedCash / totalCollected) * 100 : 0,
    },
    {
      key: "transfer",
      label: METHOD_LABELS.transfer,
      amount: collectedTransfer,
      pct: totalCollected > 0 ? (collectedTransfer / totalCollected) * 100 : 0,
    },
    {
      key: "mercadopago",
      label: METHOD_LABELS.mercadopago,
      amount: collectedMp,
      pct: totalCollected > 0 ? (collectedMp / totalCollected) * 100 : 0,
    },
  ];

  return (
    <section className="space-y-6">
      {params.error === "forbidden" ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-lg border border-[var(--semaphore-yellow)]/40 bg-[var(--semaphore-yellow)]/10 px-4 py-3 text-sm"
        >
          <AlertCircle className="size-4 shrink-0 text-[var(--semaphore-yellow)]" />
          <span>
            Tu rol (<strong>{CLUB_ROLE_LABELS[clubUser.role]}</strong>) no tiene
            permisos para acceder a la sección solicitada.
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Dashboard · {club.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {showFinancialKpis
              ? "Tablero gerencial en tiempo real — cobranza, morosidad y legajos."
              : "Tablero operativo — padrón activo y alertas de documentación."}
          </p>
        </div>
        <Badge variant="outline">{CLUB_PLAN_LABELS[club.plan_type]}</Badge>
      </div>

      {/* FILA 1: TARJETAS KPI */}
      <div
        className={`grid gap-4 md:grid-cols-2 ${
          showFinancialKpis ? "lg:grid-cols-4" : "lg:grid-cols-2"
        }`}
      >
        {showFinancialKpis ? (
          <>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Recaudado del Mes</CardDescription>
                <CardTitle className="text-2xl">
                  {formatArs(totalCollected)}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground">
                  vs. <strong>{formatArs(expectedAmount)}</strong> emitido
                  esperado
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center justify-between">
                  <span>Efectividad de Cobranza</span>
                  <TrendingUp className="size-4 text-[var(--club-primary)]" />
                </CardDescription>
                <CardTitle className="text-2xl">
                  {collectionRate.toFixed(1).replace(".", ",")}%
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-[var(--club-primary)] transition-all"
                    style={{ width: `${clampedRate}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Período {String(curMonth).padStart(2, "0")}/{curYear}
                </p>
              </CardContent>
            </Card>
          </>
        ) : null}

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Estado del Padrón</span>
              <Users className="size-4 text-muted-foreground" />
            </CardDescription>
            <CardTitle className="text-2xl">
              {membersList.length} socios activos
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-xs font-semibold">
            <Link
              href="/admin/socios?financial=up_to_date"
              className="rounded-full bg-[var(--semaphore-green)]/15 px-2.5 py-0.5 text-[var(--semaphore-green)] hover:underline"
            >
              {upToDateCount} Al día
            </Link>
            <Link
              href="/admin/socios?financial=moroso"
              className="rounded-full bg-[var(--semaphore-yellow)]/15 px-2.5 py-0.5 text-[var(--semaphore-yellow)] hover:underline"
            >
              {morosoCount} Morosos
            </Link>
            <Link
              href="/admin/socios?financial=suspended"
              className="rounded-full bg-[var(--semaphore-red)]/15 px-2.5 py-0.5 text-[var(--semaphore-red)] hover:underline"
            >
              {suspendedCount} Suspendidos
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Alertas Documentales</span>
              <ShieldAlert className="size-4 text-[var(--semaphore-red)]" />
            </CardDescription>
            <CardTitle className="text-2xl">
              {expiredDocsCount + expiringSoonDocsCount} alertas
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-xs font-semibold">
            <Link
              href="/admin/socios?doc=expired"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--semaphore-red)]/15 px-2.5 py-0.5 text-[var(--semaphore-red)] hover:underline"
            >
              {expiredDocsCount} Vencidos
            </Link>
            <Link
              href="/admin/socios?doc=expiring_soon"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--semaphore-yellow)]/15 px-2.5 py-0.5 text-[var(--semaphore-yellow)] hover:underline"
            >
              <AlertTriangle className="size-3" />
              {expiringSoonDocsCount} Por vencer ({settings.medical_alert_days}d)
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* FILA 2: DESGLOSE POR MEDIO DE PAGO Y ACCIONES RÁPIDAS / ÚLTIMOS RECIBOS */}
      <div
        className={`grid gap-6 ${
          showFinancialKpis ? "lg:grid-cols-2" : "lg:grid-cols-1"
        }`}
      >
        {showFinancialKpis ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Desglose por Medio de Pago (Mes Actual)
              </CardTitle>
              <CardDescription className="text-xs">
                Distribución de cobros confirmados por canal.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {paymentBreakdown.map((item) => (
                <div key={item.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{item.label}</span>
                    <span className="text-xs text-muted-foreground">
                      <strong className="text-foreground">
                        {formatArs(item.amount)}
                      </strong>{" "}
                      ({item.pct.toFixed(1).replace(".", ",")}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-[var(--club-primary)] transition-all"
                      style={{ width: `${Math.min(100, item.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Acciones Rápidas y Últimos Movimientos
            </CardTitle>
            <CardDescription className="text-xs">
              Accesos directos frecuentes para la gestión diaria del club.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {canEditMembers ? (
                <Button asChild size="sm" variant="outline">
                  <Link href="/admin/socios">
                    <UserPlus className="mr-1.5 size-4" />
                    Nuevo Socio
                  </Link>
                </Button>
              ) : null}

              {canCollect ? <QuickPaymentModal /> : null}

              <Button asChild size="sm" variant="outline">
                <Link
                  href={
                    clubUser.role === "secretary"
                      ? "/admin/comunicaciones?segment=docs"
                      : "/admin/comunicaciones?segment=morosos"
                  }
                >
                  <Mail className="mr-1.5 size-4" />
                  {clubUser.role === "secretary"
                    ? "Avisar Aptos Vencidos"
                    : "Enviar Aviso a Morosos"}
                </Link>
              </Button>
            </div>

            {canCollect ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Últimos 5 recibos emitidos
                  </p>
                  <Link
                    href="/admin/caja"
                    className="inline-flex items-center text-xs font-medium text-[var(--club-primary)] hover:underline"
                  >
                    Ver Caja <ArrowRight className="ml-1 size-3" />
                  </Link>
                </div>

                {(latestReceipts ?? []).length === 0 ? (
                  <p className="rounded-lg border border-dashed py-5 text-center text-xs text-muted-foreground">
                    Todavía no se emitieron recibos en este club.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {(latestReceipts ?? []).map((r) => (
                      <li
                        key={r.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {memberNameMap.get(r.member_id) ?? "Socio"}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            #{formatReceiptNumber(r.receipt_number)} ·{" "}
                            {formatShortArDate(r.created_at)}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {showFinancialKpis ? (
                            <span
                              className={`font-semibold ${
                                r.status === "voided"
                                  ? "text-destructive line-through"
                                  : ""
                              }`}
                            >
                              {formatArs(Number(r.total_amount))}
                            </span>
                          ) : (
                            <Badge variant="outline" className="text-[10px]">
                              {r.status === "voided" ? "Anulado" : "Confirmado"}
                            </Badge>
                          )}
                          <Button
                            asChild
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            title="Descargar Recibo PDF"
                          >
                            <a
                              href={`/api/receipts/${r.id}/pdf`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <FileDown className="size-3.5" />
                            </a>
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
