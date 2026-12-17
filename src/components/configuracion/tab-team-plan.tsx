"use client";

import * as React from "react";
import {
  Check,
  Copy,
  Loader2,
  Pencil,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import {
  closePreviousMonthFounderSettlementAction,
  createClubStaffMemberAction,
  toggleSecretaryCanCollectAction,
  updateClubStaffMemberAction,
} from "@/app/(admin)/admin/configuracion/actions";
import { SuspendedPaymentDialog } from "@/components/auth/suspended-payment-dialog";
import type { ClubRow, ClubSettingsRow, UserClubRow } from "@/lib/auth/session";
import { CLUB_PLAN_LABELS, CLUB_ROLE_LABELS } from "@/lib/settings-defaults";
import type { ClubUserRole, Database } from "@/types/database";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];
type DisciplineRow = Database["public"]["Tables"]["disciplines"]["Row"];
type SettlementRow = Database["public"]["Tables"]["founder_settlements"]["Row"];

export interface FounderLiveMetrics {
  activeMembersCount: number;
  currentMonthConfirmed: number;
  currentMonthVoided: number;
  pendingCreditNotes: number;
  projectedNetBase: number;
  projectedCommission: number;
  hasPreviousMonthSettlement: boolean;
}

interface TabTeamPlanProps {
  club: ClubRow;
  settings: ClubSettingsRow;
  staff: UserClubRow[];
  disciplines: DisciplineRow[];
  categories: CategoryRow[];
  settlements: SettlementRow[];
  founderLiveMetrics: FounderLiveMetrics;
}

function getProjectedStandardPlan(activeMembersCount: number): {
  name: string;
  priceLabel: string;
  rangeLabel: string;
} {
  if (activeMembersCount <= 150) {
    return {
      name: "Plan Semilla",
      priceLabel: "$50.000 / mes",
      rangeLabel: "Hasta 150 socios activos",
    };
  }
  if (activeMembersCount <= 500) {
    return {
      name: "Plan Club",
      priceLabel: "$100.000 / mes",
      rangeLabel: "De 151 a 500 socios activos",
    };
  }
  if (activeMembersCount <= 1000) {
    return {
      name: "Plan Pro",
      priceLabel: "$150.000 / mes",
      rangeLabel: "De 501 a 1.000 socios activos",
    };
  }
  return {
    name: "Plan Institucional",
    priceLabel: "A medida (Cotización personalizada)",
    rangeLabel: "Más de 1.000 socios activos",
  };
}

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

function formatArs(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
  }).format(value);
}

export function TabTeamPlan({
  club,
  settings,
  staff,
  disciplines,
  categories,
  settlements,
  founderLiveMetrics,
}: TabTeamPlanProps) {
  const [isPending, startTransition] = React.useTransition();
  const projectedPlan = getProjectedStandardPlan(
    founderLiveMetrics.activeMembersCount
  );

  function handleClosePreviousSettlement() {
    startTransition(async () => {
      const res = await closePreviousMonthFounderSettlementAction();
      if (!res.ok) {
        toast.error(res.message ?? "No pudimos generar la liquidación.");
        return;
      }
      toast.success(res.message ?? "Liquidación generada.");
    });
  }
  const [secretaryCanCollect, setSecretaryCanCollect] = React.useState(
    settings.secretary_can_collect
  );

  // Modal Agregar Integrante
  const [createOpen, setCreateOpen] = React.useState(false);
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<ClubUserRole>("secretary");
  const [assignedCategories, setAssignedCategories] = React.useState<string[]>(
    []
  );

  // Modal Credenciales generadas por única vez
  const [createdCreds, setCreatedCreds] = React.useState<{
    fullName: string;
    email: string;
    temporaryPassword: string | null;
    emailSimulated: boolean;
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = React.useState(false);

  // Modal Editar Integrante
  const [editingStaff, setEditingStaff] = React.useState<UserClubRow | null>(
    null
  );
  const [editRole, setEditRole] = React.useState<ClubUserRole>("secretary");
  const [editCategories, setEditCategories] = React.useState<string[]>([]);
  const [editActive, setEditActive] = React.useState(true);

  const disciplineMap = React.useMemo(
    () => new Map(disciplines.map((d) => [d.id, d.name])),
    [disciplines]
  );

  const categoryLabelMap = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      const disc = disciplineMap.get(cat.discipline_id);
      map.set(cat.id, disc ? `${disc} · ${cat.name}` : cat.name);
    }
    return map;
  }, [categories, disciplineMap]);

  function toggleCategorySelection(
    list: string[],
    catId: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) {
    setter(
      list.includes(catId)
        ? list.filter((id) => id !== catId)
        : [...list, catId]
    );
  }

  function handleToggleSecretaryCollect(checked: boolean) {
    setSecretaryCanCollect(checked);
    startTransition(async () => {
      const res = await toggleSecretaryCanCollectAction(checked);
      if (!res.ok) {
        setSecretaryCanCollect(!checked);
        toast.error(res.message ?? "No pudimos guardar el cambio.");
        return;
      }
      toast.success(res.message ?? "Permiso actualizado.");
    });
  }

  function handleCreateStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const res = await createClubStaffMemberAction({
        full_name: fullName,
        email,
        role,
        assigned_category_ids: role === "delegate" ? assignedCategories : [],
      });

      if (!res.ok) {
        toast.error(res.message ?? "No pudimos agregar al integrante.");
        return;
      }

      setCreateOpen(false);
      setCreatedCreds({
        fullName,
        email: email.toLowerCase(),
        temporaryPassword: res.data?.temporaryPassword ?? null,
        emailSimulated: Boolean(res.data?.emailSimulated),
      });
      setFullName("");
      setEmail("");
      setRole("secretary");
      setAssignedCategories([]);
      toast.success(res.message ?? "Integrante agregado.");
    });
  }

  function openEditModal(member: UserClubRow) {
    setEditingStaff(member);
    setEditRole(member.role);
    setEditCategories(member.assigned_category_ids ?? []);
    setEditActive(member.is_active);
  }

  function handleUpdateStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingStaff) return;

    startTransition(async () => {
      const res = await updateClubStaffMemberAction({
        id: editingStaff.id,
        role: editRole,
        assigned_category_ids: editRole === "delegate" ? editCategories : [],
        is_active: editActive,
      });

      if (!res.ok) {
        toast.error(res.message ?? "No pudimos actualizar al integrante.");
        return;
      }

      setEditingStaff(null);
      toast.success(res.message ?? "Integrante actualizado.");
    });
  }

  async function handleCopyCredentials() {
    if (!createdCreds?.temporaryPassword) return;
    const text = `Acceso GREX Socios (${club.name})\nEmail: ${createdCreds.email}\nContraseña temporal: ${createdCreds.temporaryPassword}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPwd(true);
      toast.success("Credenciales copiadas.");
      setTimeout(() => setCopiedPwd(false), 2000);
    } catch {
      toast.error("No pudimos copiar automáticamente.");
    }
  }

  // Cálculo días Fundadores (90 días)
  const founderProgress = React.useMemo(() => {
    if (club.plan_type !== "founder_3pct" || !club.founder_started_at) {
      return null;
    }
    const startMs = new Date(club.founder_started_at).getTime();
    const diffDays = Math.max(
      1,
      Math.min(90, Math.floor((Date.now() - startMs) / (1000 * 60 * 60 * 24)) + 1)
    );
    const endsDate = club.founder_ends_at
      ? new Date(club.founder_ends_at).toLocaleDateString("es-AR")
      : null;
    return { dayNumber: diffDays, endsDate };
  }, [club.plan_type, club.founder_started_at, club.founder_ends_at]);

  return (
    <div className="space-y-6">
      {/* Bloque 1: Equipo Interno y Permisos */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Equipo Interno y Roles</CardTitle>
            <CardDescription>
              Administrá quién accede al panel de tu club y qué categorías ve
              cada Delegado.
            </CardDescription>
          </div>
          <Button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="bg-[var(--club-primary)] text-white hover:opacity-90"
          >
            <UserPlus className="mr-1.5 size-4" />
            Agregar Integrante
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/40 p-3.5">
            <div>
              <Label htmlFor="secretary-collect-switch" className="text-sm">
                Permitir que el Secretario registre cobros
              </Label>
              <p className="text-xs text-muted-foreground">
                Si está activado, el rol Secretario también podrá ver Caja,
                registrar cobros en efectivo/transferencia y anular cobros.
              </p>
            </div>
            <Switch
              id="secretary-collect-switch"
              checked={secretaryCanCollect}
              onCheckedChange={handleToggleSecretaryCollect}
              disabled={isPending}
            />
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Integrante</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Categorías (Delegado)</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {staff.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell>
                      <p className="font-medium">{member.full_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {member.email}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {CLUB_ROLE_LABELS[member.role]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {member.role === "delegate" ? (
                        member.assigned_category_ids.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {member.assigned_category_ids.map((id) => (
                              <Badge
                                key={id}
                                variant="outline"
                                className="text-[11px]"
                              >
                                {categoryLabelMap.get(id) ?? "Categoría"}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          "Sin categorías asignadas"
                        )
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={member.is_active ? "default" : "outline"}
                        className={
                          member.is_active
                            ? "bg-[var(--semaphore-green)] text-white"
                            : ""
                        }
                      >
                        {member.is_active ? "Activo" : "Inactivo"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditModal(member)}
                      >
                        <Pencil className="mr-1.5 size-3.5" />
                        Editar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Bloque 2: Suscripción GREX y Liquidaciones Fundadores 3% */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Suscripción GREX Socios</CardTitle>
            <CardDescription>
              Estado comercial de tu club, proyección en vivo y liquidaciones
              mensuales.
            </CardDescription>
          </div>
          {club.plan_type === "founder_3pct" &&
          !founderLiveMetrics.hasPreviousMonthSettlement ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={handleClosePreviousSettlement}
            >
              {isPending ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              Generar cierre mes anterior
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Tarjeta Estado del Plan Fundador / Estándar */}
          <div className="space-y-3 rounded-lg border bg-muted/40 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Plan actual</p>
                <p className="text-lg font-bold">
                  {CLUB_PLAN_LABELS[club.plan_type]}
                </p>
                {founderProgress ? (
                  <p className="text-xs text-muted-foreground">
                    Día <strong>{founderProgress.dayNumber} de 90</strong> ·
                    Comisión del 3% sobre cobros netos confirmados
                    {founderProgress.endsDate
                      ? ` · Fin del período promocional: ${founderProgress.endsDate}`
                      : ""}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Esquema de suscripción mensual fija por tramo de socios
                    activos.
                  </p>
                )}
              </div>
              <Badge
                className={
                  club.saas_status === "active"
                    ? "bg-[var(--semaphore-green)] text-white"
                    : "bg-[var(--semaphore-red)] text-white"
                }
              >
                {club.saas_status === "active"
                  ? "Cuenta Activa"
                  : "Suspendida SaaS"}
              </Badge>
            </div>

            {founderProgress ? (
              <div className="space-y-2 pt-1">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-[var(--club-primary)] transition-all"
                    style={{
                      width: `${Math.min(100, (founderProgress.dayNumber / 90) * 100)}%`,
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    Socios activos hoy:{" "}
                    <strong className="text-foreground">
                      {founderLiveMetrics.activeMembersCount}
                    </strong>
                  </span>
                  <span>
                    Plan estándar proyectado al día 91:{" "}
                    <strong className="text-foreground">
                      {projectedPlan.name} ({projectedPlan.priceLabel})
                    </strong>{" "}
                    · {projectedPlan.rangeLabel}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* Estimación en Vivo del Mes en Curso (Fundadores 3%) */}
          {club.plan_type === "founder_3pct" ? (
            <div className="space-y-2 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  Estimación en Vivo — Mes en Curso
                </p>
                <span className="text-[11px] text-muted-foreground">
                  Se liquida el día 1 del mes siguiente · Vence el día 10
                </span>
              </div>

              <div className="grid gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Recaudación Confirmada
                  </p>
                  <p className="mt-0.5 text-base font-bold">
                    {formatArs(founderLiveMetrics.currentMonthConfirmed)}
                  </p>
                </div>
                <div className="rounded-md bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Anulaciones / Notas de Crédito
                  </p>
                  <p className="mt-0.5 text-base font-semibold text-muted-foreground">
                    {formatArs(founderLiveMetrics.currentMonthVoided)}
                    {founderLiveMetrics.pendingCreditNotes > 0
                      ? ` (-${formatArs(founderLiveMetrics.pendingCreditNotes)} cr.)`
                      : ""}
                  </p>
                </div>
                <div className="rounded-md bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Base Neta Estimada
                  </p>
                  <p className="mt-0.5 text-base font-bold">
                    {formatArs(founderLiveMetrics.projectedNetBase)}
                  </p>
                </div>
                <div className="rounded-md border border-[var(--club-primary)]/30 bg-[var(--club-primary)]/5 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    Comisión 3% Proyectada
                  </p>
                  <p className="mt-0.5 text-base font-bold text-[var(--club-primary)]">
                    {formatArs(founderLiveMetrics.projectedCommission)}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <p className="text-sm font-semibold">
              Liquidaciones Mensuales (Período Fundadores 3%)
            </p>
            {settlements.length === 0 ? (
              <p className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">
                Aún no se generaron liquidaciones mensuales. La primera se
                emitirá el día 1 del próximo mes con vencimiento el día 10.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Período</TableHead>
                      <TableHead className="text-right">
                        Cobrado Bruto
                      </TableHead>
                      <TableHead className="text-right">
                        Créditos Aplicados
                      </TableHead>
                      <TableHead className="text-right">Base Neta</TableHead>
                      <TableHead className="text-right">
                        Comisión (3%)
                      </TableHead>
                      <TableHead>Vencimiento</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acción</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {settlements.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium">
                          {MONTH_NAMES[(s.period_month - 1) % 12] ??
                            s.period_month}{" "}
                          {s.period_year}
                        </TableCell>
                        <TableCell className="text-right text-xs">
                          {formatArs(Number(s.gross_collected))}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
                          {Number(s.prior_credits_applied) > 0
                            ? `-${formatArs(Number(s.prior_credits_applied))}`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs">
                          {formatArs(Number(s.net_base_amount))}
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {formatArs(Number(s.commission_amount))}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {s.due_date}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              s.status === "paid" ? "default" : "outline"
                            }
                            className={
                              s.status === "paid"
                                ? "bg-[var(--semaphore-green)] text-white"
                                : s.status === "overdue_suspended"
                                  ? "border-[var(--semaphore-red)] text-[var(--semaphore-red)]"
                                  : ""
                            }
                          >
                            {s.status === "paid"
                              ? "Pagada"
                              : s.status === "overdue_suspended"
                                ? "Vencida / Suspendida"
                                : "Pendiente"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {s.status !== "paid" ? (
                            <SuspendedPaymentDialog settlementId={s.id} />
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Acreditada
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Dialog: Agregar Integrante */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Agregar integrante al equipo</DialogTitle>
            <DialogDescription>
              Se creará su acceso con una contraseña temporal segura que podrás
              copiar al instante.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateStaff} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="staff-name">Nombre completo</Label>
              <Input
                id="staff-name"
                required
                placeholder="Ej: Laura Gómez"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={isPending}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="staff-email">Email institucional</Label>
              <Input
                id="staff-email"
                type="email"
                required
                placeholder="tesoreria@clubolimpo.org.ar"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isPending}
              />
            </div>

            <div className="space-y-2">
              <Label>Rol en el club</Label>
              <Select
                value={role}
                onValueChange={(v) => setRole(v as ClubUserRole)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Administrador</SelectItem>
                  <SelectItem value="treasurer">Tesorero</SelectItem>
                  <SelectItem value="secretary">Secretario</SelectItem>
                  <SelectItem value="delegate">Delegado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {role === "delegate" ? (
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                <p className="text-xs font-medium">
                  Categorías visibles para este Delegado:
                </p>
                {categories.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Creá primero disciplinas y categorías en la pestaña
                    anterior.
                  </p>
                ) : (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {categories.map((cat) => (
                      <label
                        key={cat.id}
                        className="flex cursor-pointer items-center gap-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={assignedCategories.includes(cat.id)}
                          onChange={() =>
                            toggleCategorySelection(
                              assignedCategories,
                              cat.id,
                              setAssignedCategories
                            )
                          }
                          disabled={isPending}
                          className="size-4 rounded"
                        />
                        <span>{categoryLabelMap.get(cat.id) ?? cat.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                className="bg-[var(--club-primary)] text-white hover:opacity-90"
              >
                {isPending ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Creando...
                  </>
                ) : (
                  "Crear integrante"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Clave Temporal generada por única vez */}
      <Dialog
        open={Boolean(createdCreds)}
        onOpenChange={(open) => {
          if (!open) setCreatedCreds(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Integrante creado correctamente</DialogTitle>
            <DialogDescription>
              Guardá o compartí estas credenciales con{" "}
              <strong>{createdCreds?.fullName}</strong>. La contraseña temporal
              se muestra por única vez.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3.5 text-sm">
            <p>
              <span className="text-muted-foreground">Email:</span>{" "}
              <strong>{createdCreds?.email}</strong>
            </p>
            {createdCreds?.temporaryPassword ? (
              <p>
                <span className="text-muted-foreground">Clave temporal:</span>{" "}
                <code className="rounded bg-background px-2 py-0.5 font-mono font-bold">
                  {createdCreds.temporaryPassword}
                </code>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Este usuario ya tenía cuenta en GREX Socios y mantiene su
                contraseña actual.
              </p>
            )}
            {createdCreds?.emailSimulated ? (
              <p className="text-xs text-muted-foreground">
                (Modo desarrollo sin `RESEND_API_KEY`: entregá esta clave
                manualmente.)
              </p>
            ) : null}
          </div>
          <DialogFooter>
            {createdCreds?.temporaryPassword ? (
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyCredentials}
              >
                {copiedPwd ? (
                  <Check className="mr-2 size-4 text-[var(--semaphore-green)]" />
                ) : (
                  <Copy className="mr-2 size-4" />
                )}
                Copiar credenciales
              </Button>
            ) : null}
            <Button type="button" onClick={() => setCreatedCreds(null)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Editar Integrante */}
      <Dialog
        open={Boolean(editingStaff)}
        onOpenChange={(open) => {
          if (!open) setEditingStaff(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar integrante</DialogTitle>
            <DialogDescription>
              {editingStaff?.full_name} ({editingStaff?.email})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateStaff} className="space-y-4">
            <div className="space-y-2">
              <Label>Rol en el club</Label>
              <Select
                value={editRole}
                onValueChange={(v) => setEditRole(v as ClubUserRole)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Administrador</SelectItem>
                  <SelectItem value="treasurer">Tesorero</SelectItem>
                  <SelectItem value="secretary">Secretario</SelectItem>
                  <SelectItem value="delegate">Delegado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {editRole === "delegate" ? (
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                <p className="text-xs font-medium">Categorías asignadas:</p>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {categories.map((cat) => (
                    <label
                      key={cat.id}
                      className="flex cursor-pointer items-center gap-2 text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={editCategories.includes(cat.id)}
                        onChange={() =>
                          toggleCategorySelection(
                            editCategories,
                            cat.id,
                            setEditCategories
                          )
                        }
                        disabled={isPending}
                        className="size-4 rounded"
                      />
                      <span>{categoryLabelMap.get(cat.id) ?? cat.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label htmlFor="edit-staff-active" className="text-sm">
                  Usuario activo
                </Label>
                <p className="text-xs text-muted-foreground">
                  El último Administrador activo no puede desactivarse.
                </p>
              </div>
              <Switch
                id="edit-staff-active"
                checked={editActive}
                onCheckedChange={setEditActive}
                disabled={isPending}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingStaff(null)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                className="bg-[var(--club-primary)] text-white hover:opacity-90"
              >
                {isPending ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : null}
                Guardar cambios
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
