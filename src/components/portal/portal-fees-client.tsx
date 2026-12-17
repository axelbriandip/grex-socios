"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileDown,
  Loader2,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import {
  formatObligationPeriod,
  validateChronologicalSelection,
  type ChronologicalObligation,
} from "@/lib/billing/chronological";
import type { PaymentMethod } from "@/types/database";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";

export interface PortalReceiptItem {
  id: string;
  receipt_number_formatted: string;
  created_label: string;
  concepts_summary: string;
  payment_method: PaymentMethod;
  total_amount: number;
}

interface PortalFeesClientProps {
  clubName: string;
  clubContactEmail: string | null;
  clubContactPhone: string | null;
  isMpConnected: boolean;
  onlineSurchargePct: number;
  unpaidObligations: ChronologicalObligation[];
  receipts: PortalReceiptItem[];
  mpReturnStatus: string | null;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  mercadopago: "Mercado Pago",
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function PortalFeesClient({
  clubName,
  clubContactEmail,
  clubContactPhone,
  isMpConnected,
  onlineSurchargePct,
  unpaidObligations,
  receipts,
  mpReturnStatus,
}: PortalFeesClientProps) {
  // Modal / Bottom Sheet S-04
  const [checkoutObligations, setCheckoutObligations] = React.useState<
    ChronologicalObligation[] | null
  >(null);
  const [isRedirecting, setIsRedirecting] = React.useState(false);

  const chrono = React.useMemo(
    () => validateChronologicalSelection(unpaidObligations, []),
    [unpaidObligations]
  );

  const totalAllUnpaid = React.useMemo(
    () =>
      round2(
        unpaidObligations.reduce((acc, ob) => acc + Number(ob.total_amount), 0)
      ),
    [unpaidObligations]
  );

  const checkoutSummary = React.useMemo(() => {
    if (!checkoutObligations || checkoutObligations.length === 0) return null;
    const baseTotal = round2(
      checkoutObligations.reduce((acc, o) => acc + Number(o.base_amount), 0)
    );
    const lateFeeTotal = round2(
      checkoutObligations.reduce(
        (acc, o) => acc + Number(o.surcharge_amount),
        0
      )
    );
    const subtotal = round2(
      checkoutObligations.reduce((acc, o) => acc + Number(o.total_amount), 0)
    );
    const onlineServiceFee =
      onlineSurchargePct > 0
        ? round2(subtotal * (onlineSurchargePct / 100))
        : 0;
    const finalTotal = round2(subtotal + onlineServiceFee);
    return {
      baseTotal,
      lateFeeTotal,
      subtotal,
      onlineServiceFee,
      finalTotal,
    };
  }, [checkoutObligations, onlineSurchargePct]);

  async function handleProceedToMercadoPago() {
    if (!checkoutObligations || checkoutObligations.length === 0) return;
    setIsRedirecting(true);
    try {
      const res = await fetch("/api/mercadopago/preference", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          obligationIds: checkoutObligations.map((o) => o.id),
        }),
      });
      const json = (await res.json()) as {
        initPoint?: string;
        error?: string;
      };

      if (!res.ok || !json.initPoint) {
        toast.error(
          json.error ?? "No pudimos iniciar el pago con Mercado Pago."
        );
        setIsRedirecting(false);
        return;
      }

      window.location.href = json.initPoint;
    } catch {
      toast.error("Error de conexión al generar el link de pago.");
      setIsRedirecting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Banner de retorno desde Mercado Pago */}
      {mpReturnStatus === "approved" || mpReturnStatus === "success" ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--semaphore-green)]/40 bg-[var(--semaphore-green)]/10 p-3.5 text-xs leading-relaxed">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[var(--semaphore-green)]" />
          <p>
            <strong>¡Pago aprobado!</strong> Estamos acreditando tu comprobante
            automáticamente. En unos instantes verás tu recibo disponible para
            descargar aquí abajo.
          </p>
        </div>
      ) : mpReturnStatus === "pending" || mpReturnStatus === "in_process" ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--semaphore-yellow)]/40 bg-[var(--semaphore-yellow)]/10 p-3.5 text-xs leading-relaxed">
          <Clock className="mt-0.5 size-4 shrink-0 text-[var(--semaphore-yellow)]" />
          <p>
            <strong>Pago en proceso.</strong> Apenas Mercado Pago confirme la
            acreditación, tu cuota pasará a Pagada y recibirás el recibo por
            correo.
          </p>
        </div>
      ) : mpReturnStatus === "failure" || mpReturnStatus === "rejected" ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--semaphore-red)]/40 bg-[var(--semaphore-red)]/10 p-3.5 text-xs leading-relaxed">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-[var(--semaphore-red)]" />
          <p>
            No se pudo completar el pago en Mercado Pago. Podés intentarlo
            nuevamente cuando quieras.
          </p>
        </div>
      ) : null}

      {/* BLOQUE 1: DEUDA PENDIENTE / A PAGAR */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">Cuotas a Pagar</h2>
          {unpaidObligations.length > 1 ? (
            <Button
              type="button"
              size="sm"
              className="bg-[var(--club-primary)] text-white hover:opacity-90"
              onClick={() => setCheckoutObligations(unpaidObligations)}
            >
              Pagar Todo ({formatArs(totalAllUnpaid)})
            </Button>
          ) : null}
        </div>

        {unpaidObligations.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-8 text-center">
              <CheckCircle2 className="size-9 text-[var(--semaphore-green)]" />
              <p className="text-sm font-medium">
                ¡Estás al día! No tenés cuotas pendientes ni vencidas en este
                momento.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {unpaidObligations.map((ob) => {
              const lockReason = chrono.lockedReasons[ob.id];
              const isLocked = Boolean(lockReason);

              return (
                <Card
                  key={ob.id}
                  className={isLocked ? "opacity-75" : undefined}
                >
                  <CardContent className="space-y-2.5 py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-semibold">
                            {ob.concept_name}
                          </p>
                          <Badge
                            variant="outline"
                            className={
                              ob.status === "overdue"
                                ? "border-[var(--semaphore-red)]/50 text-[10px] text-[var(--semaphore-red)]"
                                : "border-[var(--semaphore-yellow)]/50 text-[10px] text-[var(--semaphore-yellow)]"
                            }
                          >
                            {ob.status === "overdue" ? "Vencida" : "Pendiente"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {formatObligationPeriod(ob)} · Vence: {ob.due_date}
                        </p>
                        {ob.surcharge_amount > 0 ? (
                          <p className="text-[11px] text-[var(--semaphore-red)]">
                            Incluye recargo por mora:{" "}
                            {formatArs(ob.surcharge_amount)}
                          </p>
                        ) : null}
                      </div>

                      <p className="shrink-0 text-base font-bold">
                        {formatArs(ob.total_amount)}
                      </p>
                    </div>

                    {isLocked ? (
                      <div className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-[11px] text-muted-foreground">
                        <Lock className="mt-0.5 size-3.5 shrink-0" />
                        <span>{lockReason}</span>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        className="h-10 w-full bg-[var(--club-primary)] text-white hover:opacity-90"
                        onClick={() => setCheckoutObligations([ob])}
                      >
                        <CreditCard className="mr-2 size-4" />
                        Pagar {formatArs(ob.total_amount)}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* BLOQUE 2: HISTORIAL DE PAGOS Y RECIBOS */}
      <section className="space-y-3">
        <h2 className="text-base font-bold">Historial de Pagos y Recibos</h2>

        {receipts.length === 0 ? (
          <Card>
            <CardContent className="py-6 text-center text-xs text-muted-foreground">
              Todavía no registrás recibos emitidos en el sistema.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {receipts.map((rec) => (
              <Card key={rec.id}>
                <CardContent className="flex items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {rec.concepts_summary}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Recibo #{rec.receipt_number_formatted} ·{" "}
                      {rec.created_label}
                    </p>
                    <p className="mt-0.5 text-xs font-medium">
                      {METHOD_LABELS[rec.payment_method]} ·{" "}
                      <strong>{formatArs(rec.total_amount)}</strong>
                    </p>
                  </div>

                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                  >
                    <a
                      href={`/api/receipts/${rec.id}/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <FileDown className="mr-1.5 size-4" />
                      PDF
                    </a>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* BOTTOM SHEET / MODAL S-04: DESGLOSE TRANSPARENTE ANTES DE MERCADO PAGO */}
      <Dialog
        open={Boolean(checkoutObligations)}
        onOpenChange={(open) => {
          if (!open && !isRedirecting) {
            setCheckoutObligations(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Resumen de tu pago</DialogTitle>
            <DialogDescription>
              Verificá el detalle transparente antes de abonar en {clubName}.
            </DialogDescription>
          </DialogHeader>

          {checkoutObligations && checkoutSummary ? (
            <div className="space-y-4">
              <div className="space-y-2 rounded-lg border bg-muted/30 p-3.5 text-sm">
                {checkoutObligations.map((ob) => (
                  <div
                    key={ob.id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span>
                      {ob.concept_name} ({formatObligationPeriod(ob)})
                    </span>
                    <span className="font-medium">
                      {formatArs(ob.base_amount)}
                    </span>
                  </div>
                ))}

                {checkoutSummary.lateFeeTotal > 0 ? (
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--semaphore-red)]">
                    <span>Recargo por mora</span>
                    <span className="font-medium">
                      {formatArs(checkoutSummary.lateFeeTotal)}
                    </span>
                  </div>
                ) : null}

                {checkoutSummary.onlineServiceFee > 0 ? (
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Costo de servicio pago online ({onlineSurchargePct}%)
                    </span>
                    <span className="font-medium">
                      {formatArs(checkoutSummary.onlineServiceFee)}
                    </span>
                  </div>
                ) : null}

                <Separator />

                <div className="flex items-center justify-between pt-1">
                  <span className="font-semibold">Total a abonar</span>
                  <span className="text-xl font-bold">
                    {formatArs(checkoutSummary.finalTotal)}
                  </span>
                </div>
              </div>

              {isMpConnected ? (
                <DialogFooter className="flex-col gap-2 sm:flex-col">
                  <Button
                    type="button"
                    disabled={isRedirecting}
                    onClick={handleProceedToMercadoPago}
                    className="h-11 w-full bg-[var(--club-primary)] text-white hover:opacity-90"
                  >
                    {isRedirecting ? (
                      <>
                        <Loader2 className="mr-2 size-4 animate-spin" />
                        Conectando con Mercado Pago...
                      </>
                    ) : (
                      <>
                        <ExternalLink className="mr-2 size-4" />
                        Ir a pagar con Mercado Pago
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={isRedirecting}
                    onClick={() => setCheckoutObligations(null)}
                    className="w-full"
                  >
                    Cancelar
                  </Button>
                </DialogFooter>
              ) : (
                <div className="space-y-3">
                  <Card className="border-dashed">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">
                        Pagos online en configuración
                      </CardTitle>
                      <CardDescription className="text-xs leading-relaxed">
                        <strong>{clubName}</strong> todavía no vinculó su cuenta
                        de Mercado Pago. Podés abonar en efectivo o por
                        transferencia comunicándote con secretaría:
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-1 text-xs">
                      {clubContactEmail ? (
                        <p>
                          <strong>Email:</strong> {clubContactEmail}
                        </p>
                      ) : null}
                      {clubContactPhone ? (
                        <p>
                          <strong>Teléfono / WhatsApp:</strong>{" "}
                          {clubContactPhone}
                        </p>
                      ) : null}
                      {!clubContactEmail && !clubContactPhone ? (
                        <p className="text-muted-foreground">
                          Acercate a la secretaría del club para regularizar tu
                          pago.
                        </p>
                      ) : null}
                    </CardContent>
                  </Card>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => setCheckoutObligations(null)}
                  >
                    Cerrar
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
