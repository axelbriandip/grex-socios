"use client";

import * as React from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  executeMembersImportAction,
  validateImportRowsAction,
  type ImportCredentialRow,
  type RawImportRow,
  type ValidatedImportRow,
} from "@/lib/actions/import-members";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface ImportMembersClientProps {
  clubName: string;
  clubSlug: string;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function normalizeHeaderKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, "_");
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    const d = String(val.getUTCDate()).padStart(2, "0");
    const m = String(val.getUTCMonth() + 1).padStart(2, "0");
    const y = val.getUTCFullYear();
    return `${d}/${m}/${y}`;
  }
  return String(val).trim();
}

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const lines = [headers, ...rows]
    .map((cols) =>
      cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")
    )
    .join("\r\n");

  const blob = new Blob([`\uFEFF${lines}`], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ImportMembersClient({
  clubName,
  clubSlug,
}: ImportMembersClientProps) {
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [validatedRows, setValidatedRows] = React.useState<
    ValidatedImportRow[]
  >([]);
  const [summary, setSummary] = React.useState<{
    validCount: number;
    warningCount: number;
    errorCount: number;
  } | null>(null);
  const [sendWelcomeEmails, setSendWelcomeEmails] = React.useState(false);

  const [isValidating, startValidateTransition] = React.useTransition();
  const [isImporting, startImportTransition] = React.useTransition();

  const [importResult, setImportResult] = React.useState<{
    importedCount: number;
    skippedCount: number;
    credentials: ImportCredentialRow[];
  } | null>(null);

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      toast.error("El archivo supera el máximo permitido (5 MB).");
      event.target.value = "";
      return;
    }

    setFileName(file.name);
    setImportResult(null);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, {
        type: "array",
        cellDates: true,
      });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        toast.error("El archivo no contiene hojas legibles.");
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
        raw: false,
      });

      if (rawJson.length === 0) {
        toast.error("La planilla está vacía.");
        return;
      }

      const mappedRows: RawImportRow[] = rawJson.map((record, idx) => {
        const normMap = new Map<string, string>();
        for (const [k, v] of Object.entries(record)) {
          normMap.set(normalizeHeaderKey(k), cellToString(v));
        }

        return {
          rowNumber: idx + 2, // Fila 1 es encabezado
          apellido: normMap.get("apellido") ?? "",
          nombre: normMap.get("nombre") ?? "",
          dni: normMap.get("dni") ?? "",
          email: normMap.get("email") ?? "",
          telefono_whatsapp:
            normMap.get("telefono_whatsapp") ?? normMap.get("whatsapp") ?? "",
          fecha_nacimiento: normMap.get("fecha_nacimiento") ?? "",
          disciplina: normMap.get("disciplina") ?? "",
          categoria: normMap.get("categoria") ?? "",
          concepto_cuota: normMap.get("concepto_cuota") ?? "",
          vencimiento_apto_medico: normMap.get("vencimiento_apto_medico") ?? "",
          deuda_inicial:
            normMap.get("deuda_inicial") ??
            normMap.get("deuda_inicial_monto") ??
            "",
          tutor_nombre: normMap.get("tutor_nombre") ?? "",
          tutor_telefono: normMap.get("tutor_telefono") ?? "",
          tutor_email: normMap.get("tutor_email") ?? "",
        };
      });

      startValidateTransition(async () => {
        const res = await validateImportRowsAction(mappedRows);
        if (!res.ok) {
          toast.error(res.message ?? "No pudimos validar la planilla.");
          return;
        }
        setValidatedRows(res.rows);
        setSummary(res.summary);
        toast.success(`Archivo validado: ${res.rows.length} fila(s) analizadas.`);
      });
    } catch {
      toast.error(
        "No pudimos leer el archivo. Asegurate de subir un .xlsx o .csv válido."
      );
    }
  }

  function handleDownloadErrorRowsCsv() {
    const errRows = validatedRows.filter((r) => r.status === "error");
    if (errRows.length === 0) return;

    downloadCsv(
      `errores-importacion-${clubSlug}.csv`,
      ["Fila", "Apellido", "Nombre", "DNI", "Email", "Errores detectados"],
      errRows.map((r) => [
        String(r.rowNumber),
        r.raw.apellido,
        r.raw.nombre,
        r.raw.dni,
        r.raw.email,
        r.errors.join(" | "),
      ])
    );
  }

  function handleExecuteImport() {
    startImportTransition(async () => {
      const res = await executeMembersImportAction({
        rows: validatedRows,
        sendWelcomeEmails,
      });

      if (!res.ok) {
        toast.error(res.message ?? "No pudimos completar la importación.");
        return;
      }

      toast.success(res.message ?? "Importación finalizada.");
      setImportResult({
        importedCount: res.importedCount,
        skippedCount: res.skippedCount,
        credentials: res.credentials,
      });
    });
  }

  function handleDownloadCredentialsCsv() {
    if (!importResult || importResult.credentials.length === 0) return;
    downloadCsv(
      `credenciales-${clubSlug}.csv`,
      ["Apellido", "Nombre", "DNI", "Clave Temporal", "Link Portal"],
      importResult.credentials.map((c) => [
        c.apellido,
        c.nombre,
        c.dni,
        c.temporaryPassword,
        c.portalLoginUrl,
      ])
    );
  }

  const importableCount =
    (summary?.validCount ?? 0) + (summary?.warningCount ?? 0);

  return (
    <section className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
          <Link href="/admin/socios">
            <ArrowLeft className="mr-1.5 size-4" />
            Volver al Padrón
          </Link>
        </Button>

        <h1 className="text-2xl font-bold tracking-tight">
          Importador Masivo de Socios (Excel / CSV)
        </h1>
        <p className="text-sm text-muted-foreground">
          {clubName} · Subí tu planilla normalizada, revisá la validación fila
          por fila e importá en 1 clic.
        </p>
      </div>

      {/* PANTALLA DE RESULTADO FINAL */}
      {importResult ? (
        <Card className="border-[var(--semaphore-green)]/40">
          <CardHeader className="text-center">
            <CheckCircle2 className="mx-auto mb-2 size-12 text-[var(--semaphore-green)]" />
            <CardTitle className="text-xl">
              ¡Listo! Se importaron {importResult.importedCount} socios
              correctamente.
            </CardTitle>
            <CardDescription>
              {importResult.skippedCount > 0
                ? `${importResult.skippedCount} fila(s) con error o duplicadas fueron omitidas.`
                : "Todas las filas válidas fueron incorporadas al padrón."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap justify-center gap-3 pb-6">
            {importResult.credentials.length > 0 ? (
              <Button
                type="button"
                onClick={handleDownloadCredentialsCsv}
                className="bg-[var(--club-primary)] text-white hover:opacity-90"
              >
                <Download className="mr-2 size-4" />
                Descargar CSV de Credenciales Generadas (
                {importResult.credentials.length})
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href="/admin/socios">Ir al Padrón de Socios</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* PASO 1: PLANTILLA Y SUBIDA */}
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  1. Descargá la plantilla y subí tu archivo
                </CardTitle>
                <CardDescription className="text-xs">
                  Acepta archivos <code>.xlsx</code> o <code>.csv</code> (máximo
                  5 MB, hasta 1.000 filas por lote).
                </CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <a href="/api/members/import-template">
                  <FileSpreadsheet className="mr-1.5 size-4 text-[var(--semaphore-green)]" />
                  Descargar Plantilla Excel (.xlsx)
                </a>
              </Button>
            </CardHeader>
            <CardContent>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed bg-muted/30 px-6 py-8 text-center transition-colors hover:bg-muted/50">
                {isValidating ? (
                  <Loader2 className="mb-2 size-8 animate-spin text-[var(--club-primary)]" />
                ) : (
                  <Upload className="mb-2 size-8 text-muted-foreground" />
                )}
                <p className="text-sm font-semibold">
                  {isValidating
                    ? "Validando filas contra el padrón del club..."
                    : fileName
                      ? `Archivo cargado: ${fileName} (clic para cambiar)`
                      : "Hacé clic para seleccionar tu archivo .xlsx o .csv"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Una sola fila por persona. Podés separar múltiples categorías
                  o cuotas con coma.
                </p>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  disabled={isValidating || isImporting}
                  className="hidden"
                />
              </label>
            </CardContent>
          </Card>

          {/* PASO 2: PREVISUALIZACIÓN Y VALIDACIÓN */}
          {summary ? (
            <Card>
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      2. Previsualización y Validación ({validatedRows.length}{" "}
                      filas)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Las filas válidas y con advertencias se importarán; las
                      filas con errores bloqueantes serán omitidas.
                    </CardDescription>
                  </div>

                  {summary.errorCount > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleDownloadErrorRowsCsv}
                    >
                      <Download className="mr-1.5 size-4 text-destructive" />
                      Descargar filas con error ({summary.errorCount})
                    </Button>
                  ) : null}
                </div>

                {/* Contadores de Validación */}
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--semaphore-green)]/15 px-3 py-1 text-[var(--semaphore-green)]">
                    <CheckCircle2 className="size-3.5" />
                    Válidas ({summary.validCount})
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--semaphore-yellow)]/15 px-3 py-1 text-[var(--semaphore-yellow)]">
                    <AlertTriangle className="size-3.5" />
                    Con advertencias ({summary.warningCount})
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--semaphore-red)]/15 px-3 py-1 text-[var(--semaphore-red)]">
                    <XCircle className="size-3.5" />
                    Con errores bloqueantes ({summary.errorCount})
                  </span>
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="max-h-96 overflow-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">Fila</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Socio</TableHead>
                        <TableHead>DNI</TableHead>
                        <TableHead>Asignaciones</TableHead>
                        <TableHead>Detalle de validación</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {validatedRows.map((r) => (
                        <TableRow
                          key={r.rowNumber}
                          className={
                            r.status === "error" ? "bg-destructive/5" : ""
                          }
                        >
                          <TableCell className="font-mono text-xs">
                            #{r.rowNumber}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={
                                r.status === "valid"
                                  ? "border-[var(--semaphore-green)]/50 text-[var(--semaphore-green)]"
                                  : r.status === "warning"
                                    ? "border-[var(--semaphore-yellow)]/50 text-[var(--semaphore-yellow)]"
                                    : "border-[var(--semaphore-red)]/50 text-[var(--semaphore-red)]"
                              }
                            >
                              {r.status === "valid"
                                ? "Válida"
                                : r.status === "warning"
                                  ? "Advertencia"
                                  : "Error"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs font-medium">
                            {r.normalized.last_name || "-"},{" "}
                            {r.normalized.first_name || "-"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {r.normalized.dni || "-"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {r.normalized.matched_labels.join(", ") || "—"}
                            {r.normalized.initial_debt > 0
                              ? ` · Deuda: $${r.normalized.initial_debt}`
                              : ""}
                          </TableCell>
                          <TableCell className="text-xs">
                            {r.errors.length > 0 ? (
                              <p className="text-destructive">
                                {r.errors.join(" ")}
                              </p>
                            ) : r.warnings.length > 0 ? (
                              <p className="text-muted-foreground">
                                {r.warnings.join(" ")}
                              </p>
                            ) : (
                              <span className="text-[var(--semaphore-green)]">
                                Lista para importar
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Paso 3: Opción de email y confirmación */}
                <div className="flex flex-col gap-4 rounded-lg border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <Switch
                      id="import-send-emails"
                      checked={sendWelcomeEmails}
                      onCheckedChange={setSendWelcomeEmails}
                      disabled={isImporting}
                    />
                    <div>
                      <label
                        htmlFor="import-send-emails"
                        className="cursor-pointer text-sm font-medium"
                      >
                        Enviar email de bienvenida con clave temporal
                        automáticamente a los socios con correo
                      </label>
                      <p className="text-xs text-muted-foreground">
                        Desactivado por defecto para proteger tu cuota de
                        correos en migraciones grandes. Al finalizar podrás
                        descargar el CSV con todas las claves.
                      </p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    disabled={isImporting || importableCount === 0}
                    onClick={handleExecuteImport}
                    className="shrink-0 bg-[var(--club-primary)] text-white hover:opacity-90"
                  >
                    {isImporting ? (
                      <>
                        <Loader2 className="mr-2 size-4 animate-spin" />
                        Importando {importableCount} socios...
                      </>
                    ) : (
                      `Importar ${importableCount} socio(s)`
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </section>
  );
}
