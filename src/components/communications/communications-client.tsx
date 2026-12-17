"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Loader2,
  Mail,
  MessageCircle,
  Send,
  Smartphone,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  sendBulkCommunicationAction,
  type CommunicationSegment,
  type CommunicationTemplateType,
} from "@/lib/actions/communications";
import type { ClubUserRole, MemberDocStatus, MemberFinancialStatus } from "@/types/database";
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

export interface CommMemberSnapshot {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone_whatsapp: string | null;
  financial_status: MemberFinancialStatus;
  medical_status: MemberDocStatus;
  category_ids: string[];
  discipline_ids: string[];
  unpaid_summary: string;
  total_debt: number;
}

export interface CommLogRow {
  id: string;
  template_type: string;
  subject: string;
  recipients_count: number;
  omitted_no_email_count: number;
  created_label: string;
}

interface CommunicationsClientProps {
  clubName: string;
  clubSlug: string;
  appUrl: string;
  userRole: ClubUserRole;
  members: CommMemberSnapshot[];
  disciplines: Array<{ id: string; name: string }>;
  categories: Array<{ id: string; discipline_id: string; name: string }>;
  logs: CommLogRow[];
  initialSegment?: string;
}

const TEMPLATE_PRESETS: Record<
  CommunicationTemplateType,
  { label: string; subject: string; body: string }
> = {
  due_reminder: {
    label: "Recordatorio de Vencimiento",
    subject: "Recordatorio de vencimiento de cuota — {Club}",
    body: "Hola {Nombre_Socio},\n\nTe recordamos que tenés cuotas próximas a vencer:\n{Detalle_Deuda}\n\nTotal: {Total_Adeudado}\n\nPodés consultar tu detalle y abonar desde tu celular ingresando a:\n{Link_Portal}",
  },
  overdue_notice: {
    label: "Aviso de Mora",
    subject: "Regularizá tu situación en {Club}",
    body: "Hola {Nombre_Socio},\n\nDetectamos cuotas vencidas en tu cuenta corriente:\n{Detalle_Deuda}\n\nTotal adeudado: {Total_Adeudado}\n\nIngresá a tu Portal del Socio para ponerte al día y mantener tu Carnet Digital habilitado:\n{Link_Portal}",
  },
  medical_renewal: {
    label: "Renovación de Apto Médico",
    subject: "Renovación de Apto Médico — {Club}",
    body: "Hola {Nombre_Socio},\n\nTe avisamos que tu Apto Médico se encuentra vencido, por vencer o pendiente de entrega en secretaría.\n\nPor favor acercá el certificado actualizado para mantener habilitado tu Carnet Digital:\n{Link_Portal}",
  },
  institutional: {
    label: "Comunicado Institucional Libre",
    subject: "Novedades de {Club}",
    body: "Hola {Nombre_Socio},\n\nQueremos compartirte un comunicado importante de la Comisión Directiva.\n\nRecordá que siempre podés consultar tu Carnet Digital en:\n{Link_Portal}",
  },
};

const VARIABLES = [
  "{Nombre_Socio}",
  "{Detalle_Deuda}",
  "{Total_Adeudado}",
  "{Link_Portal}",
] as const;

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function CommunicationsClient({
  clubName,
  clubSlug,
  appUrl,
  userRole,
  members,
  disciplines,
  categories,
  logs,
  initialSegment,
}: CommunicationsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const allowedSegments: CommunicationSegment[] =
    userRole === "treasurer"
      ? ["morosos"]
      : userRole === "secretary"
        ? ["all_active", "docs", "by_category"]
        : ["all_active", "morosos", "docs", "by_category"];

  const allowedTemplates: CommunicationTemplateType[] =
    userRole === "treasurer"
      ? ["overdue_notice", "due_reminder"]
      : userRole === "secretary"
        ? ["medical_renewal", "institutional"]
        : ["due_reminder", "overdue_notice", "medical_renewal", "institutional"];

  const defaultSegment: CommunicationSegment =
    initialSegment &&
    allowedSegments.includes(initialSegment as CommunicationSegment)
      ? (initialSegment as CommunicationSegment)
      : allowedSegments[0];

  const defaultTemplate: CommunicationTemplateType =
    defaultSegment === "morosos" && allowedTemplates.includes("overdue_notice")
      ? "overdue_notice"
      : defaultSegment === "docs" &&
          allowedTemplates.includes("medical_renewal")
        ? "medical_renewal"
        : allowedTemplates[0];

  const [segment, setSegment] =
    React.useState<CommunicationSegment>(defaultSegment);
  const [disciplineId, setDisciplineId] = React.useState<string>("all");
  const [categoryId, setCategoryId] = React.useState<string>("all");
  const [templateType, setTemplateType] =
    React.useState<CommunicationTemplateType>(defaultTemplate);
  const [subject, setSubject] = React.useState(
    TEMPLATE_PRESETS[defaultTemplate].subject.replace("{Club}", clubName)
  );
  const [body, setBody] = React.useState(
    TEMPLATE_PRESETS[defaultTemplate].body
  );

  const [omittedDialogOpen, setOmittedDialogOpen] = React.useState(false);
  const [sendSummary, setSendSummary] = React.useState<{
    sentCount: number;
    omittedNoEmailCount: number;
    failedCount: number;
    simulated: boolean;
  } | null>(null);

  const portalUrl = `${appUrl.replace(/\/$/, "")}/c/${clubSlug}/login`;

  const cascadedCategories = React.useMemo(() => {
    if (disciplineId === "all") return categories;
    return categories.filter((c) => c.discipline_id === disciplineId);
  }, [categories, disciplineId]);

  // Calcular socios del segmento en tiempo real
  const segmentMembers = React.useMemo(() => {
    return members.filter((m) => {
      if (segment === "all_active") return true;
      if (segment === "morosos") {
        return (
          m.financial_status === "moroso" || m.financial_status === "suspended"
        );
      }
      if (segment === "docs") {
        return (
          m.medical_status === "expired" ||
          m.medical_status === "expiring_soon" ||
          m.medical_status === "missing"
        );
      }
      if (segment === "by_category") {
        if (categoryId !== "all") {
          return m.category_ids.includes(categoryId);
        }
        if (disciplineId !== "all") {
          return m.discipline_ids.includes(disciplineId);
        }
        return true;
      }
      return false;
    });
  }, [members, segment, disciplineId, categoryId]);

  const membersWithEmail = React.useMemo(
    () =>
      segmentMembers.filter(
        (m) => Boolean(m.email && m.email.includes("@"))
      ),
    [segmentMembers]
  );

  const omittedNoEmail = React.useMemo(
    () =>
      segmentMembers.filter(
        (m) => !(m.email && m.email.includes("@"))
      ),
    [segmentMembers]
  );

  function interpolateForMember(
    text: string,
    m: CommMemberSnapshot | undefined
  ): string {
    const nombre = m ? `${m.first_name} ${m.last_name}` : "Juan Pérez";
    const detalle =
      m?.unpaid_summary || "• Cuota Social (Mes actual): $10.000";
    const total = m ? formatArs(m.total_debt) : "$10.000";
    return text
      .replace(/\{Nombre_Socio\}/g, nombre)
      .replace(/\{Detalle_Deuda\}/g, detalle)
      .replace(/\{Total_Adeudado\}/g, total)
      .replace(/\{Link_Portal\}/g, portalUrl);
  }

  const sampleMember = membersWithEmail[0] ?? segmentMembers[0];
  const previewSubject = interpolateForMember(subject, sampleMember);
  const previewBody = interpolateForMember(body, sampleMember);

  function handleTemplateChange(nextType: CommunicationTemplateType) {
    setTemplateType(nextType);
    setSubject(
      TEMPLATE_PRESETS[nextType].subject.replace("{Club}", clubName)
    );
    setBody(TEMPLATE_PRESETS[nextType].body);
  }

  function insertVariableAtCursor(variable: string) {
    const el = textareaRef.current;
    if (!el) {
      setBody((prev) => `${prev}${variable}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${variable}${body.slice(end)}`;
    setBody(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + variable.length, start + variable.length);
    }, 20);
  }

  function handleSendBulk(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSendSummary(null);

    startTransition(async () => {
      const res = await sendBulkCommunicationAction({
        segment,
        disciplineId:
          segment === "by_category" && disciplineId !== "all"
            ? disciplineId
            : undefined,
        categoryId:
          segment === "by_category" && categoryId !== "all"
            ? categoryId
            : undefined,
        templateType,
        subject,
        body,
      });

      if (!res.ok || !res.data) {
        toast.error(res.message ?? "No pudimos enviar los correos.");
        return;
      }

      toast.success(res.message ?? "Correos enviados.");
      setSendSummary(res.data);
      router.refresh();
    });
  }

  function buildWhatsappUrlForOmitted(m: CommMemberSnapshot): string | null {
    const cleanPhone = (m.phone_whatsapp ?? "").replace(/\D/g, "");
    if (!cleanPhone) return null;
    const msg = interpolateForMember(body, m);
    return `https://wa.me/549${cleanPhone}?text=${encodeURIComponent(msg)}`;
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Comunicaciones</h1>
          <p className="text-sm text-muted-foreground">
            {clubName} · Envíos masivos personalizados por Email y apoyo
            Click-to-Chat de WhatsApp.
          </p>
        </div>
        <Badge variant="outline">Motor Email · Resend</Badge>
      </div>

      {sendSummary ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--semaphore-green)]/40 bg-[var(--semaphore-green)]/10 px-4 py-3 text-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-[var(--semaphore-green)]" />
            <span>
              <strong>Resultado del envío:</strong> {sendSummary.sentCount}{" "}
              enviado(s) OK · {sendSummary.omittedNoEmailCount} omitido(s) sin
              email · {sendSummary.failedCount} fallido(s)
              {sendSummary.simulated ? " (modo simulación dev)" : ""}.
            </span>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSendBulk} className="grid gap-6 lg:grid-cols-3">
        {/* Columna Izquierda (2/3): Paso 1 Segmentación + Paso 2 Plantilla */}
        <div className="space-y-6 lg:col-span-2">
          {/* Paso 1 — Segmentación */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                1. Destinatarios (Segmentación Rápida)
              </CardTitle>
              <CardDescription className="text-xs">
                Elegí el grupo de socios activos que recibirá el correo
                individual personalizado.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2">
                {allowedSegments.includes("all_active") ? (
                  <button
                    type="button"
                    onClick={() => setSegment("all_active")}
                    className={`rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      segment === "all_active"
                        ? "border-[var(--club-primary)] bg-[var(--club-primary)]/10 text-[var(--club-primary)]"
                        : "hover:bg-accent"
                    }`}
                  >
                    Todos los socios activos
                  </button>
                ) : null}

                {allowedSegments.includes("morosos") ? (
                  <button
                    type="button"
                    onClick={() => setSegment("morosos")}
                    className={`rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      segment === "morosos"
                        ? "border-[var(--club-primary)] bg-[var(--club-primary)]/10 text-[var(--club-primary)]"
                        : "hover:bg-accent"
                    }`}
                  >
                    Socios con cuotas vencidas (Morosos / Suspendidos)
                  </button>
                ) : null}

                {allowedSegments.includes("docs") ? (
                  <button
                    type="button"
                    onClick={() => setSegment("docs")}
                    className={`rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      segment === "docs"
                        ? "border-[var(--club-primary)] bg-[var(--club-primary)]/10 text-[var(--club-primary)]"
                        : "hover:bg-accent"
                    }`}
                  >
                    Aptos médicos vencidos o por vencer
                  </button>
                ) : null}

                {allowedSegments.includes("by_category") ? (
                  <button
                    type="button"
                    onClick={() => setSegment("by_category")}
                    className={`rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      segment === "by_category"
                        ? "border-[var(--club-primary)] bg-[var(--club-primary)]/10 text-[var(--club-primary)]"
                        : "hover:bg-accent"
                    }`}
                  >
                    Por Disciplina / Categoría
                  </button>
                ) : null}
              </div>

              {segment === "by_category" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    value={disciplineId}
                    onValueChange={(v) => {
                      setDisciplineId(v);
                      setCategoryId("all");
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

                  <Select value={categoryId} onValueChange={setCategoryId}>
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
                </div>
              ) : null}

              {/* Contador dinámico en vivo */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <Users className="size-4 text-[var(--club-primary)]" />
                  <span>
                    Se enviará a{" "}
                    <strong>{membersWithEmail.length} socios</strong> con email
                    válido
                    {omittedNoEmail.length > 0 ? (
                      <>
                        {" "}
                        ({omittedNoEmail.length} socio
                        {omittedNoEmail.length === 1 ? "" : "s"} sin email
                        cargado serán omitidos)
                      </>
                    ) : null}
                    .
                  </span>
                </div>
                {omittedNoEmail.length > 0 ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-xs text-[var(--club-primary)]"
                    onClick={() => setOmittedDialogOpen(true)}
                  >
                    Ver listado ({omittedNoEmail.length})
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Paso 2 — Plantilla y Contenido */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                2. Plantilla y Contenido del Mensaje
              </CardTitle>
              <CardDescription className="text-xs">
                Personalizá el asunto y el texto. Hacé clic en las variables
                para insertarlas en el cursor.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Plantilla base</Label>
                <Select
                  value={templateType}
                  onValueChange={(v) =>
                    handleTemplateChange(v as CommunicationTemplateType)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {allowedTemplates.map((t) => (
                      <SelectItem key={t} value={t}>
                        {TEMPLATE_PRESETS[t].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="comm-subject">Asunto del correo</Label>
                <Input
                  id="comm-subject"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  disabled={isPending}
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="comm-body">Mensaje</Label>
                  <div className="flex flex-wrap gap-1">
                    {VARIABLES.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => insertVariableAtCursor(v)}
                        className="rounded border bg-muted px-2 py-0.5 font-mono text-[11px] hover:bg-accent"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  ref={textareaRef}
                  id="comm-body"
                  rows={8}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  disabled={isPending}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={isPending || membersWithEmail.length === 0}
                  className="bg-[var(--club-primary)] text-white hover:opacity-90"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="mr-2 size-4 animate-spin" />
                      Enviando correos...
                    </>
                  ) : (
                    <>
                      <Send className="mr-2 size-4" />
                      Enviar Correos Ahora ({membersWithEmail.length})
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Columna Derecha (1/3): Vista Previa Móvil + Historial */}
        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Smartphone className="size-4 text-[var(--club-primary)]" />
                Vista previa en celular
              </CardTitle>
              <CardDescription className="text-xs">
                {sampleMember
                  ? `Ejemplo con datos reales de ${sampleMember.first_name} ${sampleMember.last_name}`
                  : "Ejemplo ilustrativo"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-2xl border bg-background shadow-sm">
                <div className="bg-[var(--club-primary)] px-4 py-3 text-xs font-bold text-white">
                  {clubName}
                </div>
                <div className="space-y-3 p-4 text-xs">
                  <p className="border-b pb-2 font-semibold text-foreground">
                    Asunto: {previewSubject}
                  </p>
                  <p className="whitespace-pre-line leading-relaxed text-muted-foreground">
                    {previewBody}
                  </p>
                  <div className="pt-2">
                    <span className="inline-block rounded-md bg-[var(--club-primary)] px-3 py-1.5 text-[11px] font-semibold text-white">
                      Ir a mi Portal del Socio
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="size-4 text-muted-foreground" />
                Últimos envíos
              </CardTitle>
            </CardHeader>
            <CardContent>
              {logs.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Aún no realizaste envíos masivos en este club.
                </p>
              ) : (
                <ul className="divide-y text-xs">
                  {logs.map((l) => (
                    <li key={l.id} className="space-y-0.5 py-2">
                      <p className="truncate font-medium">{l.subject}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {l.recipients_count} enviados ·{" "}
                        {l.omitted_no_email_count} omitidos · {l.created_label}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </form>

      {/* Modal: Listado de Socios sin Email + Botón WhatsApp Click-to-Chat */}
      <Dialog open={omittedDialogOpen} onOpenChange={setOmittedDialogOpen}>
        <DialogContent className="flex max-h-[80vh] flex-col overflow-hidden sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Socios sin email cargado ({omittedNoEmail.length})
            </DialogTitle>
            <DialogDescription>
              Estos socios serán omitidos del envío por correo. Podés
              contactarlos individualmente por WhatsApp con el mensaje ya
              redactado.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <ul className="divide-y">
              {omittedNoEmail.map((m) => {
                const wppUrl = buildWhatsappUrlForOmitted(m);
                return (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-medium">
                        {m.last_name}, {m.first_name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {m.phone_whatsapp
                          ? `WhatsApp: ${m.phone_whatsapp}`
                          : "Sin teléfono WhatsApp cargado"}
                      </p>
                    </div>
                    {wppUrl ? (
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={wppUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="mr-1.5 size-4 text-[var(--semaphore-green)]" />
                          WhatsApp
                        </a>
                      </Button>
                    ) : (
                      <Badge variant="outline" className="text-[10px]">
                        Sin teléfono
                      </Badge>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
