"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { createOneTimeObligationAction } from "@/lib/actions/billing";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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

interface DisciplineOption {
  id: string;
  name: string;
}

interface CategoryOption {
  id: string;
  discipline_id: string;
  name: string;
}

interface OneTimeObligationModalProps {
  mode: "single" | "batch";
  memberId?: string;
  memberLabel?: string;
  disciplines?: DisciplineOption[];
  categories?: CategoryOption[];
  triggerLabel?: string;
}

function getDefaultDueDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 10);
  return d.toISOString().slice(0, 10);
}

export function OneTimeObligationModal({
  mode,
  memberId,
  memberLabel,
  disciplines = [],
  categories = [],
  triggerLabel,
}: OneTimeObligationModalProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [scope, setScope] = React.useState<
    "single" | "all_active" | "discipline" | "category"
  >(mode === "single" ? "single" : "all_active");
  const [disciplineId, setDisciplineId] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [conceptName, setConceptName] = React.useState("");
  const [baseAmount, setBaseAmount] = React.useState("");
  const [dueDate, setDueDate] = React.useState(getDefaultDueDate);
  const [notes, setNotes] = React.useState("");
  const [isPending, startTransition] = React.useTransition();

  const disciplineMap = React.useMemo(
    () => new Map(disciplines.map((d) => [d.id, d.name])),
    [disciplines]
  );

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const res = await createOneTimeObligationAction({
        scope: mode === "single" ? "single" : scope,
        memberId: mode === "single" ? memberId : undefined,
        disciplineId: scope === "discipline" ? disciplineId : undefined,
        categoryId: scope === "category" ? categoryId : undefined,
        conceptName,
        baseAmount: Number(baseAmount),
        dueDate,
        notes,
      });

      if (!res.ok) {
        toast.error(res.message ?? "No pudimos asignar el pago único.");
        return;
      }

      toast.success(res.message ?? "Pago único asignado.");
      setConceptName("");
      setBaseAmount("");
      setNotes("");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Plus className="mr-1.5 size-4" />
          {triggerLabel ??
            (mode === "single" ? "Asignar Pago Único" : "Pago Único por Lote")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === "single"
              ? "Asignar Pago Único"
              : "Asignar Pago Único por Lote"}
          </DialogTitle>
          <DialogDescription>
            {mode === "single"
              ? `Se generará una obligación independiente para ${memberLabel ?? "este socio"}.`
              : "Creá una obligación única (ej. Indumentaria, Seguro, Rifa) para un grupo de socios activos."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "batch" ? (
            <>
              <div className="space-y-2">
                <Label>Destinatarios</Label>
                <Select
                  value={scope}
                  onValueChange={(v) =>
                    setScope(
                      v as "all_active" | "discipline" | "category"
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all_active">
                      Todos los socios activos del club
                    </SelectItem>
                    <SelectItem value="discipline">
                      Socios de una Disciplina
                    </SelectItem>
                    <SelectItem value="category">
                      Socios de una Categoría
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {scope === "discipline" ? (
                <div className="space-y-2">
                  <Label>Disciplina</Label>
                  <Select
                    value={disciplineId}
                    onValueChange={setDisciplineId}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccioná una disciplina..." />
                    </SelectTrigger>
                    <SelectContent>
                      {disciplines.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              {scope === "category" ? (
                <div className="space-y-2">
                  <Label>Categoría</Label>
                  <Select value={categoryId} onValueChange={setCategoryId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccioná una categoría..." />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {disciplineMap.get(c.discipline_id)
                            ? `${disciplineMap.get(c.discipline_id)} · ${c.name}`
                            : c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="onetime-concept">Concepto</Label>
            <Input
              id="onetime-concept"
              required
              placeholder="Ej: Indumentaria 2026, Seguro Anual, Saldo anterior..."
              value={conceptName}
              onChange={(e) => setConceptName(e.target.value)}
              disabled={isPending}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="onetime-amount">Monto ($ ARS)</Label>
              <Input
                id="onetime-amount"
                type="number"
                min={1}
                step="0.01"
                required
                placeholder="15000"
                value={baseAmount}
                onChange={(e) => setBaseAmount(e.target.value)}
                disabled={isPending}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="onetime-due">Fecha de vencimiento</Label>
              <Input
                id="onetime-due"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={isPending}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="onetime-notes">Observaciones (opcional)</Label>
            <Input
              id="onetime-notes"
              placeholder="Detalle visible en cuenta corriente..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isPending}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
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
                  Asignando...
                </>
              ) : (
                "Asignar pago único"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
