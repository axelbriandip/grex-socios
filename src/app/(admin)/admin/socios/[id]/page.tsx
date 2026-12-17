import { notFound } from "next/navigation";
import { FileDown } from "lucide-react";
import { canUserCollect, requireClubUser } from "@/lib/auth/session";
import { formatObligationPeriod } from "@/lib/billing/chronological";
import { computeDocumentStatus } from "@/lib/members/semaphore";
import { parseRequiredDocumentsConfig } from "@/lib/settings-defaults";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ObligationStatus } from "@/types/database";
import { OneTimeObligationModal } from "@/components/billing/one-time-obligation-modal";
import { QuickPaymentModal } from "@/components/billing/quick-payment-modal";
import {
  MemberDetailClient,
  type MemberDocumentViewItem,
} from "@/components/members/member-detail-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface MemberDetailPageProps {
  params: Promise<{ id: string }>;
}

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

const OBLIGATION_STATUS_META: Record<
  ObligationStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pendiente",
    className:
      "border-[var(--semaphore-yellow)]/50 text-[var(--semaphore-yellow)]",
  },
  overdue: {
    label: "Vencida",
    className: "border-[var(--semaphore-red)]/50 text-[var(--semaphore-red)]",
  },
  paid: {
    label: "Pagada",
    className: "bg-[var(--semaphore-green)] text-white border-transparent",
  },
  voided: {
    label: "Anulada",
    className: "text-muted-foreground line-through",
  },
};

export default async function MemberDetailPage({
  params,
}: MemberDetailPageProps) {
  const { id } = await params;
  const { club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);
  const canCollect = canUserCollect(clubUser.role, settings);
  const canEdit = clubUser.role === "admin" || clubUser.role === "secretary";
  const supabase = await createServerSupabaseClient();

  const { data: member } = await supabase
    .from("members")
    .select("*")
    .eq("club_id", club.id)
    .eq("id", id)
    .maybeSingle();

  if (!member) {
    notFound();
  }

  const [
    { data: obligations },
    { data: receiptItems },
    { data: memberDocs },
    { data: memberCategories },
    { data: memberFees },
    { data: disciplines },
    { data: categories },
    { data: feeConcepts },
  ] = await Promise.all([
    canCollect
      ? supabase
          .from("obligations")
          .select("*")
          .eq("club_id", club.id)
          .eq("member_id", member.id)
          .order("due_date", { ascending: false })
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    canCollect
      ? supabase
          .from("receipt_items")
          .select("obligation_id, receipt_id, receipts!inner(id, status)")
          .eq("club_id", club.id)
      : Promise.resolve({ data: [] }),
    supabase
      .from("member_documents")
      .select("*")
      .eq("club_id", club.id)
      .eq("member_id", member.id),
    supabase
      .from("member_categories")
      .select("category_id")
      .eq("club_id", club.id)
      .eq("member_id", member.id),
    supabase
      .from("member_fees")
      .select("fee_concept_id")
      .eq("club_id", club.id)
      .eq("member_id", member.id)
      .eq("is_active", true),
    supabase
      .from("disciplines")
      .select("id, name")
      .eq("club_id", club.id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("categories")
      .select("id, discipline_id, name")
      .eq("club_id", club.id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("fee_concepts")
      .select("id, name, base_amount, periodicity")
      .eq("club_id", club.id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
  ]);

  // Armar Legajo Digital dinámico a partir de `club_settings.required_documents_config`
  const docsConfig = parseRequiredDocumentsConfig(
    settings.required_documents_config
  );
  const docRowByType = new Map(
    (memberDocs ?? []).map((d) => [d.doc_type, d])
  );

  const documentItems: MemberDocumentViewItem[] = Object.entries(docsConfig)
    .filter(([docType, cfg]) => cfg.enabled || docRowByType.has(docType))
    .map(([docType, cfg]) => {
      const existing = docRowByType.get(docType);
      const computed = computeDocumentStatus({
        hasFile: Boolean(existing?.file_path),
        expiresAt: existing?.expires_at ?? null,
        hasExpiration: cfg.has_expiration,
        alertDays: settings.medical_alert_days,
      });

      return {
        id: existing?.id ?? null,
        doc_type: docType,
        label: cfg.label,
        enabled: cfg.enabled,
        has_expiration: cfg.has_expiration,
        file_path: existing?.file_path ?? null,
        expires_at: existing?.expires_at ?? null,
        status: computed.status,
        days_left: computed.daysUntilExpiration,
      };
    });

  // Tab 1 (Cuenta Corriente y Cuotas — Sprint 3 intacto)
  const paidReceiptByObligation = new Map<string, string>();
  for (const row of receiptItems ?? []) {
    const rec = row.receipts as
      | { id: string; status: string }
      | Array<{ id: string; status: string }>
      | null;
    const recObj = Array.isArray(rec) ? rec[0] : rec;
    if (recObj && recObj.status === "confirmed") {
      paidReceiptByObligation.set(row.obligation_id, recObj.id);
    }
  }

  const obList = obligations ?? [];
  const totalOverdueDebt = obList
    .filter((o) => o.status === "overdue")
    .reduce((acc, o) => acc + Number(o.total_amount), 0);

  const pendingSorted = obList
    .filter((o) => o.status === "pending")
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  const nextPending = pendingSorted[0] ?? null;
  const totalPendingAmount = pendingSorted.reduce(
    (acc, o) => acc + Number(o.total_amount),
    0
  );

  const preselectedMember = {
    id: member.id,
    first_name: member.first_name,
    last_name: member.last_name,
    dni: member.dni,
    member_number: member.member_number,
  };

  const accountTabContent = !canCollect ? (
    <Card>
      <CardContent className="py-8 text-center text-sm text-muted-foreground">
        Tu rol no tiene habilitado el acceso a la cuenta corriente y cobranzas.
      </CardContent>
    </Card>
  ) : (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Deuda Exigible Total</CardDescription>
            <CardTitle
              className={`text-2xl ${
                totalOverdueDebt > 0 ? "text-[var(--semaphore-red)]" : ""
              }`}
            >
              {formatArs(totalOverdueDebt)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Suma de obligaciones vencidas impagas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Próximo Vencimiento</CardDescription>
            <CardTitle className="text-2xl">
              {formatArs(totalPendingAmount)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {nextPending
                ? `Vence el ${nextPending.due_date} (${nextPending.concept_name})`
                : "Sin cuotas pendientes a vencer"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Saldo a Favor</CardDescription>
            <CardTitle className="text-2xl text-[var(--semaphore-green)]">
              {formatArs(Number(member.credit_balance ?? 0))}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Crédito disponible imputable a próximas cuotas
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Obligaciones y Cuenta Corriente ({obList.length})
            </CardTitle>
            <CardDescription>
              Historial completo de cuotas recurrentes y pagos únicos asignados.
            </CardDescription>
          </div>
          <OneTimeObligationModal
            mode="single"
            memberId={member.id}
            memberLabel={`${member.last_name}, ${member.first_name}`}
            triggerLabel="Asignar Pago Único"
          />
        </CardHeader>
        <CardContent>
          {obList.length === 0 ? (
            <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
              Este socio todavía no tiene obligaciones emitidas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Concepto</TableHead>
                    <TableHead>Período</TableHead>
                    <TableHead>Vencimiento</TableHead>
                    <TableHead className="text-right">Monto Base</TableHead>
                    <TableHead className="text-right">Recargo Mora</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acción</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {obList.map((ob) => {
                    const statusMeta = OBLIGATION_STATUS_META[ob.status];
                    const receiptId = paidReceiptByObligation.get(ob.id);
                    const isPayable =
                      ob.status === "pending" || ob.status === "overdue";

                    return (
                      <TableRow key={ob.id}>
                        <TableCell className="font-medium">
                          <div>
                            <span>{ob.concept_name}</span>
                            <Badge
                              variant="outline"
                              className="ml-2 text-[10px]"
                            >
                              {ob.kind === "one_time"
                                ? "Pago único"
                                : "Recurrente"}
                            </Badge>
                          </div>
                          {ob.notes ? (
                            <p className="text-[11px] text-muted-foreground">
                              {ob.notes}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatObligationPeriod(ob)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {ob.due_date}
                        </TableCell>
                        <TableCell className="text-right text-xs">
                          {formatArs(Number(ob.base_amount))}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
                          {Number(ob.surcharge_amount) > 0
                            ? formatArs(Number(ob.surcharge_amount))
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {formatArs(Number(ob.total_amount))}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={statusMeta.className}
                          >
                            {statusMeta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {isPayable ? (
                            <QuickPaymentModal
                              preselectedMember={preselectedMember}
                              preselectedObligationId={ob.id}
                              trigger={
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                >
                                  Cobrar
                                </Button>
                              }
                            />
                          ) : ob.status === "paid" && receiptId ? (
                            <Button asChild size="sm" variant="ghost">
                              <a
                                href={`/api/receipts/${receiptId}/pdf`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <FileDown className="mr-1.5 size-3.5" />
                                Descargar Recibo PDF
                              </a>
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

  return (
    <MemberDetailClient
      clubName={club.name}
      clubSlug={club.slug}
      appUrl={appUrl}
      member={member}
      canCollect={canCollect}
      canEdit={canEdit}
      docsConfig={docsConfig}
      documents={documentItems}
      disciplines={disciplines ?? []}
      categories={categories ?? []}
      feeConcepts={(feeConcepts ?? []).map((fc) => ({
        id: fc.id,
        name: fc.name,
        base_amount: Number(fc.base_amount),
        periodicity: fc.periodicity,
      }))}
      assignedCategoryIds={(memberCategories ?? []).map((c) => c.category_id)}
      assignedFeeConceptIds={(memberFees ?? []).map((f) => f.fee_concept_id)}
      accountTabContent={accountTabContent}
    />
  );
}
