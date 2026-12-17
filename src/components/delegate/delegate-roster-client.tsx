"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  XCircle,
} from "lucide-react";
import type { SemaphoreStatus } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export interface DelegatePlayerCard {
  id: string;
  first_name: string;
  last_name: string;
  category_labels: string[];
  semaphore_status: SemaphoreStatus;
  semaphore_reasons: string[];
}

interface DelegateRosterClientProps {
  assignedCategoryNames: string[];
  players: DelegatePlayerCard[];
  isAdminPreview: boolean;
}

export function DelegateRosterClient({
  assignedCategoryNames,
  players,
  isAdminPreview,
}: DelegateRosterClientProps) {
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | SemaphoreStatus
  >("all");

  const counts = React.useMemo(() => {
    let green = 0;
    let yellow = 0;
    let red = 0;
    for (const p of players) {
      if (p.semaphore_status === "green") green += 1;
      else if (p.semaphore_status === "yellow") yellow += 1;
      else red += 1;
    }
    return { total: players.length, green, yellow, red };
  }, [players]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (statusFilter !== "all" && p.semaphore_status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${p.last_name} ${p.first_name} ${p.category_labels.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [players, search, statusFilter]);

  return (
    <section className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">
            Vista Simplificada · Delegado
          </CardTitle>
          <CardDescription className="text-xs">
            Estado de habilitación en cancha y apto médico (sin montos ni datos
            financieros).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              {isAdminPreview
                ? "Vista previa Administrador (todas las categorías):"
                : "Categorías asignadas:"}
            </span>
            {assignedCategoryNames.length > 0 ? (
              assignedCategoryNames.map((name) => (
                <Badge key={name} variant="secondary" className="text-xs">
                  {name}
                </Badge>
              ))
            ) : !isAdminPreview ? (
              <span className="text-xs text-muted-foreground">
                Sin categorías asignadas aún.
              </span>
            ) : null}
          </div>

          {/* Buscador rápido */}
          <div className="relative">
            <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <Input
              placeholder="Buscar jugador por nombre o apellido..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Filtros rápidos tipo pill */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === "all"
                  ? "bg-foreground text-background"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              Todos ({counts.total})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("green")}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === "green"
                  ? "bg-[var(--semaphore-green)] text-white"
                  : "bg-[var(--semaphore-green)]/15 text-[var(--semaphore-green)]"
              }`}
            >
              Habilitados Verde ({counts.green})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("yellow")}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === "yellow"
                  ? "bg-[var(--semaphore-yellow)] text-white"
                  : "bg-[var(--semaphore-yellow)]/15 text-[var(--semaphore-yellow)]"
              }`}
            >
              Atención Amarillo ({counts.yellow})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("red")}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === "red"
                  ? "bg-[var(--semaphore-red)] text-white"
                  : "bg-[var(--semaphore-red)]/15 text-[var(--semaphore-red)]"
              }`}
            >
              Inhabilitados Rojo ({counts.red})
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Tarjetas de Jugadores */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {players.length === 0
              ? "Todavía no hay jugadores activos cargados en tus categorías asignadas."
              : "No encontramos jugadores con el filtro seleccionado."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((player) => {
            const initials =
              `${player.first_name[0] ?? ""}${player.last_name[0] ?? ""}`.toUpperCase() ||
              "JU";

            const sem = {
              green: {
                bg: "bg-[var(--semaphore-green)]",
                label: "Habilitado",
                Icon: CheckCircle2,
              },
              yellow: {
                bg: "bg-[var(--semaphore-yellow)]",
                label: "Atención",
                Icon: AlertTriangle,
              },
              red: {
                bg: "bg-[var(--semaphore-red)]",
                label: "Inhabilitado",
                Icon: XCircle,
              },
            }[player.semaphore_status];
            const SemIcon = sem.Icon;

            return (
              <Card key={player.id}>
                <CardContent className="flex items-center justify-between gap-3 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--club-primary)]/15 text-sm font-bold text-[var(--club-primary)]">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {player.last_name}, {player.first_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {player.category_labels.join(" · ") || "Sin categoría"}
                      </p>
                      {player.semaphore_reasons.length > 0 ? (
                        <p className="mt-0.5 text-xs font-medium text-foreground/85">
                          {player.semaphore_reasons.join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div
                    className={`flex shrink-0 flex-col items-center justify-center rounded-xl px-3 py-2 text-white ${sem.bg}`}
                  >
                    <SemIcon className="size-5" />
                    <span className="mt-0.5 text-[10px] font-bold uppercase">
                      {sem.label}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
