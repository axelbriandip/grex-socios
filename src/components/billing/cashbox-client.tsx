"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  FileDown,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { triggerManualBillingCycleAction } from "@/lib/actions/billing";
import type { PaymentMethod, ReceiptStatus } from "@/types/database";
import { OneTimeObligationModal } from "@/components/billing/one-time-obligation-modal";
import { QuickPaymentModal } from "@/components/billing/quick-payment-modal";
import { VoidReceiptModal } from "@/components/billing/void-receipt-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface CashboxReceiptRow {
  id: string;
  receipt_number: number;
  receipt_number_formatted: string;
  created_at: string;
  created_date_ar: string;
  created_datetime_label: string;
  member_id: string;
  member_name: string;
  member_dni: string;
  concepts_summary: string;
  payment_method: PaymentMethod;
  payment_reference: string | null;
  total_amount: number;
  status: ReceiptStatus;
  collector_name: string;
  voided_reason: string | null;
}

interface CashboxClientProps {
  receipts: CashboxReceiptRow[];
  isAdmin: boolean;
  disciplines: Array<{ id: string; name: string }>;
  categories: Array<{ id: string; discipline_id: string; name: string }>;
  defaultFromDate: string;
  defaultToDate: string;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  mercadopago: "Mercado Pago",
};

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function CashboxClient({
  receipts,
  isAdmin,
  disciplines,
  categories,
  defaultFromDate,
  defaultToDate,
}: CashboxClientProps) {
  const router = useRouter();
  const [fromDate, setFromDate] = React.useState(defaultFromDate);
  const [toDate, setToDate] = React.useState(defaultToDate);
  const [methodFilter, setMethodFilter] = React.useState<string>("all");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [search, setSearch] = React.useState("");

  const [voidTarget, setVoidTarget] = React.useState<{
    id: string;
    receiptNumberFormatted: string;
    memberName: string;
    totalAmountFormatted: string;
  } | null>(null);

  const [isTriggeringCycle, startCycleTransition] = React.useTransition();

  const dateScopedReceipts = React.useMemo(() => {
    return receipts.filter((r) => {
      if (fromDate && r.created_date_ar < fromDate) return false;
      if (toDate && r.created_date_ar > toDate) return false;
      return true;
    });
  }, [receipts, fromDate, toDate]);

  const summary = React.useMemo(() => {
    let cash = 0;
    let transfer = 0;
    let mercadopago = 0;
    let voided = 0;

    for (const r of dateScopedReceipts) {
      if (r.status === "voided") {
        voided += r.total_amount;
      } else if (r.payment_method === "cash") {
        cash += r.total_amount;
      } else if (r.payment_method === "transfer") {
        transfer += r.total_amount;
      } else if (r.payment_method === "mercadopago") {
        mercadopago += r.total_amount;
      }
    }

    return { cash, transfer, mercadopago, voided };
  }, [dateScopedReceipts]);

  const filteredReceipts = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return dateScopedReceipts.filter((r) => {
      if (methodFilter !== "all" && r.payment_method !== methodFilter) {
        return false;
      }
      if (statusFilter !== "all" && r.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${r.receipt_number_formatted} ${r.receipt_number} ${r.member_name} ${r.member_dni} ${r.concepts_summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dateScopedReceipts, methodFilter, statusFilter, search]);

  function handleTriggerManualCycle() {
    startCycleTransition(async () => {
      const res = await triggerManualBillingCycleAction();
      if (!res.ok) {
        toast.error(res.message ?? "No pudimos ejecutar el ciclo de emisión.");
        return;
      }
      toast.success(res.message ?? "Ciclo ejecutado correctamente.");
      router.refresh();
    });
  }

  function handleClearFilters() {
    setFromDate(defaultFromDate);
    setToDate(defaultToDate);
    setMethodFilter("all");
    setStatusFilter("all");
    setSearch("");
  }

  return (
    <div className="space-y-6">
      {/* Barra de acciones principal */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Caja y Cobranzas
          </h1>
          <p className="text-sm text-muted-foreground">
            Resumen por medio de pago, recibos correlativos PDF y anulaciones
            auditables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <QuickPaymentModal />
          <OneTimeObligationModal
            mode="batch"
            disciplines={disciplines}
            categories={categories}
          />
          {isAdmin ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isTriggeringCycle}
              onClick={handleTriggerManualCycle}
            >
              {isTriggeringCycle ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 size-4" />
              )}
              Emitir Cuotas del Mes / Actualizar Mora
            </Button>
          ) : null}
        </div>
      </div>

      {/* 4 Tarjetas Resumen de Caja */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Efectivo</CardDescription>
            <CardTitle className="text-2xl">{formatArs(summary.cash)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Cobros confirmados en el rango
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Transferencias</CardDescription>
            <CardTitle className="text-2xl">
              {formatArs(summary.transfer)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Transferencias confirmadas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Links Online MP</CardDescription>
            <CardTitle className="text-2xl">
              {formatArs(summary.mercadopago)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Conciliados automáticamente
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Anulado</CardDescription>
            <CardTitle className="text-2xl text-[var(--semaphore-red)]">
              {formatArs(summary.voided)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Excluido de la recaudación neta
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros + Tabla de Recibos */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">
              Movimientos y Recibos ({filteredReceipts.length})
            </CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearFilters}
              className="h-8 text-xs"
            >
              <X className="mr-1 size-3.5" />
              Limpiar filtros
            </Button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por socio, DNI o N° recibo..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                aria-label="Fecha desde"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="text-xs"
              />
              <Input
                type="date"
                aria-label="Fecha hasta"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="text-xs"
              />
            </div>

            <Select value={methodFilter} onValueChange={setMethodFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Medio de pago" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los medios</SelectItem>
                <SelectItem value="cash">Efectivo</SelectItem>
                <SelectItem value="transfer">Transferencia</SelectItem>
                <SelectItem value="mercadopago">Mercado Pago</SelectItem>
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los estados</SelectItem>
                <SelectItem value="confirmed">Confirmado</SelectItem>
                <SelectItem value="voided">Anulado</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {filteredReceipts.length === 0 ? (
            <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
              No encontramos recibos que coincidan con los filtros aplicados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>N° Recibo</TableHead>
                    <TableHead>Fecha y hora</TableHead>
                    <TableHead>Socio</TableHead>
                    <TableHead>Conceptos abonados</TableHead>
                    <TableHead>Medio</TableHead>
                    <TableHead>Cobró</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredReceipts.map((r) => (
                    <TableRow
                      key={r.id}
                      className={r.status === "voided" ? "opacity-70" : ""}
                    >
                      <TableCell className="font-mono text-xs font-semibold">
                        {r.receipt_number_formatted}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {r.created_datetime_label}
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/admin/socios/${r.member_id}`}
                          className="font-medium hover:underline"
                        >
                          {r.member_name}
                        </Link>
                        <p className="text-[11px] text-muted-foreground">
                          DNI {r.member_dni}
                        </p>
                      </TableCell>
                      <TableCell className="max-w-[220px] truncate text-xs">
                        <span title={r.concepts_summary}>
                          {r.concepts_summary}
                        </span>
                        {r.voided_reason ? (
                          <p className="truncate text-[11px] text-destructive">
                            Motivo: {r.voided_reason}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs">
                        {METHOD_LABELS[r.payment_method]}
                        {r.payment_reference ? (
                          <p className="text-[10px] text-muted-foreground">
                            Ref: {r.payment_reference}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.collector_name}
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        <span
                          className={
                            r.status === "voided" ? "line-through" : ""
                          }
                        >
                          {formatArs(r.total_amount)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            r.status === "confirmed" ? "default" : "outline"
                          }
                          className={
                            r.status === "confirmed"
                              ? "bg-[var(--semaphore-green)] text-white"
                              : "border-[var(--semaphore-red)] text-[var(--semaphore-red)]"
                          }
                        >
                          {r.status === "confirmed" ? "Confirmado" : "Anulado"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            title="Descargar Recibo PDF"
                          >
                            <a
                              href={`/api/receipts/${r.id}/pdf`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <FileDown className="size-4" />
                              <span className="sr-only">Descargar PDF</span>
                            </a>
                          </Button>
                          {r.status === "confirmed" ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:text-destructive"
                              onClick={() =>
                                setVoidTarget({
                                  id: r.id,
                                  receiptNumberFormatted:
                                    r.receipt_number_formatted,
                                  memberName: r.member_name,
                                  totalAmountFormatted: formatArs(
                                    r.total_amount
                                  ),
                                })
                              }
                            >
                              <Ban className="mr-1 size-3.5" />
                              Anular
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <VoidReceiptModal
        receipt={voidTarget}
        onClose={() => setVoidTarget(null)}
      />
    </div>
  );
}
