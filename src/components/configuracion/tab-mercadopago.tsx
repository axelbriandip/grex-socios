"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Save,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import {
  disconnectMercadoPagoAction,
  updateOnlineSurchargeAction,
} from "@/app/(admin)/admin/configuracion/actions";
import type { ClubSettingsRow } from "@/lib/auth/session";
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
import { Label } from "@/components/ui/label";

export interface SafeMercadoPagoStatus {
  isConnected: boolean;
  accountName: string | null;
  connectedAt: string | null;
  hasMpAppCredentials: boolean;
}

interface TabMercadoPagoProps {
  settings: ClubSettingsRow;
  mpStatus: SafeMercadoPagoStatus;
  mpConnected?: boolean;
  mpError?: string | null;
}

const EXAMPLE_BASE_FEE = 15000;

function formatArs(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
  }).format(value);
}

const MP_ERROR_MESSAGES: Record<string, string> = {
  missing_env:
    "Faltan configurar MP_CLIENT_ID y MP_CLIENT_SECRET en las variables de entorno del servidor.",
  invalid_state:
    "La sesión de autorización con Mercado Pago expiró o no es válida. Intentá nuevamente.",
  missing_params:
    "Mercado Pago no devolvió el código de autorización esperado.",
  exchange_failed:
    "No pudimos intercambiar el código OAuth con Mercado Pago. Verificá las credenciales de tu aplicación.",
  db_error:
    "La autorización fue exitosa pero ocurrió un error al guardar la conexión.",
};

export function TabMercadoPago({
  settings,
  mpStatus,
  mpConnected = false,
  mpError = null,
}: TabMercadoPagoProps) {
  const [surchargePct, setSurchargePct] = React.useState(
    String(settings.online_payment_surcharge_pct)
  );
  const [isPending, startTransition] = React.useTransition();
  const [isDisconnecting, startDisconnectTransition] = React.useTransition();

  const numericPct = Math.max(0, Number(surchargePct) || 0);
  const surchargeAmount = Math.round((EXAMPLE_BASE_FEE * numericPct) / 100);
  const totalOnline = EXAMPLE_BASE_FEE + surchargeAmount;

  function handleSaveSurcharge(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateOnlineSurchargeAction({
        online_payment_surcharge_pct: numericPct,
      });

      if (!result.ok) {
        toast.error(result.message ?? "No pudimos guardar el porcentaje.");
        return;
      }

      toast.success(result.message ?? "Recargo por pago online guardado.");
    });
  }

  function handleDisconnect() {
    startDisconnectTransition(async () => {
      const res = await disconnectMercadoPagoAction();
      if (!res.ok) {
        toast.error(res.message ?? "No pudimos desvincular la cuenta.");
        return;
      }
      toast.success(res.message ?? "Cuenta desvinculada.");
    });
  }

  return (
    <div className="space-y-4">
      {mpConnected ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-[var(--semaphore-green)]/40 bg-[var(--semaphore-green)]/10 px-4 py-3 text-sm">
          <CheckCircle2 className="size-4 shrink-0 text-[var(--semaphore-green)]" />
          <span>
            ¡Cuenta de Mercado Pago vinculada correctamente! Los pagos online se
            acreditarán directo en la cuenta del club.
          </span>
        </div>
      ) : null}

      {mpError ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>
            {MP_ERROR_MESSAGES[mpError] ??
              `Error en la vinculación con Mercado Pago (${mpError}).`}
          </span>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Estado de conexión OAuth */}
        <Card>
          <CardHeader>
            <CardTitle>Cuenta de Mercado Pago del Club</CardTitle>
            <CardDescription>
              El dinero de los links de pago se acredita directamente en la
              cuenta oficial de tu club (HU-02).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/40 p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {mpStatus.isConnected ? (
                    <>
                      <CheckCircle2 className="size-4 text-[var(--semaphore-green)]" />
                      <span className="text-sm font-semibold">
                        Cuenta vinculada
                      </span>
                    </>
                  ) : (
                    <>
                      <Unlink className="size-4 text-muted-foreground" />
                      <span className="text-sm font-semibold">
                        Sin cuenta vinculada
                      </span>
                    </>
                  )}
                </div>
                {mpStatus.isConnected ? (
                  <p className="text-xs text-muted-foreground">
                    Conectado a:{" "}
                    <strong>
                      {mpStatus.accountName ?? "Cuenta Mercado Pago"}
                    </strong>
                    {mpStatus.connectedAt
                      ? ` · Desde ${new Date(mpStatus.connectedAt).toLocaleDateString("es-AR")}`
                      : ""}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Vinculá la cuenta de Mercado Pago del club para habilitar
                    pagos online desde el Portal del Socio.
                  </p>
                )}
              </div>
              <Badge
                variant={mpStatus.isConnected ? "default" : "outline"}
                className={
                  mpStatus.isConnected
                    ? "bg-[var(--semaphore-green)] text-white"
                    : ""
                }
              >
                {mpStatus.isConnected ? "Activo" : "Pendiente"}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                asChild
                className="bg-[var(--club-primary)] text-white hover:opacity-90"
              >
                <a href="/api/mercadopago/oauth/start">
                  <ExternalLink className="mr-2 size-4" />
                  {mpStatus.isConnected
                    ? "Reconectar Mercado Pago"
                    : "Vincular Mercado Pago"}
                </a>
              </Button>

              {mpStatus.isConnected ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleDisconnect}
                  disabled={isDisconnecting}
                  className="text-destructive hover:text-destructive"
                >
                  {isDisconnecting ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Unlink className="mr-2 size-4" />
                  )}
                  Desvincular cuenta
                </Button>
              ) : null}
            </div>

            {!mpStatus.hasMpAppCredentials ? (
              <p className="text-xs text-muted-foreground">
                Nota técnica: las credenciales de aplicación (`MP_CLIENT_ID` /
                `MP_CLIENT_SECRET`) aún no están cargadas en el entorno.
              </p>
            ) : null}
          </CardContent>
        </Card>

        {/* Recargo opcional por pago online */}
        <Card>
          <CardHeader>
            <CardTitle>Recargo por Pago Online</CardTitle>
            <CardDescription>
              Definí si el club absorbe la comisión de pasarela (0%) o si
              traslada un porcentaje de servicio online al socio.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSurcharge} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="online-surcharge">
                  Porcentaje de recargo online (%)
                </Label>
                <Input
                  id="online-surcharge"
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  required
                  value={surchargePct}
                  onChange={(e) => setSurchargePct(e.target.value)}
                  disabled={isPending}
                  className="max-w-[180px]"
                />
              </div>

              <div className="space-y-1 rounded-lg border bg-muted/40 p-3.5 text-xs">
                <p className="font-semibold text-foreground">
                  Simulación en vivo (ejemplo cuota de{" "}
                  {formatArs(EXAMPLE_BASE_FEE)}):
                </p>
                <p className="text-muted-foreground">
                  El socio abonará{" "}
                  <strong className="text-foreground">
                    {formatArs(totalOnline)}
                  </strong>{" "}
                  online
                  {numericPct > 0
                    ? ` (${formatArs(EXAMPLE_BASE_FEE)} de cuota + ${formatArs(surchargeAmount)} de costo de servicio online ${numericPct}%).`
                    : " (sin recargo adicional)."}
                </p>
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={isPending}
                  className="bg-[var(--club-primary)] text-white hover:opacity-90"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="mr-2 size-4 animate-spin" />
                      Guardando...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 size-4" />
                      Guardar recargo
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
