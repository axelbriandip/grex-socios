"use client";

import * as React from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  createCategoryAction,
  createDisciplineAction,
  createFeeConceptAction,
  updateCategoryAction,
  updateDisciplineAction,
  updateFeeConceptAction,
} from "@/app/(admin)/admin/configuracion/actions";
import type { Database, FeePeriodicity } from "@/types/database";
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

type DisciplineRow = Database["public"]["Tables"]["disciplines"]["Row"];
type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];
type FeeConceptRow = Database["public"]["Tables"]["fee_concepts"]["Row"];

interface TabStructureProps {
  disciplines: DisciplineRow[];
  categories: CategoryRow[];
  feeConcepts: FeeConceptRow[];
}

const PERIODICITY_LABELS: Record<FeePeriodicity, string> = {
  monthly: "Mensual",
  semiannual: "Semestral",
  annual: "Anual",
  one_time: "Pago Único",
};

function formatArs(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
  }).format(value);
}

export function TabStructure({
  disciplines,
  categories,
  feeConcepts,
}: TabStructureProps) {
  const [isPending, startTransition] = React.useTransition();

  // Form rápido nueva disciplina
  const [newDisciplineName, setNewDisciplineName] = React.useState("");

  // Form rápido nueva categoría por disciplina
  const [newCategoryDrafts, setNewCategoryDrafts] = React.useState<
    Record<string, string>
  >({});

  // Modal renombrar disciplina / categoría
  const [renameDialog, setRenameDialog] = React.useState<{
    type: "discipline" | "category";
    id: string;
    name: string;
  } | null>(null);

  // Modal crear / editar concepto de cuota
  const [conceptDialogOpen, setConceptDialogOpen] = React.useState(false);
  const [editingConceptId, setEditingConceptId] = React.useState<string | null>(
    null
  );
  const [conceptName, setConceptName] = React.useState("");
  const [conceptPeriodicity, setConceptPeriodicity] =
    React.useState<FeePeriodicity>("monthly");
  const [conceptAmount, setConceptAmount] = React.useState("0");
  const [conceptDisciplineId, setConceptDisciplineId] =
    React.useState<string>("none");
  const [conceptCategoryId, setConceptCategoryId] =
    React.useState<string>("none");
  const [conceptStartDate, setConceptStartDate] = React.useState("");
  const [conceptDueDate, setConceptDueDate] = React.useState("");

  const categoriesForSelectedDiscipline = React.useMemo(() => {
    if (conceptDisciplineId === "none") return [];
    return categories.filter((c) => c.discipline_id === conceptDisciplineId);
  }, [categories, conceptDisciplineId]);

  const disciplineMap = React.useMemo(
    () => new Map(disciplines.map((d) => [d.id, d.name])),
    [disciplines]
  );

  const categoryMap = React.useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  function openNewConceptModal() {
    setEditingConceptId(null);
    setConceptName("");
    setConceptPeriodicity("monthly");
    setConceptAmount("");
    setConceptDisciplineId("none");
    setConceptCategoryId("none");
    setConceptStartDate("");
    setConceptDueDate("");
    setConceptDialogOpen(true);
  }

  function openEditConceptModal(concept: FeeConceptRow) {
    setEditingConceptId(concept.id);
    setConceptName(concept.name);
    setConceptPeriodicity(concept.periodicity);
    setConceptAmount(String(concept.base_amount));
    setConceptDisciplineId(concept.discipline_id ?? "none");
    setConceptCategoryId(concept.category_id ?? "none");
    setConceptStartDate(concept.fixed_start_date ?? "");
    setConceptDueDate(concept.fixed_due_date ?? "");
    setConceptDialogOpen(true);
  }

  function handleAddDiscipline(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newDisciplineName.trim()) return;

    startTransition(async () => {
      const res = await createDisciplineAction({ name: newDisciplineName });
      if (!res.ok) {
        toast.error(res.message ?? "Error al crear la disciplina.");
        return;
      }
      setNewDisciplineName("");
      toast.success(res.message ?? "Disciplina creada.");
    });
  }

  function handleAddCategory(disciplineId: string) {
    const draftName = (newCategoryDrafts[disciplineId] ?? "").trim();
    if (!draftName) return;

    startTransition(async () => {
      const res = await createCategoryAction({
        discipline_id: disciplineId,
        name: draftName,
      });
      if (!res.ok) {
        toast.error(res.message ?? "Error al crear la categoría.");
        return;
      }
      setNewCategoryDrafts((prev) => ({ ...prev, [disciplineId]: "" }));
      toast.success(res.message ?? "Categoría creada.");
    });
  }

  function handleSaveRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!renameDialog) return;

    startTransition(async () => {
      const res =
        renameDialog.type === "discipline"
          ? await updateDisciplineAction({
              id: renameDialog.id,
              name: renameDialog.name,
            })
          : await updateCategoryAction({
              id: renameDialog.id,
              name: renameDialog.name,
            });

      if (!res.ok) {
        toast.error(res.message ?? "No pudimos guardar el cambio.");
        return;
      }
      setRenameDialog(null);
      toast.success(res.message ?? "Nombre actualizado.");
    });
  }

  function handleSaveConcept(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const payload = {
      name: conceptName,
      periodicity: conceptPeriodicity,
      base_amount: Number(conceptAmount),
      discipline_id:
        conceptDisciplineId === "none" ? null : conceptDisciplineId,
      category_id: conceptCategoryId === "none" ? null : conceptCategoryId,
      fixed_start_date:
        conceptPeriodicity === "semiannual" || conceptPeriodicity === "annual"
          ? conceptStartDate || null
          : null,
      fixed_due_date:
        conceptPeriodicity === "semiannual" || conceptPeriodicity === "annual"
          ? conceptDueDate || null
          : null,
    };

    startTransition(async () => {
      const res = editingConceptId
        ? await updateFeeConceptAction({ id: editingConceptId, ...payload })
        : await createFeeConceptAction(payload);

      if (!res.ok) {
        toast.error(res.message ?? "Error al guardar el concepto.");
        return;
      }

      setConceptDialogOpen(false);
      toast.success(res.message ?? "Concepto de cuota guardado.");
    });
  }

  const requiresFixedDates =
    conceptPeriodicity === "semiannual" || conceptPeriodicity === "annual";

  return (
    <div className="space-y-6">
      {/* Bloque 1: Disciplinas y Categorías */}
      <Card>
        <CardHeader>
          <CardTitle>Disciplinas y Categorías</CardTitle>
          <CardDescription>
            Armá la estructura deportiva de tu club. Podés activar o desactivar
            elementos sin perder el historial de socios.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleAddDiscipline}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <Input
              placeholder="Nueva disciplina (ej. Fútbol, Básquet, Patín)..."
              value={newDisciplineName}
              onChange={(e) => setNewDisciplineName(e.target.value)}
              disabled={isPending}
              className="sm:max-w-sm"
            />
            <Button
              type="submit"
              disabled={isPending || !newDisciplineName.trim()}
              className="bg-[var(--club-primary)] text-white hover:opacity-90"
            >
              <Plus className="mr-1.5 size-4" />
              Agregar Disciplina
            </Button>
          </form>

          {disciplines.length === 0 ? (
            <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
              Todavía no creaste disciplinas en este club.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {disciplines.map((disc) => {
                const discCategories = categories.filter(
                  (c) => c.discipline_id === disc.id
                );
                return (
                  <div
                    key={disc.id}
                    className="space-y-3 rounded-lg border bg-card p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold">{disc.name}</h3>
                        <Badge
                          variant={disc.is_active ? "secondary" : "outline"}
                          className="text-[11px]"
                        >
                          {disc.is_active ? "Activa" : "Inactiva"}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Renombrar ${disc.name}`}
                          onClick={() =>
                            setRenameDialog({
                              type: "discipline",
                              id: disc.id,
                              name: disc.name,
                            })
                          }
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Switch
                          checked={disc.is_active}
                          disabled={isPending}
                          aria-label={`Activar o desactivar ${disc.name}`}
                          onCheckedChange={(checked) => {
                            startTransition(async () => {
                              const res = await updateDisciplineAction({
                                id: disc.id,
                                is_active: checked,
                              });
                              if (!res.ok) {
                                toast.error(res.message ?? "Error.");
                              } else {
                                toast.success("Estado de disciplina actualizado.");
                              }
                            });
                          }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {discCategories.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Sin categorías cargadas.
                        </p>
                      ) : (
                        discCategories.map((cat) => (
                          <div
                            key={cat.id}
                            className="flex items-center justify-between rounded-md bg-muted/50 px-2.5 py-1.5 text-sm"
                          >
                            <span
                              className={
                                cat.is_active
                                  ? "font-medium"
                                  : "text-muted-foreground line-through"
                              }
                            >
                              {cat.name}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-7"
                                aria-label={`Renombrar ${cat.name}`}
                                onClick={() =>
                                  setRenameDialog({
                                    type: "category",
                                    id: cat.id,
                                    name: cat.name,
                                  })
                                }
                              >
                                <Pencil className="size-3" />
                              </Button>
                              <Switch
                                checked={cat.is_active}
                                disabled={isPending}
                                aria-label={`Activar o desactivar ${cat.name}`}
                                onCheckedChange={(checked) => {
                                  startTransition(async () => {
                                    const res = await updateCategoryAction({
                                      id: cat.id,
                                      is_active: checked,
                                    });
                                    if (!res.ok) {
                                      toast.error(res.message ?? "Error.");
                                    } else {
                                      toast.success(
                                        "Estado de categoría actualizado."
                                      );
                                    }
                                  });
                                }}
                              />
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="flex gap-2 pt-1">
                      <Input
                        placeholder="Agregar categoría (ej. Sub-15)..."
                        value={newCategoryDrafts[disc.id] ?? ""}
                        onChange={(e) =>
                          setNewCategoryDrafts((prev) => ({
                            ...prev,
                            [disc.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddCategory(disc.id);
                          }
                        }}
                        disabled={isPending}
                        className="h-8 text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          isPending ||
                          !(newCategoryDrafts[disc.id] ?? "").trim()
                        }
                        onClick={() => handleAddCategory(disc.id)}
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bloque 2: Catálogo de Conceptos de Cuota */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Conceptos de Cuota y Pagos Únicos</CardTitle>
            <CardDescription>
              Definí los valores base vigentes. Los cambios no prorratean ni
              modifican cuotas ya emitidas (CB-01).
            </CardDescription>
          </div>
          <Button
            type="button"
            onClick={openNewConceptModal}
            className="bg-[var(--club-primary)] text-white hover:opacity-90"
          >
            <Plus className="mr-1.5 size-4" />
            Nuevo Concepto
          </Button>
        </CardHeader>
        <CardContent>
          {feeConcepts.length === 0 ? (
            <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
              Todavía no creaste conceptos de cuota.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Concepto</TableHead>
                    <TableHead>Periodicidad</TableHead>
                    <TableHead>Alcance</TableHead>
                    <TableHead className="text-right">Monto Base</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {feeConcepts.map((fc) => {
                    const discLabel = fc.discipline_id
                      ? disciplineMap.get(fc.discipline_id)
                      : null;
                    const catLabel = fc.category_id
                      ? categoryMap.get(fc.category_id)
                      : null;

                    return (
                      <TableRow key={fc.id}>
                        <TableCell className="font-medium">
                          <div>
                            <p>{fc.name}</p>
                            {fc.fixed_start_date && fc.fixed_due_date ? (
                              <p className="text-[11px] text-muted-foreground">
                                Inicio: {fc.fixed_start_date} · Vence:{" "}
                                {fc.fixed_due_date}
                              </p>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {PERIODICITY_LABELS[fc.periodicity]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {discLabel
                            ? `${discLabel}${catLabel ? ` · ${catLabel}` : ""}`
                            : "General del club"}
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {formatArs(Number(fc.base_amount))}
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={fc.is_active}
                            disabled={isPending}
                            aria-label={`Activar o desactivar ${fc.name}`}
                            onCheckedChange={(checked) => {
                              startTransition(async () => {
                                const res = await updateFeeConceptAction({
                                  id: fc.id,
                                  is_active: checked,
                                });
                                if (!res.ok) {
                                  toast.error(res.message ?? "Error.");
                                } else {
                                  toast.success("Estado de cuota actualizado.");
                                }
                              });
                            }}
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditConceptModal(fc)}
                          >
                            <Pencil className="mr-1.5 size-3.5" />
                            Editar
                          </Button>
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

      {/* Dialog: Renombrar Disciplina o Categoría */}
      <Dialog
        open={Boolean(renameDialog)}
        onOpenChange={(open) => {
          if (!open) setRenameDialog(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Renombrar{" "}
              {renameDialog?.type === "discipline" ? "disciplina" : "categoría"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveRename} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rename-input">Nuevo nombre</Label>
              <Input
                id="rename-input"
                required
                value={renameDialog?.name ?? ""}
                onChange={(e) =>
                  setRenameDialog((prev) =>
                    prev ? { ...prev, name: e.target.value } : null
                  )
                }
                disabled={isPending}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRenameDialog(null)}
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
                Guardar nombre
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Crear / Editar Concepto de Cuota */}
      <Dialog open={conceptDialogOpen} onOpenChange={setConceptDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingConceptId
                ? "Editar concepto de cuota"
                : "Crear concepto de cuota"}
            </DialogTitle>
            <DialogDescription>
              Definí periodicidad, valor base y vinculación opcional a una
              disciplina o categoría.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveConcept} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="concept-name">Nombre del concepto</Label>
              <Input
                id="concept-name"
                required
                placeholder="Ej: Cuota Deportiva Fútbol"
                value={conceptName}
                onChange={(e) => setConceptName(e.target.value)}
                disabled={isPending}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Periodicidad</Label>
                <Select
                  value={conceptPeriodicity}
                  onValueChange={(v) =>
                    setConceptPeriodicity(v as FeePeriodicity)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">Mensual</SelectItem>
                    <SelectItem value="semiannual">Semestral</SelectItem>
                    <SelectItem value="annual">Anual</SelectItem>
                    <SelectItem value="one_time">Pago Único</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="concept-amount">Monto base ($ ARS)</Label>
                <Input
                  id="concept-amount"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={conceptAmount}
                  onChange={(e) => setConceptAmount(e.target.value)}
                  disabled={isPending}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Disciplina (opcional)</Label>
                <Select
                  value={conceptDisciplineId}
                  onValueChange={(v) => {
                    setConceptDisciplineId(v);
                    setConceptCategoryId("none");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">General del club</SelectItem>
                    {disciplines.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Categoría (opcional)</Label>
                <Select
                  value={conceptCategoryId}
                  onValueChange={setConceptCategoryId}
                  disabled={conceptDisciplineId === "none"}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Todas las categorías</SelectItem>
                    {categoriesForSelectedDiscipline.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {requiresFixedDates ? (
              <div className="grid gap-4 rounded-lg border bg-muted/40 p-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="fixed-start" className="text-xs">
                    Fecha inicio / emisión fija
                  </Label>
                  <Input
                    id="fixed-start"
                    type="date"
                    required
                    value={conceptStartDate}
                    onChange={(e) => setConceptStartDate(e.target.value)}
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="fixed-due" className="text-xs">
                    Fecha vencimiento fija
                  </Label>
                  <Input
                    id="fixed-due"
                    type="date"
                    required
                    value={conceptDueDate}
                    onChange={(e) => setConceptDueDate(e.target.value)}
                    disabled={isPending}
                  />
                </div>
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setConceptDialogOpen(false)}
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
                Guardar concepto
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
