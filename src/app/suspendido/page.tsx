import type { CSSProperties } from "react";
import { AlertTriangle, LogOut, ShieldCheck } from "lucide-react";
import { logoutAction } from "@/lib/auth/actions";
import { requireSuspendedClubUser } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { SuspendedPaymentDialog } from "@/components/auth/suspended-payment-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
  }).format(amount);
}

export default async function SuspendedSaasPage() {
  const { club, clubUser } = await requireSuspendedClubUser();
  const supabase = await createServerSupabaseClient();

  const { data: settlement } = await supabase
    .from("founder_settlements")
    .select("*")
    .eq("club_id", club.id)
    .in("status", ["overdue_suspended", "pending"])
    .order("period_year", { ascending: false })
    .order("period_month", { ascending: false })
    .limit(1)
    .maybeSingle();

  const periodLabel = settlement
    ? `${MONTH_NAMES[(settlement.period_month - 1) % 12] ?? settlement.period_month} ${settlement.period_year}`
    : "Período pendiente";

  const clubStyle = {
    "--club-primary": club.primary_color,
  } as CSSProperties;

  return (
    <main
      style={clubStyle}
      className="flex min-h-screen items-center justify-center bg-muted/40 p-4 sm:p-6"
    >
      <Card className="w-full max-w-2xl shadow-sm">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge className="bg-[var(--semaphore-red)] text-white hover:bg-[var(--semaphore-red)]">
              Acceso temporalmente suspendido
            </Badge>
            <span className="text-xs text-muted-foreground">
              {club.name} · {clubUser.full_name}
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--semaphore-red)]/15 text-[var(--semaphore-red)]">
              <AlertTriangle className="size-6" />
            </div>
            <div>
              <CardTitle className="text-xl font-bold">
                Liquidación Clubes Fundadores vencida
              </CardTitle>
              <CardDescription className="mt-1 text-sm">
                El panel administrativo y el portal de socios de{" "}
                <strong>{club.name}</strong> fueron pausados automáticamente al
                vencer el plazo de pago (día 10 del mes).
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {settlement ? (
            <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">
                  Período adeudado
                </p>
                <p className="mt-0.5 text-sm font-semibold">{periodLabel}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Base neta cobrada
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  {formatArs(Number(settlement.net_base_amount))}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Comisión ({Number(settlement.commission_pct)}%) a abonar
                </p>
                <p className="mt-0.5 text-lg font-bold text-[var(--semaphore-red)]">
                  {formatArs(Number(settlement.commission_amount))}
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border bg-muted/30 p-4 text-sm text-muted-foreground">
              Tu club registra una liquidación comercial pendiente de
              acreditación. Contactá al soporte de GREX para consultar el
              detalle actualizado.
            </div>
          )}

          <div className="space-y-2 rounded-lg border p-4 text-sm">
            <p className="font-semibold">
              Datos para transferir la liquidación a GREX
            </p>
            <div className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
              <p>
                <span className="font-medium text-foreground">Titular:</span>{" "}
                Ecosistema GREX
              </p>
              <p>
                <span className="font-medium text-foreground">Alias:</span>{" "}
                GREX.SOCIOS.PAGOS
              </p>
              <p>
                <span className="font-medium text-foreground">Concepto:</span>{" "}
                Liquidación 3% · {club.slug}
              </p>
              <p>
                <span className="font-medium text-foreground">Soporte:</span>{" "}
                socios@somosgrex.com
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--semaphore-green)]/30 bg-[var(--semaphore-green)]/10 p-3.5 text-xs text-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--semaphore-green)]" />
            <p>
              <strong>Tus datos están 100% intactos y seguros.</strong> Ningún
              socio, legajo ni recibo fue eliminado. Apenas se confirme el pago
              de la liquidación pendiente, el acceso al panel y al portal se
              restablece instantáneamente.
            </p>
          </div>

          <Separator />

          <div className="flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
            <form action={logoutAction.bind(null, "/login")}>
              <Button type="submit" variant="outline" className="w-full sm:w-auto">
                <LogOut className="mr-2 size-4" />
                Cerrar Sesión
              </Button>
            </form>
            <SuspendedPaymentDialog settlementId={settlement?.id} />
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
