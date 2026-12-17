"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Save,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { updateDocumentsAndSemaphoreAction } from "@/app/(admin)/admin/configuracion/actions";
import { generateDocumentKey } from "@/lib/settings-defaults";
import type {
  RequiredDocumentsConfig,
  SemaphoreRulesConfig,
} from "@/types/database";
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
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";

interface TabSemaphoreProps {
  initialMedicalAlertDays: number;
  initialDocsConfig: RequiredDocumentsConfig;
  initialSemaphoreRules: SemaphoreRulesConfig;
}

export function TabSemaphore({
  initialMedicalAlertDays,
  initialDocsConfig,
  initialSemaphoreRules,
}: TabSemaphoreProps) {
  const [medicalAlertDays, setMedicalAlertDays] = React.useState(
    String(initialMedicalAlertDays)
  );
  const [docsConfig, setDocsConfig] =
    React.useState<RequiredDocumentsConfig>(initialDocsConfig);
  const [rules, setRules] = React.useState<SemaphoreRulesConfig>(
    initialSemaphoreRules
  );
  const [isPending, startTransition] = React.useTransition();

  // Modal + Agregar documento
  const [addOpen, setAddOpen] = React.useState(false);
  const [newDocLabel, setNewDocLabel] = React.useState("");
  const [newDocRequired, setNewDocRequired] = React.useState(true);
  const [newDocHasExpiration, setNewDocHasExpiration] = React.useState(false);

  // Edición inline de nombre de documento
  const [editingKey, setEditingKey] = React.useState<string | null>(null);
  const [editingLabel, setEditingLabel] = React.useState("");

  const docKeys = React.useMemo(() => Object.keys(docsConfig), [docsConfig]);

  const generatedKeyPreview = React.useMemo(() => {
    if (!newDocLabel.trim()) return "ejemplo_documento";
    return generateDocumentKey(newDocLabel, docKeys);
  }, [newDocLabel, docKeys]);

  function toggleDocField(
    key: string,
    field: "enabled" | "has_expiration",
    value: boolean
  ) {
    setDocsConfig((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value,
      },
    }));

    if (field === "has_expiration" && !value) {
      setRules((prev) => ({
        ...prev,
        yellow: {
          ...prev.yellow,
          warn_docs_expiring_soon: prev.yellow.warn_docs_expiring_soon.filter(
            (k) => k !== key
          ),
        },
      }));
    }
  }

  function startInlineRename(key: string) {
    setEditingKey(key);
    setEditingLabel(docsConfig[key]?.label ?? "");
  }

  function cancelInlineRename() {
    setEditingKey(null);
    setEditingLabel("");
  }

  function commitInlineRename(key: string) {
    const trimmed = editingLabel.trim();
    if (!trimmed) {
      toast.error("El nombre del documento no puede quedar vacío.");
      return;
    }

    setDocsConfig((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        label: trimmed,
      },
    }));
    setEditingKey(null);
    setEditingLabel("");
  }

  function toggleStringInList(list: string[], item: string): string[] {
    return list.includes(item)
      ? list.filter((i) => i !== item)
      : [...list, item];
  }

  function handleAddDocument(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedLabel = newDocLabel.trim();
    if (!trimmedLabel) {
      toast.error("Ingresá un nombre para el documento.");
      return;
    }

    const newKey = generateDocumentKey(trimmedLabel, docKeys);
    const nextDocsConfig: RequiredDocumentsConfig = {
      ...docsConfig,
      [newKey]: {
        label: trimmedLabel,
        enabled: newDocRequired,
        has_expiration: newDocHasExpiration,
      },
    };

    startTransition(async () => {
      const result = await updateDocumentsAndSemaphoreAction({
        medical_alert_days: Number(medicalAlertDays),
        required_documents_config: nextDocsConfig,
        semaphore_rules: rules,
      });

      if (!result.ok) {
        toast.error(result.message ?? "No pudimos agregar el documento.");
        return;
      }

      setDocsConfig(nextDocsConfig);
      setNewDocLabel("");
      setNewDocRequired(true);
      setNewDocHasExpiration(false);
      setAddOpen(false);
      toast.success(
        `Documento "${trimmedLabel}" agregado. Ya podés asignarlo al Semáforo.`
      );
    });
  }

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateDocumentsAndSemaphoreAction({
        medical_alert_days: Number(medicalAlertDays),
        required_documents_config: docsConfig,
        semaphore_rules: rules,
      });

      if (!result.ok) {
        toast.error(result.message ?? "No pudimos guardar la configuración.");
        return;
      }

      toast.success(
        result.message ?? "Reglas documentales y del semáforo actualizadas."
      );
    });
  }

  return (
    <>
      <form onSubmit={handleSave} className="space-y-6">
        {/* Bloque 1: Checklist Documental */}
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Documentación del Legajo Digital</CardTitle>
              <CardDescription>
                Configurá los documentos solicitados a nivel club, editá sus
                nombres o agregá nuevos ítems para todos los socios.
              </CardDescription>
            </div>
            <Button
              type="button"
              onClick={() => setAddOpen(true)}
              disabled={isPending}
              className="bg-[var(--club-primary)] text-white hover:opacity-90"
            >
              <Plus className="mr-1.5 size-4" />
              Agregar documento
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 sm:max-w-xs">
              <Label htmlFor="medical-alert-days">
                Días de aviso previo para estado &ldquo;Por vencer&rdquo; (5 a
                90)
              </Label>
              <Input
                id="medical-alert-days"
                type="number"
                min={5}
                max={90}
                required
                value={medicalAlertDays}
                onChange={(e) => setMedicalAlertDays(e.target.value)}
                disabled={isPending}
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {docKeys.map((key) => {
                const doc = docsConfig[key];
                if (!doc) return null;
                const isEditingThis = editingKey === key;

                return (
                  <div
                    key={key}
                    className="flex flex-col justify-between gap-3 rounded-lg border p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {isEditingThis ? (
                          <div className="flex items-center gap-1.5">
                            <Input
                              value={editingLabel}
                              onChange={(e) => setEditingLabel(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitInlineRename(key);
                                } else if (e.key === "Escape") {
                                  e.preventDefault();
                                  cancelInlineRename();
                                }
                              }}
                              maxLength={80}
                              autoFocus
                              className="h-8 text-sm"
                              aria-label={`Editar nombre de ${doc.label}`}
                            />
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-8 shrink-0 text-[var(--semaphore-green)]"
                              onClick={() => commitInlineRename(key)}
                              aria-label="Confirmar nombre"
                            >
                              <Check className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-8 shrink-0"
                              onClick={cancelInlineRename}
                              aria-label="Cancelar edición"
                            >
                              <X className="size-4" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold">
                              {doc.label}
                            </p>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-6 shrink-0 text-muted-foreground hover:text-foreground"
                              onClick={() => startInlineRename(key)}
                              disabled={isPending}
                              aria-label={`Editar nombre de ${doc.label}`}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                          </div>
                        )}
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Código interno: <code>{key}</code>
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Badge
                          variant={doc.enabled ? "secondary" : "outline"}
                          className="text-[11px]"
                        >
                          {doc.enabled ? "Obligatorio" : "Inactivo"}
                        </Badge>
                        <Switch
                          checked={doc.enabled}
                          onCheckedChange={(v) =>
                            toggleDocField(key, "enabled", v)
                          }
                          disabled={isPending}
                          aria-label={`Activar u obligar ${doc.label}`}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t pt-2.5 text-xs">
                      <span className="text-muted-foreground">
                        Exige fecha de vencimiento
                      </span>
                      <Switch
                        checked={doc.has_expiration}
                        onCheckedChange={(v) =>
                          toggleDocField(key, "has_expiration", v)
                        }
                        disabled={isPending || !doc.enabled}
                        aria-label={`${doc.label} tiene vencimiento`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Bloque 2: Configurador Visual del Semáforo */}
        <Card>
          <CardHeader>
            <CardTitle>Reglas del Semáforo del Carnet Digital</CardTitle>
            <CardDescription>
              Prioridad de evaluación: <strong>Rojo</strong> &gt;{" "}
              <strong>Amarillo</strong> &gt; <strong>Verde</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Condiciones ROJO */}
              <div className="space-y-4 rounded-lg border border-[var(--semaphore-red)]/40 bg-[var(--semaphore-red)]/5 p-4">
                <div className="flex items-center gap-2">
                  <XCircle className="size-5 text-[var(--semaphore-red)]" />
                  <h3 className="font-semibold">
                    Estado ROJO (Inhabilitado / Crítico)
                  </h3>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="min-overdue" className="text-xs">
                    Cantidad de cuotas vencidas que disparan ROJO (mínimo 1)
                  </Label>
                  <Input
                    id="min-overdue"
                    type="number"
                    min={1}
                    max={24}
                    required
                    value={rules.red.min_overdue_obligations}
                    onChange={(e) =>
                      setRules((prev) => ({
                        ...prev,
                        red: {
                          ...prev.red,
                          min_overdue_obligations: Math.max(
                            1,
                            Number(e.target.value) || 1
                          ),
                        },
                      }))
                    }
                    disabled={isPending}
                    className="max-w-[140px] bg-background"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 rounded-md bg-background/80 p-2.5">
                  <Label htmlFor="red-suspended" className="text-xs font-normal">
                    Inhabilitar si el socio está en estado Suspendido
                  </Label>
                  <Switch
                    id="red-suspended"
                    checked={rules.red.suspended_triggers_red}
                    onCheckedChange={(checked) =>
                      setRules((prev) => ({
                        ...prev,
                        red: { ...prev.red, suspended_triggers_red: checked },
                      }))
                    }
                    disabled={isPending}
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium">
                    Documentos críticos (si están Vencidos o Faltantes):
                  </p>
                  <div className="space-y-1.5">
                    {docKeys.map((key) => {
                      const doc = docsConfig[key];
                      if (!doc) return null;
                      const checked =
                        rules.red.critical_docs_expired_or_missing.includes(key);
                      return (
                        <label
                          key={key}
                          className="flex cursor-pointer items-center gap-2 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setRules((prev) => ({
                                ...prev,
                                red: {
                                  ...prev.red,
                                  critical_docs_expired_or_missing:
                                    toggleStringInList(
                                      prev.red.critical_docs_expired_or_missing,
                                      key
                                    ),
                                },
                              }))
                            }
                            disabled={isPending}
                            className="size-4 rounded border-input accent-[var(--semaphore-red)]"
                          />
                          <span>{doc.label}</span>
                          {!doc.enabled ? (
                            <span className="text-[11px] text-muted-foreground">
                              (inactivo)
                            </span>
                          ) : null}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Condiciones AMARILLO */}
              <div className="space-y-4 rounded-lg border border-[var(--semaphore-yellow)]/40 bg-[var(--semaphore-yellow)]/5 p-4">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="size-5 text-[var(--semaphore-yellow)]" />
                  <h3 className="font-semibold">
                    Estado AMARILLO (Atención / Advertencia)
                  </h3>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium">
                    Documentos próximos a vencer (dentro de {medicalAlertDays}{" "}
                    días):
                  </p>
                  <div className="space-y-1.5">
                    {docKeys.filter((k) => docsConfig[k]?.has_expiration)
                      .length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Ningún documento tiene vencimiento habilitado.
                      </p>
                    ) : (
                      docKeys
                        .filter((k) => docsConfig[k]?.has_expiration)
                        .map((key) => {
                          const doc = docsConfig[key];
                          const checked =
                            rules.yellow.warn_docs_expiring_soon.includes(key);
                          return (
                            <label
                              key={key}
                              className="flex cursor-pointer items-center gap-2 text-xs"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setRules((prev) => ({
                                    ...prev,
                                    yellow: {
                                      ...prev.yellow,
                                      warn_docs_expiring_soon:
                                        toggleStringInList(
                                          prev.yellow.warn_docs_expiring_soon,
                                          key
                                        ),
                                    },
                                  }))
                                }
                                disabled={isPending}
                                className="size-4 rounded border-input accent-[var(--semaphore-yellow)]"
                              />
                              <span>{doc.label} por vencer</span>
                            </label>
                          );
                        })
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium">
                    Documentos faltantes que disparan advertencia:
                  </p>
                  <div className="space-y-1.5">
                    {docKeys.map((key) => {
                      const doc = docsConfig[key];
                      if (!doc) return null;
                      const checked =
                        rules.yellow.warn_docs_missing.includes(key);
                      return (
                        <label
                          key={key}
                          className="flex cursor-pointer items-center gap-2 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setRules((prev) => ({
                                ...prev,
                                yellow: {
                                  ...prev.yellow,
                                  warn_docs_missing: toggleStringInList(
                                    prev.yellow.warn_docs_missing,
                                    key
                                  ),
                                },
                              }))
                            }
                            disabled={isPending}
                            className="size-4 rounded border-input accent-[var(--semaphore-yellow)]"
                          />
                          <span>Falta {doc.label}</span>
                          {!doc.enabled ? (
                            <span className="text-[11px] text-muted-foreground">
                              (inactivo)
                            </span>
                          ) : null}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-md bg-background/80 p-2.5">
                  <Label
                    htmlFor="yellow-pending"
                    className="text-xs font-normal"
                  >
                    Mostrar Amarillo si tiene cuota emitida pendiente (no
                    vencida)
                  </Label>
                  <Switch
                    id="yellow-pending"
                    checked={rules.yellow.pending_obligation_triggers_yellow}
                    onCheckedChange={(checked) =>
                      setRules((prev) => ({
                        ...prev,
                        yellow: {
                          ...prev.yellow,
                          pending_obligation_triggers_yellow: checked,
                        },
                      }))
                    }
                    disabled={isPending}
                  />
                </div>
              </div>
            </div>

            <Separator />

            {/* Vista previa visual de los 3 banners del semáforo */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Vista previa de los banners fijos del Carnet Digital
              </p>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="flex items-center gap-2.5 rounded-lg bg-[var(--semaphore-green)] px-3.5 py-3 text-xs font-semibold text-white">
                  <CheckCircle2 className="size-5 shrink-0" />
                  <span>HABILITADO — Cuotas y documentación al día</span>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg bg-[var(--semaphore-yellow)] px-3.5 py-3 text-xs font-semibold text-white">
                  <AlertTriangle className="size-5 shrink-0" />
                  <span>
                    ATENCIÓN — Revisá tu documentación o cuotas por vencer
                  </span>
                </div>
                <div className="flex items-center gap-2.5 rounded-lg bg-[var(--semaphore-red)] px-3.5 py-3 text-xs font-semibold text-white">
                  <XCircle className="size-5 shrink-0" />
                  <span>
                    INHABILITADO — Cuotas vencidas o documentación crítica
                  </span>
                </div>
              </div>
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
                    Guardando configuración...
                  </>
                ) : (
                  <>
                    <Save className="mr-2 size-4" />
                    Guardar legajo y semáforo
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* Dialog: + Agregar documento */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Agregar documento al legajo</DialogTitle>
            <DialogDescription>
              El nuevo ítem estará disponible para todos los socios del club y
              en las reglas del Semáforo del Carnet Digital.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddDocument} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-doc-label">Nombre del documento</Label>
              <Input
                id="new-doc-label"
                required
                maxLength={80}
                placeholder="Ej: Seguro Deportivo, Certificado Escolar..."
                value={newDocLabel}
                onChange={(e) => setNewDocLabel(e.target.value)}
                disabled={isPending}
                autoFocus
              />
            </div>

            <div className="space-y-1.5 rounded-lg border bg-muted/40 p-3">
              <Label className="text-xs text-muted-foreground">
                Código interno autogenerado (solo lectura)
              </Label>
              <p className="font-mono text-xs font-semibold">
                {generatedKeyPreview}
              </p>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label htmlFor="new-doc-required" className="text-sm">
                  Obligatorio
                </Label>
                <p className="text-xs text-muted-foreground">
                  Se solicita en el legajo de todos los socios activos.
                </p>
              </div>
              <Switch
                id="new-doc-required"
                checked={newDocRequired}
                onCheckedChange={setNewDocRequired}
                disabled={isPending}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label htmlFor="new-doc-expiration" className="text-sm">
                  Exige fecha de vencimiento
                </Label>
                <p className="text-xs text-muted-foreground">
                  Permite alertas de &ldquo;Por vencer&rdquo; y &ldquo;Vencido&rdquo;.
                </p>
              </div>
              <Switch
                id="new-doc-expiration"
                checked={newDocHasExpiration}
                onCheckedChange={setNewDocHasExpiration}
                disabled={isPending}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddOpen(false)}
                disabled={isPending}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isPending || !newDocLabel.trim()}
                className="bg-[var(--club-primary)] text-white hover:opacity-90"
              >
                {isPending ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Agregando...
                  </>
                ) : (
                  "Agregar documento"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
