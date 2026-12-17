"use client";

import * as React from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { updateBillingRulesAction } from "@/app/(admin)/admin/configuracion/actions";
import type { ClubSettingsRow } from "@/lib/auth/session";
import type { LateFeeType, OnLeaveFeePolicy } from "@/types/database";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";

interface TabBillingProps {
  settings: ClubSettingsRow;
}

export function TabBilling({ settings }: TabBillingProps) {
  const [emissionDay, setEmissionDay] = React.useState(
    String(settings.emission_day)
  );
  const [dueDay, setDueDay] = React.useState(String(settings.due_day));
  const [lateFeeType, setLateFeeType] = React.useState<LateFeeType>(
    settings.late_fee_type
  );
  const [lateFeeValue, setLateFeeValue] = React.useState(
    String(settings.late_fee_value)
  );
  const [daysToMoroso, setDaysToMoroso] = React.useState(
    String(settings.days_to_moroso)
  );
  const [enableSuspended, setEnableSuspended] = React.useState(
    settings.days_to_suspended !== null
  );
  const [daysToSuspended, setDaysToSuspended] = React.useState(
    String(settings.days_to_suspended ?? 60)
  );
  const [onLeavePolicy, setOnLeavePolicy] = React.useState<OnLeaveFeePolicy>(
    settings.on_leave_fee_policy
  );

  const [isPending, startTransition] = React.useTransition();

  const dueBeforeEmission = Number(dueDay) < Number(emissionDay);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dueBeforeEmission) {
      toast.error(
        "El día de vencimiento debe ser igual o posterior al día de emisión."
      );
      return;
    }

    startTransition(async () => {
      const result = await updateBillingRulesAction({
        emission_day: Number(emissionDay),
        due_day: Number(dueDay),
        late_fee_type: lateFeeType,
        late_fee_value: lateFeeType === "none" ? 0 : Number(lateFeeValue),
        days_to_moroso: Number(daysToMoroso),
        days_to_suspended: enableSuspended ? Number(daysToSuspended) : null,
        on_leave_fee_policy: onLeavePolicy,
      });

      if (!result.ok) {
        toast.error(result.message ?? "No pudimos guardar las reglas.");
        return;
      }

      toast.success(result.message ?? "Reglas de cobranza guardadas.");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reglas de Cobranza, Recargos y Mora</CardTitle>
        <CardDescription>
          Adaptá los vencimientos y umbrales de morosidad al estatuto de tu
          club. Los cambios se aplican a los próximos cálculos sin alterar
          recibos ya pagados (HU-01).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Emisión y Vencimiento */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="emission-day">
                Día de emisión mensual (1 a 28)
              </Label>
              <Input
                id="emission-day"
                type="number"
                min={1}
                max={28}
                required
                value={emissionDay}
                onChange={(e) => setEmissionDay(e.target.value)}
                disabled={isPending}
              />
              <p className="text-xs text-muted-foreground">
                Se emiten automáticamente cuotas mensuales a socios activos.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="due-day">Día de vencimiento estándar (1 a 28)</Label>
              <Input
                id="due-day"
                type="number"
                min={1}
                max={28}
                required
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                disabled={isPending}
              />
              {dueBeforeEmission ? (
                <p className="text-xs text-destructive">
                  Debe ser mayor o igual al día de emisión ({emissionDay}).
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Al día siguiente pasa automáticamente a estado Vencida.
                </p>
              )}
            </div>
          </div>

          <Separator />

          {/* Recargo por Mora */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Recargo por mora (post-vencimiento)</Label>
              <Select
                value={lateFeeType}
                onValueChange={(v) => setLateFeeType(v as LateFeeType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin recargo (0%)</SelectItem>
                  <SelectItem value="percentage">Porcentaje fijo (%)</SelectItem>
                  <SelectItem value="fixed_amount">
                    Monto fijo ($ ARS)
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Aplicación única al día siguiente del vencimiento.
              </p>
            </div>

            {lateFeeType !== "none" ? (
              <div className="space-y-2">
                <Label htmlFor="late-fee-value">
                  {lateFeeType === "percentage"
                    ? "Porcentaje de recargo (%)"
                    : "Monto fijo de recargo ($ ARS)"}
                </Label>
                <Input
                  id="late-fee-value"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={lateFeeValue}
                  onChange={(e) => setLateFeeValue(e.target.value)}
                  disabled={isPending}
                />
              </div>
            ) : null}
          </div>

          <Separator />

          {/* Umbrales Moroso / Suspendido */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="days-moroso">
                Días post-vencimiento para estado Moroso (1 a 90)
              </Label>
              <Input
                id="days-moroso"
                type="number"
                min={1}
                max={90}
                required
                value={daysToMoroso}
                onChange={(e) => setDaysToMoroso(e.target.value)}
                disabled={isPending}
              />
            </div>

            <div className="space-y-3 rounded-lg border p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label htmlFor="switch-suspended" className="text-sm">
                    Activar estado Suspendido
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Alerta deportiva/carnet sin detener emisión ni cobros.
                  </p>
                </div>
                <Switch
                  id="switch-suspended"
                  checked={enableSuspended}
                  onCheckedChange={setEnableSuspended}
                  disabled={isPending}
                />
              </div>

              {enableSuspended ? (
                <div className="space-y-1.5">
                  <Label htmlFor="days-suspended" className="text-xs">
                    Días de mora para pasar a Suspendido (15 a 365)
                  </Label>
                  <Input
                    id="days-suspended"
                    type="number"
                    min={15}
                    max={365}
                    required
                    value={daysToSuspended}
                    onChange={(e) => setDaysToSuspended(e.target.value)}
                    disabled={isPending}
                  />
                </div>
              ) : null}
            </div>
          </div>

          <Separator />

          {/* Política ante baja a mitad de mes */}
          <div className="space-y-2">
            <Label>Exigibilidad de cuota ante baja a mitad de mes (CB-03)</Label>
            <Select
              value={onLeavePolicy}
              onValueChange={(v) => setOnLeavePolicy(v as OnLeaveFeePolicy)}
            >
              <SelectTrigger className="sm:max-w-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="keep_exigible">
                  Mantener cuota emitida como exigible (recomendado)
                </SelectItem>
                <SelectItem value="void_not_overdue">
                  Anular cuota no vencida del mes en curso
                </SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Las cuotas vencidas de meses anteriores siempre permanecen
              exigibles.
            </p>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={isPending || dueBeforeEmission}
              className="bg-[var(--club-primary)] text-white hover:opacity-90"
            >
              {isPending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Guardando reglas...
                </>
              ) : (
                <>
                  <Save className="mr-2 size-4" />
                  Guardar reglas de cobranza
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
