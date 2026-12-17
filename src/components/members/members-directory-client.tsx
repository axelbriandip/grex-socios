"use client";

import * as React from "react";
import Link from "next/link";
import {
  Banknote,
  Download,
  Eye,
  FileSpreadsheet,
  MessageCircle,
  Search,
  Users,
  X,
} from "lucide-react";
import type {
  MemberDocStatus,
  MemberFinancialStatus,
  MemberStatus,
  SemaphoreStatus,
} from "@/types/database";
import { QuickPaymentModal } from "@/components/billing/quick-payment-modal";
import {
  NewMemberModal,
  type SimpleCategory,
  type SimpleDiscipline,
  type SimpleFeeConcept,
} from "@/components/members/new-member-modal";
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

export interface DirectoryMemberRow {
  id: string;
  member_number: number;
  dni: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone_whatsapp: string | null;
  status: MemberStatus;
  financial_status: MemberFinancialStatus;
  semaphore_status: SemaphoreStatus;
  semaphore_reasons: string[];
  overdue_debt: number;
  category_ids: string[];
  discipline_ids: string[];
  category_labels: string[];
  medical_status: MemberDocStatus;
  medical_days_left: number | null;
}

interface MembersDirectoryClientProps {
  clubName: string;
  clubSlug: string;
  appUrl: string;
  members: DirectoryMemberRow[];
  disciplines: SimpleDiscipline[];
  categories: SimpleCategory[];
  feeConcepts: SimpleFeeConcept[];
  canEditMembers: boolean;
  canCollect: boolean;
  initialSearch?: string;
  initialFinancialFilter?: string;
  initialDocFilter?: string;
}

const SEMAPHORE_DOT: Record<SemaphoreStatus, string> = {
  green: "bg-[var(--semaphore-green)]",
  yellow: "bg-[var(--semaphore-yellow)]",
  red: "bg-[var(--semaphore-red)]",
};

const SEMAPHORE_TITLE: Record<SemaphoreStatus, string> = {
  green: "Verde: Habilitado",
  yellow: "Amarillo: Atención",
  red: "Rojo: Inhabilitado",
};

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

function getMedicalBadge(
  status: MemberDocStatus,
  daysLeft: number | null
): { label: string; className: string } {
  if (status === "valid") {
    return {
      label: "Vigente",
      className:
        "border-[var(--semaphore-green)]/50 text-[var(--semaphore-green)]",
    };
  }
  if (status === "expiring_soon") {
    return {
      label:
        daysLeft !== null ? `Por vencer (${daysLeft}d)` : "Por vencer",
      className:
        "border-[var(--semaphore-yellow)]/50 text-[var(--semaphore-yellow)]",
    };
  }
  if (status === "expired") {
    return {
      label: "Vencido",
      className: "border-[var(--semaphore-red)]/50 text-[var(--semaphore-red)]",
    };
  }
  return {
    label: "Faltante",
    className: "text-muted-foreground",
  };
}

export function MembersDirectoryClient({
  clubName,
  clubSlug,
  appUrl,
  members,
  disciplines,
  categories,
  feeConcepts,
  canEditMembers,
  canCollect,
  initialSearch = "",
  initialFinancialFilter = "all",
  initialDocFilter = "all",
}: MembersDirectoryClientProps) {
  const [search, setSearch] = React.useState(initialSearch);
  const [statusFilter, setStatusFilter] = React.useState<string>("active");
  const [financialFilter, setFinancialFilter] = React.useState<string>(
    ["all", "up_to_date", "moroso", "suspended"].includes(
      initialFinancialFilter
    )
      ? initialFinancialFilter
      : "all"
  );
  const [docFilter, setDocFilter] = React.useState<string>(
    ["all", "valid", "expiring_soon", "expired", "missing"].includes(
      initialDocFilter
    )
      ? initialDocFilter
      : "all"
  );
  const [disciplineFilter, setDisciplineFilter] = React.useState<string>("all");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const [semaphoreFilter, setSemaphoreFilter] = React.useState<string>("all");

  const activeCount = React.useMemo(
    () => members.filter((m) => m.status === "active").length,
    [members]
  );

  const cascadedCategories = React.useMemo(() => {
    if (disciplineFilter === "all") return categories;
    return categories.filter((c) => c.discipline_id === disciplineFilter);
  }, [categories, disciplineFilter]);

  const filteredMembers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (financialFilter !== "all" && m.financial_status !== financialFilter)
        return false;
      if (docFilter !== "all" && m.medical_status !== docFilter) return false;
      if (
        disciplineFilter !== "all" &&
        !m.discipline_ids.includes(disciplineFilter)
      ) {
        return false;
      }
      if (
        categoryFilter !== "all" &&
        !m.category_ids.includes(categoryFilter)
      ) {
        return false;
      }
      if (semaphoreFilter !== "all" && m.semaphore_status !== semaphoreFilter)
        return false;
      if (q) {
        const hay =
          `${m.last_name} ${m.first_name} ${m.dni} ${m.member_number}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    members,
    search,
    statusFilter,
    financialFilter,
    docFilter,
    disciplineFilter,
    categoryFilter,
    semaphoreFilter,
  ]);

  function handleClearFilters() {
    setSearch("");
    setStatusFilter("active");
    setFinancialFilter("all");
    setDocFilter("all");
    setDisciplineFilter("all");
    setCategoryFilter("all");
    setSemaphoreFilter("all");
  }

  function handleExportCsv() {
    const headers = [
      "Nro Socio",
      "Apellido",
      "Nombre",
      "DNI",
      "Email",
      "WhatsApp",
      "Estado",
      "Solvencia",
      "Semáforo",
      "Categorías",
    ];
    const rows = filteredMembers.map((m) => [
      String(m.member_number),
      m.last_name,
      m.first_name,
      m.dni,
      m.email ?? "",
      m.phone_whatsapp ?? "",
      m.status === "active" ? "Activo" : "Inactivo",
      m.financial_status,
      m.semaphore_status,
      m.category_labels.join(" | "),
    ]);

    const csvLines = [headers, ...rows]
      .map((cols) =>
        cols
          .map((c) => `"${String(c).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\r\n");

    const blob = new Blob([`\uFEFF${csvLines}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `padron-${clubSlug}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function buildWhatsappUrl(m: DirectoryMemberRow): string | null {
    const cleanPhone = (m.phone_whatsapp ?? "").replace(/\D/g, "");
    if (!cleanPhone) return null;
    const portalUrl = `${appUrl.replace(/\/$/, "")}/c/${clubSlug}/login`;
    const msg =
      m.overdue_debt > 0 && canCollect
        ? `Hola ${m.first_name}! Te escribimos desde ${clubName}. Tenés cuotas vencidas por ${formatArs(m.overdue_debt)}. Podés consultar tu detalle y abonar desde tu Portal del Socio: ${portalUrl}`
        : `Hola ${m.first_name}! Te escribimos desde ${clubName}. Recordá que podés ver tu Carnet Digital y estado de cuenta en: ${portalUrl}`;
    return `https://wa.me/549${cleanPhone}?text=${encodeURIComponent(msg)}`;
  }

  return (
    <section className="space-y-6">
      {/* Encabezado A-04 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Padrón de Socios (Total Activos: {activeCount})
          </h1>
          <p className="text-sm text-muted-foreground">
            {clubName} · Filtrá por solvencia, disciplina, categoría o semáforo
            del carnet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditMembers ? (
            <>
              <NewMemberModal
                clubName={clubName}
                disciplines={disciplines}
                categories={categories}
                feeConcepts={feeConcepts}
              />
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/socios/importar">
                  <FileSpreadsheet className="mr-1.5 size-4" />
                  Importar Excel / CSV
                </Link>
              </Button>
            </>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={filteredMembers.length === 0}
          >
            <Download className="mr-1.5 size-4" />
            Exportar CSV
          </Button>
          {canCollect ? <QuickPaymentModal /> : null}
        </div>
      </div>

      {/* Barra de Filtros Combinables en una sola línea (desktop) */}
      <Card>
        <CardContent className="pt-5">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-7">
            <div className="relative">
              <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
              <Input
                placeholder="Nombre o DNI..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Activos</SelectItem>
                <SelectItem value="inactive">Inactivos / Baja</SelectItem>
                <SelectItem value="all">Todos los estados</SelectItem>
              </SelectContent>
            </Select>

            <Select value={financialFilter} onValueChange={setFinancialFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Solvencia" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toda solvencia</SelectItem>
                <SelectItem value="up_to_date">Al día</SelectItem>
                <SelectItem value="moroso">Morosos</SelectItem>
                <SelectItem value="suspended">Suspendidos</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={disciplineFilter}
              onValueChange={(v) => {
                setDisciplineFilter(v);
                setCategoryFilter("all");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Disciplina" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las disciplinas</SelectItem>
                {disciplines.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Categoría" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las categorías</SelectItem>
                {cascadedCategories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={semaphoreFilter} onValueChange={setSemaphoreFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Semáforo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los semáforos</SelectItem>
                <SelectItem value="green">Verde (Habilitado)</SelectItem>
                <SelectItem value="yellow">Amarillo (Atención)</SelectItem>
                <SelectItem value="red">Rojo (Inhabilitado)</SelectItem>
              </SelectContent>
            </Select>

            <Select value={docFilter} onValueChange={setDocFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Apto Médico" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todo Apto Médico</SelectItem>
                <SelectItem value="valid">Vigente</SelectItem>
                <SelectItem value="expiring_soon">Por vencer</SelectItem>
                <SelectItem value="expired">Vencido</SelectItem>
                <SelectItem value="missing">Faltante</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Tabla Principal o Empty States */}
      {members.length === 0 ? (
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <Users className="size-6" />
            </div>
            <CardTitle className="text-base">
              Todavía no cargaste socios en el padrón.
            </CardTitle>
            <CardDescription>
              Creá el primero manualmente o importá tu planilla para empezar.
            </CardDescription>
          </CardHeader>
          {canEditMembers ? (
            <CardContent className="flex justify-center pb-6">
              <NewMemberModal
                clubName={clubName}
                disciplines={disciplines}
                categories={categories}
                feeConcepts={feeConcepts}
                triggerLabel="Cargar Primer Socio"
              />
            </CardContent>
          ) : null}
        </Card>
      ) : filteredMembers.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              No encontramos socios que coincidan con los filtros aplicados.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClearFilters}
            >
              <X className="mr-1.5 size-3.5" />
              Limpiar filtros
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Semáforo</TableHead>
                    <TableHead>Socio</TableHead>
                    <TableHead>Disciplina / Categoría</TableHead>
                    <TableHead>Estado Financiero</TableHead>
                    <TableHead>Apto Médico</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredMembers.map((m) => {
                    const tooltipText =
                      m.semaphore_reasons.length > 0
                        ? `${SEMAPHORE_TITLE[m.semaphore_status]}: ${m.semaphore_reasons.join(" + ")}`
                        : SEMAPHORE_TITLE[m.semaphore_status];

                    const medBadge = getMedicalBadge(
                      m.medical_status,
                      m.medical_days_left
                    );
                    const wppUrl = buildWhatsappUrl(m);

                    return (
                      <TableRow key={m.id}>
                        <TableCell>
                          <div
                            className="flex items-center justify-center"
                            title={tooltipText}
                          >
                            <span
                              className={`size-3.5 rounded-full ${SEMAPHORE_DOT[m.semaphore_status]}`}
                            />
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Link
                              href={`/admin/socios/${m.id}`}
                              className="font-medium hover:underline"
                            >
                              {m.last_name}, {m.first_name}
                            </Link>
                            {m.status === "inactive" ? (
                              <Badge variant="outline" className="text-[10px]">
                                Baja
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            DNI {m.dni} · #{m.member_number}
                          </p>
                        </TableCell>

                        <TableCell>
                          {m.category_labels.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {m.category_labels.map((label) => (
                                <Badge
                                  key={label}
                                  variant="secondary"
                                  className="text-[11px] font-normal"
                                >
                                  {label}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Sin asignar
                            </span>
                          )}
                        </TableCell>

                        <TableCell>
                          {m.financial_status === "up_to_date" ? (
                            <Badge
                              variant="outline"
                              className="border-[var(--semaphore-green)]/50 text-[var(--semaphore-green)]"
                            >
                              Al día
                            </Badge>
                          ) : m.financial_status === "moroso" ? (
                            <Badge
                              variant="outline"
                              className="border-[var(--semaphore-yellow)]/50 text-[var(--semaphore-yellow)]"
                            >
                              Moroso
                              {canCollect && m.overdue_debt > 0
                                ? ` · ${formatArs(m.overdue_debt)}`
                                : ""}
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-[var(--semaphore-red)]/50 text-[var(--semaphore-red)]"
                            >
                              Suspendido
                              {canCollect && m.overdue_debt > 0
                                ? ` · ${formatArs(m.overdue_debt)}`
                                : ""}
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell>
                          <Badge
                            variant="outline"
                            className={medBadge.className}
                          >
                            {medBadge.label}
                          </Badge>
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {canCollect ? (
                              <QuickPaymentModal
                                preselectedMember={{
                                  id: m.id,
                                  first_name: m.first_name,
                                  last_name: m.last_name,
                                  dni: m.dni,
                                  member_number: m.member_number,
                                }}
                                trigger={
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    title="Registrar cobro"
                                  >
                                    <Banknote className="mr-1 size-3.5" />
                                    Cobrar
                                  </Button>
                                }
                              />
                            ) : null}

                            {wppUrl ? (
                              <Button
                                asChild
                                size="icon"
                                variant="ghost"
                                title="Contactar por WhatsApp"
                              >
                                <a
                                  href={wppUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <MessageCircle className="size-4 text-[var(--semaphore-green)]" />
                                  <span className="sr-only">WhatsApp</span>
                                </a>
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                disabled
                                title="Sin número de WhatsApp cargado"
                              >
                                <MessageCircle className="size-4 opacity-40" />
                              </Button>
                            )}

                            <Button
                              asChild
                              size="sm"
                              variant="ghost"
                              title="Ver Ficha 360°"
                            >
                              <Link href={`/admin/socios/${m.id}`}>
                                <Eye className="mr-1 size-3.5" />
                                Ver Ficha
                              </Link>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
