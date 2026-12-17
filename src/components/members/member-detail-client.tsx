"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  Info,
  KeyRound,
  Loader2,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Save,
  Upload,
  UserCheck,
  UserX,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  deactivateMemberAction,
  reactivateMemberAction,
  resetMemberPasswordAction,
  updateMemberCategoriesAndFeesAction,
  updateMemberProfileAction,
  uploadMemberDocumentAction,
} from "@/lib/actions/members";
import type { MemberRow } from "@/lib/auth/session";
import type {
  MemberDocStatus,
  RequiredDocumentsConfig,
} from "@/types/database";
import { QuickPaymentModal } from "@/components/billing/quick-payment-modal";
import type {
  SimpleCategory,
  SimpleDiscipline,
  SimpleFeeConcept,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface MemberDocumentViewItem {
  id: string | null;
  doc_type: string;
  label: string;
  enabled: boolean;
  has_expiration: boolean;
  file_path: string | null;
  expires_at: string | null;
  status: MemberDocStatus;
  days_left: number | null;
}

interface MemberDetailClientProps {
  clubName: string;
  clubSlug: string;
  appUrl: string;
  member: MemberRow;
  canCollect: boolean;
  canEdit: boolean;
  docsConfig: RequiredDocumentsConfig;
  documents: MemberDocumentViewItem[];
  disciplines: SimpleDiscipline[];
  categories: SimpleCategory[];
  feeConcepts: SimpleFeeConcept[];
  assignedCategoryIds: string[];
  assignedFeeConceptIds: string[];
  accountTabContent: React.ReactNode;
}

const DOC_STATUS_META: Record<
  MemberDocStatus,
  { label: string; className: string }
> = {
  valid: {
    label: "Vigente / Cargado",
    className:
      "border-[var(--semaphore-green)]/50 text-[var(--semaphore-green)]",
  },
  expiring_soon: {
    label: "Por vencer",
    className:
      "border-[var(--semaphore-yellow)]/50 text-[var(--semaphore-yellow)]",
  },
  expired: {
    label: "Vencido",
    className: "border-[var(--semaphore-red)]/50 text-[var(--semaphore-red)]",
  },
  missing: {
    label: "Faltante",
    className: "text-muted-foreground",
  },
};

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function MemberDetailClient({
  clubName,
  clubSlug,
  appUrl,
  member,
  canCollect,
  canEdit,
  documents,
  disciplines,
  categories,
  feeConcepts,
  assignedCategoryIds,
  assignedFeeConceptIds,
  accountTabContent,
}: MemberDetailClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  // Estado Modal Blanqueo de Contraseña (HU-04)
  const [resetResult, setResetResult] = React.useState<{
    temporaryPassword: string;
    emailSentTo: string | null;
    portalLoginUrl: string;
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = React.useState(false);

  // Estado Modal Baja / Reincorporación (CB-03)
  const [deactivateOpen, setDeactivateOpen] = React.useState(false);
  const [deactivateReason, setDeactivateReason] = React.useState("");

  // Estado Modal Subir / Actualizar Documento (Tab 2)
  const [uploadDocTarget, setUploadDocTarget] =
    React.useState<MemberDocumentViewItem | null>(null);
  const [uploadExpiresAt, setUploadExpiresAt] = React.useState("");
  const [uploadFile, setUploadFile] = React.useState<File | null>(null);

  // Estado Tab 3: Categorías y Cuotas Recurrentes
  const [selCatIds, setSelCatIds] =
    React.useState<string[]>(assignedCategoryIds);
  const [selFeeIds, setSelFeeIds] = React.useState<string[]>(
    assignedFeeConceptIds
  );

  // Estado Tab 4: Datos Personales y Contacto
  const [firstName, setFirstName] = React.useState(member.first_name);
  const [lastName, setLastName] = React.useState(member.last_name);
  const [dni, setDni] = React.useState(member.dni);
  const [birthDate, setBirthDate] = React.useState(member.birth_date ?? "");
  const [birthCity, setBirthCity] = React.useState(member.birth_city ?? "");
  const [nationality, setNationality] = React.useState(member.nationality);
  const [email, setEmail] = React.useState(member.email ?? "");
  const [phoneWhatsapp, setPhoneWhatsapp] = React.useState(
    member.phone_whatsapp ?? ""
  );
  const [guardianName, setGuardianName] = React.useState(
    member.guardian_name ?? ""
  );
  const [guardianPhone, setGuardianPhone] = React.useState(
    member.guardian_phone ?? ""
  );
  const [guardianEmail, setGuardianEmail] = React.useState(
    member.guardian_email ?? ""
  );
  const [notes, setNotes] = React.useState(member.notes ?? "");

  const disciplineMap = React.useMemo(
    () => new Map(disciplines.map((d) => [d.id, d.name])),
    [disciplines]
  );

  const recurrentConcepts = React.useMemo(
    () => feeConcepts.filter((fc) => fc.periodicity !== "one_time"),
    [feeConcepts]
  );

  const semaphoreMeta = {
    green: {
      bg: "bg-[var(--semaphore-green)]",
      label: "HABILITADO",
      Icon: CheckCircle2,
    },
    yellow: {
      bg: "bg-[var(--semaphore-yellow)]",
      label: "ATENCIÓN",
      Icon: AlertTriangle,
    },
    red: {
      bg: "bg-[var(--semaphore-red)]",
      label: "INHABILITADO",
      Icon: XCircle,
    },
  }[member.semaphore_status];
  const SemaphoreIcon = semaphoreMeta.Icon;

  const semaphoreReasons = Array.isArray(member.semaphore_reasons)
    ? member.semaphore_reasons.map(String)
    : [];

  const initials =
    `${member.first_name[0] ?? ""}${member.last_name[0] ?? ""}`.toUpperCase() ||
    "SO";

  const cleanPhone = (member.phone_whatsapp ?? "").replace(/\D/g, "");
  const portalUrl = `${appUrl.replace(/\/$/, "")}/c/${clubSlug}/login`;
  const whatsappUrl = cleanPhone
    ? `https://wa.me/549${cleanPhone}?text=${encodeURIComponent(
        `Hola ${member.first_name}! Te escribimos desde ${clubName}. Podés consultar tu Carnet Digital y estado de cuenta en: ${portalUrl}`
      )}`
    : null;

  function handleResetPassword() {
    startTransition(async () => {
      const res = await resetMemberPasswordAction(member.id);
      if (!res.ok || !res.data) {
        toast.error(res.message ?? "No pudimos blanquear la contraseña.");
        return;
      }
      toast.success(res.message ?? "Contraseña blanqueada.");
      setResetResult(res.data);
    });
  }

  async function handleCopyResetCredentials() {
    if (!resetResult) return;
    const text = `Hola ${member.first_name}! Nueva contraseña temporal para ${clubName}:\nPortal: ${resetResult.portalLoginUrl}\nDNI: ${member.dni}\nClave temporal: ${resetResult.temporaryPassword}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPwd(true);
      toast.success("Clave copiada al portapapeles.");
      setTimeout(() => setCopiedPwd(false), 2000);
    } catch {
      toast.error("No pudimos copiar automáticamente.");
    }
  }

  function handleDeactivate() {
    startTransition(async () => {
      const res = await deactivateMemberAction({
        memberId: member.id,
        reason: deactivateReason,
      });
      if (!res.ok) {
        toast.error(res.message ?? "No pudimos dar de baja al socio.");
        return;
      }
      toast.success(res.message ?? "Socio dado de baja.");
      setDeactivateOpen(false);
      setDeactivateReason("");
      router.refresh();
    });
  }

  function handleReactivate() {
    startTransition(async () => {
      const res = await reactivateMemberAction(member.id);
      if (!res.ok) {
        toast.error(res.message ?? "No pudimos reincorporar al socio.");
        return;
      }
      toast.success(res.message ?? "Socio reincorporado.");
      router.refresh();
    });
  }

  function handleUploadDocument(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!uploadDocTarget) return;

    const formData = new FormData();
    formData.set("memberId", member.id);
    formData.set("docType", uploadDocTarget.doc_type);
    if (uploadDocTarget.has_expiration) {
      formData.set("expiresAt", uploadExpiresAt);
    }
    if (uploadFile) {
      formData.set("file", uploadFile);
    }

    startTransition(async () => {
      const res = await uploadMemberDocumentAction(formData);
      if (!res.ok) {
        toast.error(res.message ?? "No pudimos subir el documento.");
        return;
      }
      toast.success(res.message ?? "Documento actualizado.");
      setUploadDocTarget(null);
      setUploadFile(null);
      setUploadExpiresAt("");
      router.refresh();
    });
  }

  function handleSaveCategoriesAndFees() {
    startTransition(async () => {
      const res = await updateMemberCategoriesAndFeesAction({
        memberId: member.id,
        category_ids: selCatIds,
        fee_concept_ids: selFeeIds,
      });
      if (!res.ok) {
        toast.error(res.message ?? "No pudimos actualizar las asignaciones.");
        return;
      }
      toast.success(res.message ?? "Disciplinas y cuotas actualizadas.");
      router.refresh();
    });
  }

  function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const res = await updateMemberProfileAction({
        memberId: member.id,
        first_name: firstName,
        last_name: lastName,
        dni,
        birth_date: birthDate,
        birth_city: birthCity,
        nationality,
        email,
        phone_whatsapp: phoneWhatsapp,
        guardian_name: guardianName,
        guardian_phone: guardianPhone,
        guardian_email: guardianEmail,
        notes,
      });
      if (!res.ok) {
        toast.error(res.message ?? "No pudimos guardar los datos personales.");
        return;
      }
      toast.success(res.message ?? "Datos personales actualizados.");
      router.refresh();
    });
  }

  function toggleInList(
    list: string[],
    id: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  return (
    <section className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
          <Link href="/admin/socios">
            <ArrowLeft className="mr-1.5 size-4" />
            Volver al Padrón
          </Link>
        </Button>

        {/* Cabecera Fija de Ficha 360° (A-05) */}
        <Card>
          <CardContent className="flex flex-col gap-4 pt-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--club-primary)]/15 text-lg font-bold text-[var(--club-primary)]">
                {initials}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight">
                    {member.last_name}, {member.first_name}
                  </h1>
                  <Badge
                    variant={
                      member.status === "active" ? "secondary" : "outline"
                    }
                  >
                    {member.status === "active"
                      ? "Activo"
                      : "Inactivo / Baja"}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  Socio #{member.member_number} · DNI {member.dni}
                  {member.email ? ` · ${member.email}` : ""}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white ${semaphoreMeta.bg}`}
                  >
                    <SemaphoreIcon className="size-3.5" />
                    {semaphoreMeta.label}
                  </span>
                  {semaphoreReasons.length > 0 ? (
                    <span className="text-xs text-muted-foreground">
                      {semaphoreReasons.join(" · ")}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Cuotas y documentación al día
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canCollect ? (
                <QuickPaymentModal
                  preselectedMember={{
                    id: member.id,
                    first_name: member.first_name,
                    last_name: member.last_name,
                    dni: member.dni,
                    member_number: member.member_number,
                  }}
                  trigger={
                    <Button
                      type="button"
                      className="bg-[var(--club-primary)] text-white hover:opacity-90"
                    >
                      <Banknote className="mr-2 size-4" />
                      Registrar Cobro
                    </Button>
                  }
                />
              ) : null}

              {whatsappUrl ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="mr-1.5 size-4 text-[var(--semaphore-green)]" />
                    WhatsApp
                  </a>
                </Button>
              ) : null}

              {member.email ? (
                <Button asChild variant="outline" size="sm">
                  <a href={`mailto:${member.email}`}>
                    <Mail className="mr-1.5 size-4" />
                    Enviar Email
                  </a>
                </Button>
              ) : null}

              {canEdit ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" size="sm">
                      Más acciones
                      <MoreHorizontal className="ml-1.5 size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={handleResetPassword}
                      disabled={isPending}
                    >
                      <KeyRound className="mr-2 size-4" />
                      Blanquear contraseña
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {member.status === "active" ? (
                      <DropdownMenuItem
                        className="text-destructive"
                        onClick={() => setDeactivateOpen(true)}
                      >
                        <UserX className="mr-2 size-4" />
                        Dar de baja
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        onClick={handleReactivate}
                        disabled={isPending}
                      >
                        <UserCheck className="mr-2 size-4 text-[var(--semaphore-green)]" />
                        Reincorporar socio
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 4 Pestañas de Ficha 360° */}
      <Tabs defaultValue="cuenta" className="space-y-4">
        <div className="overflow-x-auto pb-1">
          <TabsList className="inline-flex w-max min-w-full justify-start">
            <TabsTrigger value="cuenta">
              1. Cuenta Corriente y Cuotas
            </TabsTrigger>
            <TabsTrigger value="legajo">2. Legajo Digital (Papeles)</TabsTrigger>
            <TabsTrigger value="disciplinas">
              3. Disciplinas y Cuotas Asignadas
            </TabsTrigger>
            <TabsTrigger value="datos">
              4. Datos Personales y Contacto
            </TabsTrigger>
          </TabsList>
        </div>

        {/* TAB 1: Cuenta Corriente (Sprint 3 intacto) */}
        <TabsContent value="cuenta" className="space-y-4">
          {accountTabContent}
        </TabsContent>

        {/* TAB 2: Legajo Digital (HU-05) */}
        <TabsContent value="legajo" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {documents.map((doc) => {
              const statusMeta = DOC_STATUS_META[doc.status];
              return (
                <Card key={doc.doc_type}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{doc.label}</CardTitle>
                        <CardDescription className="text-xs">
                          {doc.has_expiration
                            ? doc.expires_at
                              ? `Vencimiento: ${doc.expires_at}${
                                  doc.status === "expiring_soon" &&
                                  doc.days_left !== null
                                    ? ` (en ${doc.days_left} días)`
                                    : ""
                                }`
                              : "Sin fecha de vencimiento cargada"
                            : "Documento sin fecha de vencimiento"}
                        </CardDescription>
                      </div>
                      <Badge
                        variant="outline"
                        className={statusMeta.className}
                      >
                        {statusMeta.label}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-2">
                    {doc.id && doc.file_path ? (
                      <Button asChild variant="outline" size="sm">
                        <a
                          href={`/api/member-docs/${doc.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <FileDown className="mr-1.5 size-4" />
                          Ver / Descargar Archivo
                        </a>
                      </Button>
                    ) : null}

                    {canEdit ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={doc.file_path ? "ghost" : "default"}
                        className={
                          doc.file_path
                            ? ""
                            : "bg-[var(--club-primary)] text-white hover:opacity-90"
                        }
                        onClick={() => {
                          setUploadDocTarget(doc);
                          setUploadExpiresAt(doc.expires_at ?? "");
                          setUploadFile(null);
                        }}
                      >
                        <Upload className="mr-1.5 size-4" />
                        {doc.file_path
                          ? "Actualizar Archivo"
                          : "Subir Archivo"}
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        {/* TAB 3: Disciplinas y Cuotas Asignadas (CB-01 / CB-02) */}
        <TabsContent value="disciplinas" className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-lg border bg-muted/40 p-3.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-[var(--club-primary)]" />
            <p>
              <strong>Sin prorrateos:</strong> Los cambios de categoría o valor
              de cuota se aplicarán automáticamente a partir de la próxima
              emisión mensual, sin modificar cuotas ya generadas.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Disciplinas y Categorías
                </CardTitle>
                <CardDescription className="text-xs">
                  Un socio puede participar en múltiples disciplinas manteniendo
                  un único carnet digital.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {categories.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No hay categorías configuradas en el club.
                  </p>
                ) : (
                  categories.map((cat) => (
                    <label
                      key={cat.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-sm hover:bg-accent/40"
                    >
                      <input
                        type="checkbox"
                        checked={selCatIds.includes(cat.id)}
                        onChange={() =>
                          toggleInList(selCatIds, cat.id, setSelCatIds)
                        }
                        disabled={!canEdit || isPending}
                        className="size-4 rounded"
                      />
                      <span>
                        {disciplineMap.get(cat.discipline_id)
                          ? `${disciplineMap.get(cat.discipline_id)} · ${cat.name}`
                          : cat.name}
                      </span>
                    </label>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Cuotas Recurrentes Activas
                </CardTitle>
                <CardDescription className="text-xs">
                  Cada concepto genera líneas independientes con su propio orden
                  cronológico.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {recurrentConcepts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No hay conceptos de cuota recurrente configurados.
                  </p>
                ) : (
                  recurrentConcepts.map((fc) => (
                    <label
                      key={fc.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent/40"
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={selFeeIds.includes(fc.id)}
                          onChange={() =>
                            toggleInList(selFeeIds, fc.id, setSelFeeIds)
                          }
                          disabled={!canEdit || isPending}
                          className="size-4 rounded"
                        />
                        <span>{fc.name}</span>
                      </span>
                      <span className="text-xs font-semibold text-muted-foreground">
                        {formatArs(fc.base_amount)}
                      </span>
                    </label>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {canEdit ? (
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={handleSaveCategoriesAndFees}
                disabled={isPending}
                className="bg-[var(--club-primary)] text-white hover:opacity-90"
              >
                {isPending ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <Save className="mr-2 size-4" />
                )}
                Guardar Disciplinas y Cuotas
              </Button>
            </div>
          ) : null}
        </TabsContent>

        {/* TAB 4: Datos Personales y Contacto */}
        <TabsContent value="datos">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Datos Personales, Contacto y Tutor
              </CardTitle>
              <CardDescription className="text-xs">
                {canEdit
                  ? "Modificá los datos filiatorios o de contacto del socio."
                  : "Vista de solo lectura para tu rol."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-first">Nombre</Label>
                    <Input
                      id="ed-first"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      disabled={!canEdit || isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-last">Apellido</Label>
                    <Input
                      id="ed-last"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      disabled={!canEdit || isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-dni">DNI (sin puntos)</Label>
                    <Input
                      id="ed-dni"
                      required
                      value={dni}
                      onChange={(e) =>
                        setDni(e.target.value.replace(/\D/g, ""))
                      }
                      disabled={!canEdit || isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-birth">Fecha de nacimiento</Label>
                    <Input
                      id="ed-birth"
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      disabled={!canEdit || isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-email">Email de notificaciones</Label>
                    <Input
                      id="ed-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={!canEdit || isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-wpp">Teléfono WhatsApp</Label>
                    <Input
                      id="ed-wpp"
                      value={phoneWhatsapp}
                      onChange={(e) =>
                        setPhoneWhatsapp(e.target.value.replace(/\D/g, ""))
                      }
                      disabled={!canEdit || isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-city">Ciudad de nacimiento</Label>
                    <Input
                      id="ed-city"
                      value={birthCity}
                      onChange={(e) => setBirthCity(e.target.value)}
                      disabled={!canEdit || isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-nat">Nacionalidad</Label>
                    <Input
                      id="ed-nat"
                      value={nationality}
                      onChange={(e) => setNationality(e.target.value)}
                      disabled={!canEdit || isPending}
                    />
                  </div>
                </div>

                <Separator />

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-gname">Nombre Padre / Tutor</Label>
                    <Input
                      id="ed-gname"
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      disabled={!canEdit || isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-gphone">Teléfono Tutor</Label>
                    <Input
                      id="ed-gphone"
                      value={guardianPhone}
                      onChange={(e) =>
                        setGuardianPhone(e.target.value.replace(/\D/g, ""))
                      }
                      disabled={!canEdit || isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-gemail">Email Tutor</Label>
                    <Input
                      id="ed-gemail"
                      type="email"
                      value={guardianEmail}
                      onChange={(e) => setGuardianEmail(e.target.value)}
                      disabled={!canEdit || isPending}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ed-notes">Notas internas</Label>
                  <Input
                    id="ed-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    disabled={!canEdit || isPending}
                  />
                </div>

                {canEdit ? (
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      disabled={isPending}
                      className="bg-[var(--club-primary)] text-white hover:opacity-90"
                    >
                      {isPending ? (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 size-4" />
                      )}
                      Guardar Datos Personales
                    </Button>
                  </div>
                ) : null}
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog: Subir / Actualizar Documento */}
      <Dialog
        open={Boolean(uploadDocTarget)}
        onOpenChange={(open) => {
          if (!open && !isPending) setUploadDocTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {uploadDocTarget?.file_path ? "Actualizar" : "Subir"}{" "}
              {uploadDocTarget?.label}
            </DialogTitle>
            <DialogDescription>
              Formatos permitidos: PNG, JPG, WEBP o PDF (máximo 10 MB). El
              semáforo se recalculará automáticamente.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUploadDocument} className="space-y-4">
            {uploadDocTarget?.has_expiration ? (
              <div className="space-y-2">
                <Label htmlFor="doc-expires">Fecha de vencimiento *</Label>
                <Input
                  id="doc-expires"
                  type="date"
                  required
                  value={uploadExpiresAt}
                  onChange={(e) => setUploadExpiresAt(e.target.value)}
                  disabled={isPending}
                />
              </div>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="doc-file">
                Archivo {uploadDocTarget?.file_path ? "(opcional si solo renovás fecha)" : "*"}
              </Label>
              <Input
                id="doc-file"
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                required={!uploadDocTarget?.file_path && !uploadDocTarget?.has_expiration}
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                disabled={isPending}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setUploadDocTarget(null)}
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
                    Guardando...
                  </>
                ) : (
                  "Guardar documento"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Resultado de Blanqueo de Contraseña (HU-04) */}
      <Dialog
        open={Boolean(resetResult)}
        onOpenChange={(open) => {
          if (!open) setResetResult(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Contraseña temporal generada</DialogTitle>
            <DialogDescription>
              {resetResult?.emailSentTo
                ? `Se generó una nueva contraseña temporal para ${member.first_name} y se envió a ${resetResult.emailSentTo}.`
                : `Se generó una nueva contraseña temporal para ${member.first_name}. Como no tiene email cargado, entregásela manualmente.`}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border bg-muted/40 p-4 text-center">
            <p className="text-xs text-muted-foreground">Clave temporal:</p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-wider">
              {resetResult?.temporaryPassword}
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={handleCopyResetCredentials}
            >
              {copiedPwd ? (
                <Check className="mr-2 size-4 text-[var(--semaphore-green)]" />
              ) : (
                <Copy className="mr-2 size-4" />
              )}
              Copiar para WhatsApp
            </Button>
            <Button type="button" onClick={() => setResetResult(null)}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Confirmación de Baja (CB-03) */}
      <Dialog open={deactivateOpen} onOpenChange={setDeactivateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              ¿Dar de baja a {member.first_name} {member.last_name}?
            </DialogTitle>
            <DialogDescription>
              No se le generarán nuevas cuotas a partir del próximo mes. Su
              historial y deudas anteriores se conservarán.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="deact-reason">Motivo de baja (opcional)</Label>
            <Input
              id="deact-reason"
              placeholder="Ej: Baja voluntaria por cambio de residencia..."
              value={deactivateReason}
              onChange={(e) => setDeactivateReason(e.target.value)}
              disabled={isPending}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeactivateOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeactivate}
              disabled={isPending}
            >
              {isPending ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : null}
              Confirmar baja
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
