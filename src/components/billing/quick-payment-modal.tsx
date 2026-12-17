"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  Building,
  CheckCircle2,
  Copy,
  FileDown,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  Search,
  User,
} from "lucide-react";
import { toast } from "sonner";
import {
  searchClubMembersAction,
  type GlobalMemberSearchItem,
} from "@/app/(admin)/admin/actions";
import {
  getMemberUnpaidObligationsAction,
  registerManualPaymentAction,
  type MemberForPaymentSummary,
  type RegisterManualPaymentData,
} from "@/lib/actions/payments";
import {
  formatObligationPeriod,
  toggleObligationWithChronologicalCascade,
  validateChronologicalSelection,
  type ChronologicalObligation,
} from "@/lib/billing/chronological";
import { Badge } from "@/components/ui/badge";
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
import { Separator } from "@/components/ui/separator";

export interface PreselectedMemberInfo {
  id: string;
  first_name: string;
  last_name: string;
  dni: string;
  member_number?: number;
}

interface QuickPaymentModalProps {
  preselectedMember?: PreselectedMemberInfo;
  preselectedObligationId?: string;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSuccess?: () => void;
}

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function QuickPaymentModal({
  preselectedMember,
  preselectedObligationId,
  trigger,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  onSuccess,
}: QuickPaymentModalProps) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = controlledOnOpenChange ?? setInternalOpen;

  // Paso 1: Búsqueda y selección de socio
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchResults, setSearchResults] = React.useState<
    GlobalMemberSearchItem[]
  >([]);
  const [searching, setSearching] = React.useState(false);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  // Socio cargado + obligaciones impagas
  const [member, setMember] = React.useState<MemberForPaymentSummary | null>(
    null
  );
  const [obligations, setObligations] = React.useState<
    ChronologicalObligation[]
  >([]);
  const [loadingObligations, setLoadingObligations] = React.useState(false);

  // Paso 2 & 3: Selección + medio de pago
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = React.useState<"cash" | "transfer">(
    "cash"
  );
  const [paymentReference, setPaymentReference] = React.useState("");
  const [isSubmitting, startSubmitTransition] = React.useTransition();

  // Estado Post-confirmación
  const [receiptResult, setReceiptResult] =
    React.useState<RegisterManualPaymentData | null>(null);

  const loadMemberObligations = React.useCallback(
    async (memberId: string, autoSelectObligationId?: string) => {
      setLoadingObligations(true);
      setObligations([]);
      setSelectedIds([]);
      try {
        const res = await getMemberUnpaidObligationsAction(memberId);
        if (!res.ok || !res.data) {
          toast.error(
            res.message ?? "No pudimos cargar las cuotas pendientes del socio."
          );
          return;
        }
        setMember(res.data.member);
        setObligations(res.data.obligations);

        if (autoSelectObligationId) {
          const check = validateChronologicalSelection(
            res.data.obligations,
            []
          );
          if (check.selectableIds.includes(autoSelectObligationId)) {
            setSelectedIds([autoSelectObligationId]);
          }
        }
      } finally {
        setLoadingObligations(false);
      }
    },
    []
  );

  // Inicializar al abrir
  React.useEffect(() => {
    if (!open) {
      setSearchQuery("");
      setSearchResults([]);
      setReceiptResult(null);
      setPaymentMethod("cash");
      setPaymentReference("");
      if (!preselectedMember) {
        setMember(null);
        setObligations([]);
        setSelectedIds([]);
      }
      return;
    }

    if (preselectedMember) {
      void loadMemberObligations(preselectedMember.id, preselectedObligationId);
    } else {
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [open, preselectedMember, preselectedObligationId, loadMemberObligations]);

  // Debounce búsqueda de socio (Paso 1)
  React.useEffect(() => {
    if (!open || member) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const items = await searchClubMembersAction(trimmed);
        if (!cancelled) setSearchResults(items);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, member, searchQuery]);

  const chrono = React.useMemo(
    () => validateChronologicalSelection(obligations, selectedIds),
    [obligations, selectedIds]
  );

  const recurrentGroups = React.useMemo(() => {
    const map = new Map<string, { label: string; items: ChronologicalObligation[] }>();
    const recurrentList = obligations
      .filter((o) => o.kind === "recurrent")
      .sort((a, b) => a.due_date.localeCompare(b.due_date));

    for (const ob of recurrentList) {
      const key = ob.fee_concept_id ?? `name:${ob.concept_name.toLowerCase()}`;
      const group = map.get(key) ?? { label: ob.concept_name, items: [] };
      group.items.push(ob);
      map.set(key, group);
    }
    return Array.from(map.entries());
  }, [obligations]);

  const oneTimeItems = React.useMemo(
    () =>
      obligations
        .filter((o) => o.kind === "one_time")
        .sort((a, b) => a.due_date.localeCompare(b.due_date)),
    [obligations]
  );

  const selectedTotal = React.useMemo(() => {
    const set = new Set(selectedIds);
    return obligations
      .filter((o) => set.has(o.id))
      .reduce((acc, o) => acc + o.total_amount, 0);
  }, [obligations, selectedIds]);

  function handleToggleObligation(obId: string) {
    setSelectedIds((prev) =>
      toggleObligationWithChronologicalCascade(obligations, prev, obId)
    );
  }

  function handleConfirmPayment() {
    if (!member || selectedIds.length === 0) return;

    startSubmitTransition(async () => {
      const res = await registerManualPaymentAction({
        memberId: member.id,
        obligationIds: selectedIds,
        paymentMethod,
        paymentReference:
          paymentMethod === "transfer" ? paymentReference : undefined,
      });

      if (!res.ok || !res.data) {
        toast.error(res.message ?? "No pudimos registrar el cobro.");
        return;
      }

      toast.success(res.message ?? "Cobro registrado correctamente.");
      setReceiptResult(res.data);
      router.refresh();
      onSuccess?.();
    });
  }

  async function handleCopyWhatsappText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Mensaje del recibo copiado al portapapeles.");
    } catch {
      toast.error("No pudimos copiar el texto automáticamente.");
    }
  }

  function handleResetForAnother() {
    setReceiptResult(null);
    setPaymentMethod("cash");
    setPaymentReference("");
    if (preselectedMember) {
      void loadMemberObligations(preselectedMember.id);
    } else {
      setMember(null);
      setObligations([]);
      setSelectedIds([]);
      setSearchQuery("");
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }

  const defaultTrigger = (
    <Button
      type="button"
      size="sm"
      className="bg-[var(--club-primary)] text-white hover:opacity-90"
    >
      <Plus className="size-4" />
      <span className="hidden sm:inline">Registrar Cobro</span>
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined ? (
        <DialogTrigger asChild>{trigger ?? defaultTrigger}</DialogTrigger>
      ) : null}

      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {receiptResult
              ? "Cobro confirmado y Recibo generado"
              : "Registrar Cobro Rápido"}
          </DialogTitle>
          <DialogDescription>
            {receiptResult
              ? `Comprobante interno correlativo N° ${receiptResult.receiptNumberFormatted}.`
              : "Seleccioná las cuotas a cancelar al 100% (respetando orden cronológico en cuotas recurrentes)."}
          </DialogDescription>
        </DialogHeader>

        {/* VISTA POST-CONFIRMACIÓN */}
        {receiptResult ? (
          <div className="space-y-5 py-2">
            <div className="flex flex-col items-center rounded-xl border border-[var(--semaphore-green)]/40 bg-[var(--semaphore-green)]/10 p-6 text-center">
              <CheckCircle2 className="mb-2 size-11 text-[var(--semaphore-green)]" />
              <p className="text-sm font-medium text-muted-foreground">
                Recibo N° {receiptResult.receiptNumberFormatted}
              </p>
              <p className="mt-1 text-3xl font-bold tracking-tight">
                {formatArs(receiptResult.totalAmount)}
              </p>
              {member ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {member.last_name}, {member.first_name} · DNI {member.dni}
                </p>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Button
                asChild
                className="bg-[var(--club-primary)] text-white hover:opacity-90"
              >
                <a
                  href={receiptResult.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileDown className="mr-2 size-4" />
                  Descargar Recibo PDF
                </a>
              </Button>

              {receiptResult.whatsappUrl ? (
                <Button asChild variant="outline">
                  <a
                    href={receiptResult.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="mr-2 size-4 text-[var(--semaphore-green)]" />
                    Enviar Recibo por WhatsApp
                  </a>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    handleCopyWhatsappText(receiptResult.whatsappText)
                  }
                >
                  <Copy className="mr-2 size-4" />
                  Copiar detalle para WhatsApp
                </Button>
              )}
            </div>

            <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <Button
                type="button"
                variant="ghost"
                onClick={handleResetForAnother}
              >
                Registrar otro cobro
              </Button>
              <Button type="button" onClick={() => setOpen(false)}>
                Cerrar
              </Button>
            </DialogFooter>
          </div>
        ) : (
          /* FLUJO 3 PASOS */
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
            {/* PASO 1: SELECCIÓN DE SOCIO */}
            {!member ? (
              <div className="space-y-3">
                <Label htmlFor="quick-collect-search">
                  1. Buscar socio por Nombre, Apellido o DNI
                </Label>
                <div className="relative">
                  <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
                  <Input
                    ref={searchInputRef}
                    id="quick-collect-search"
                    placeholder="Escribí apellido o DNI (mín. 2 caracteres)..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                  {searching ? (
                    <Loader2 className="absolute top-2.5 right-3 size-4 animate-spin text-muted-foreground" />
                  ) : null}
                </div>

                {searchQuery.trim().length >= 2 ? (
                  <div className="max-h-56 overflow-y-auto rounded-lg border">
                    {searchResults.length === 0 && !searching ? (
                      <p className="p-4 text-center text-xs text-muted-foreground">
                        No encontramos socios que coincidan con &ldquo;
                        {searchQuery}&rdquo;.
                      </p>
                    ) : (
                      <ul className="divide-y">
                        {searchResults.map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => void loadMemberObligations(item.id)}
                              className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent"
                            >
                              <div>
                                <p className="font-medium">
                                  {item.last_name}, {item.first_name}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  DNI {item.dni} · Socio #{item.member_number}
                                </p>
                              </div>
                              <User className="size-4 text-muted-foreground" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </div>
            ) : (
              <>
                {/* Cabecera del socio elegido */}
                <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3.5 py-2.5">
                  <div>
                    <p className="text-sm font-semibold">
                      {member.last_name}, {member.first_name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      DNI {member.dni} · Socio #{member.member_number}
                    </p>
                  </div>
                  {!preselectedMember ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setMember(null);
                        setObligations([]);
                        setSelectedIds([]);
                        setSearchQuery("");
                      }}
                    >
                      Cambiar socio
                    </Button>
                  ) : null}
                </div>

                {/* PASO 2: SELECCIÓN DE DEUDAS (BLOQUE A Y BLOQUE B) */}
                {loadingObligations ? (
                  <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Cargando obligaciones impagas...
                  </div>
                ) : obligations.length === 0 ? (
                  <div className="rounded-lg border border-dashed py-8 text-center">
                    <CheckCircle2 className="mx-auto mb-2 size-7 text-[var(--semaphore-green)]" />
                    <p className="text-sm font-medium">
                      Este socio no tiene cuotas pendientes ni vencidas.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* BLOQUE A: CUOTAS RECURRENTES */}
                    {recurrentGroups.length > 0 ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Bloque A · Cuotas Recurrentes (Orden cronológico
                            obligatorio)
                          </h4>
                        </div>

                        <div className="space-y-3">
                          {recurrentGroups.map(([groupKey, group]) => (
                            <div
                              key={groupKey}
                              className="overflow-hidden rounded-lg border"
                            >
                              <div className="border-b bg-muted/40 px-3 py-1.5 text-xs font-semibold">
                                {group.label}
                              </div>
                              <div className="divide-y">
                                {group.items.map((ob) => {
                                  const isSelected = selectedIds.includes(
                                    ob.id
                                  );
                                  const lockReason =
                                    chrono.lockedReasons[ob.id];
                                  const isLocked =
                                    !isSelected && Boolean(lockReason);

                                  return (
                                    <label
                                      key={ob.id}
                                      title={lockReason}
                                      className={`flex items-center justify-between gap-3 px-3 py-2.5 text-sm ${
                                        isLocked
                                          ? "cursor-not-allowed bg-muted/30 opacity-65"
                                          : "cursor-pointer hover:bg-accent/50"
                                      }`}
                                    >
                                      <div className="flex items-start gap-2.5">
                                        {isLocked ? (
                                          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                                        ) : (
                                          <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() =>
                                              handleToggleObligation(ob.id)
                                            }
                                            disabled={isSubmitting}
                                            className="mt-0.5 size-4 rounded border-input accent-[var(--club-primary)]"
                                          />
                                        )}
                                        <div>
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-medium">
                                              {formatObligationPeriod(ob)}
                                            </span>
                                            <Badge
                                              variant="outline"
                                              className={
                                                ob.status === "overdue"
                                                  ? "border-[var(--semaphore-red)]/50 text-[10px] text-[var(--semaphore-red)]"
                                                  : "text-[10px]"
                                              }
                                            >
                                              {ob.status === "overdue"
                                                ? "Vencida"
                                                : "Pendiente"}
                                            </Badge>
                                          </div>
                                          <p className="text-xs text-muted-foreground">
                                            Vence: {ob.due_date}
                                            {ob.surcharge_amount > 0
                                              ? ` · Incluye recargo ${formatArs(ob.surcharge_amount)}`
                                              : ""}
                                          </p>
                                          {isLocked ? (
                                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                                              {lockReason}
                                            </p>
                                          ) : null}
                                        </div>
                                      </div>
                                      <span className="shrink-0 font-semibold">
                                        {formatArs(ob.total_amount)}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {/* BLOQUE B: PAGOS ÚNICOS */}
                    {oneTimeItems.length > 0 ? (
                      <div className="space-y-2.5">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Bloque B · Pagos Únicos Pendientes (Selección libre)
                        </h4>
                        <div className="divide-y overflow-hidden rounded-lg border">
                          {oneTimeItems.map((ob) => {
                            const isSelected = selectedIds.includes(ob.id);
                            return (
                              <label
                                key={ob.id}
                                className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-accent/50"
                              >
                                <div className="flex items-start gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() =>
                                      handleToggleObligation(ob.id)
                                    }
                                    disabled={isSubmitting}
                                    className="mt-0.5 size-4 rounded border-input accent-[var(--club-primary)]"
                                  />
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-medium">
                                        {ob.concept_name}
                                      </span>
                                      <Badge
                                        variant="outline"
                                        className={
                                          ob.status === "overdue"
                                            ? "border-[var(--semaphore-red)]/50 text-[10px] text-[var(--semaphore-red)]"
                                            : "text-[10px]"
                                        }
                                      >
                                        {ob.status === "overdue"
                                          ? "Vencida"
                                          : "Pendiente"}
                                      </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                      Vence: {ob.due_date}
                                      {ob.surcharge_amount > 0
                                        ? ` · Incluye recargo ${formatArs(ob.surcharge_amount)}`
                                        : ""}
                                    </p>
                                  </div>
                                </div>
                                <span className="shrink-0 font-semibold">
                                  {formatArs(ob.total_amount)}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    <Separator />

                    {/* PASO 3: MEDIO DE PAGO Y CONFIRMACIÓN */}
                    <div className="space-y-3">
                      <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Medio de pago
                      </Label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod("cash")}
                          disabled={isSubmitting}
                          className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                            paymentMethod === "cash"
                              ? "border-[var(--club-primary)] bg-[var(--club-primary)]/10 text-[var(--club-primary)]"
                              : "hover:bg-accent"
                          }`}
                        >
                          <Banknote className="size-4" />
                          Efectivo
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethod("transfer")}
                          disabled={isSubmitting}
                          className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                            paymentMethod === "transfer"
                              ? "border-[var(--club-primary)] bg-[var(--club-primary)]/10 text-[var(--club-primary)]"
                              : "hover:bg-accent"
                          }`}
                        >
                          <Building className="size-4" />
                          Transferencia Bancaria
                        </button>
                      </div>

                      {paymentMethod === "transfer" ? (
                        <div className="space-y-1.5">
                          <Label htmlFor="payment-ref" className="text-xs">
                            Referencia / N° Comprobante bancario (opcional)
                          </Label>
                          <Input
                            id="payment-ref"
                            placeholder="Ej: TRF-0049218"
                            value={paymentReference}
                            onChange={(e) =>
                              setPaymentReference(e.target.value)
                            }
                            disabled={isSubmitting}
                          />
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between rounded-xl border bg-muted/40 px-4 py-3">
                        <div>
                          <p className="text-xs text-muted-foreground">
                            Total a cobrar ({selectedIds.length}{" "}
                            {selectedIds.length === 1
                              ? "obligación"
                              : "obligaciones"}
                            )
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Cancelación al 100% — sin pagos parciales
                          </p>
                        </div>
                        <p className="text-2xl font-bold tracking-tight">
                          {formatArs(selectedTotal)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={isSubmitting}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleConfirmPayment}
                disabled={
                  isSubmitting ||
                  !member ||
                  selectedIds.length === 0 ||
                  !chrono.valid
                }
                className="bg-[var(--club-primary)] text-white hover:opacity-90"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Generando recibo...
                  </>
                ) : (
                  "Confirmar Cobro y Generar Recibo"
                )}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
