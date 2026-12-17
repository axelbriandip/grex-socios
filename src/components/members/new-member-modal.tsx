"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { createMemberAction } from "@/lib/actions/members";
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

export interface SimpleDiscipline {
  id: string;
  name: string;
}

export interface SimpleCategory {
  id: string;
  discipline_id: string;
  name: string;
}

export interface SimpleFeeConcept {
  id: string;
  name: string;
  base_amount: number;
  periodicity: string;
}

interface NewMemberModalProps {
  clubName: string;
  disciplines: SimpleDiscipline[];
  categories: SimpleCategory[];
  feeConcepts: SimpleFeeConcept[];
  triggerLabel?: string;
}

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function NewMemberModal({
  clubName,
  disciplines,
  categories,
  feeConcepts,
  triggerLabel = "Nuevo Socio",
}: NewMemberModalProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  // Campos del formulario
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [dni, setDni] = React.useState("");
  const [birthDate, setBirthDate] = React.useState("");
  const [birthCity, setBirthCity] = React.useState("");
  const [nationality, setNationality] = React.useState("Argentina");
  const [email, setEmail] = React.useState("");
  const [phoneWhatsapp, setPhoneWhatsapp] = React.useState("");
  const [guardianName, setGuardianName] = React.useState("");
  const [guardianPhone, setGuardianPhone] = React.useState("");
  const [guardianEmail, setGuardianEmail] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [selectedCategories, setSelectedCategories] = React.useState<string[]>(
    []
  );
  const [selectedFees, setSelectedFees] = React.useState<string[]>([]);

  // Modal post-alta con credenciales generadas
  const [createdInfo, setCreatedInfo] = React.useState<{
    memberId: string;
    memberNumber: number;
    fullName: string;
    dni: string;
    email: string | null;
    temporaryPassword: string;
    portalLoginUrl: string;
    emailSimulated: boolean;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);

  const disciplineMap = React.useMemo(
    () => new Map(disciplines.map((d) => [d.id, d.name])),
    [disciplines]
  );

  const recurrentConcepts = React.useMemo(
    () => feeConcepts.filter((fc) => fc.periodicity !== "one_time"),
    [feeConcepts]
  );

  function resetForm() {
    setFirstName("");
    setLastName("");
    setDni("");
    setBirthDate("");
    setBirthCity("");
    setNationality("Argentina");
    setEmail("");
    setPhoneWhatsapp("");
    setGuardianName("");
    setGuardianPhone("");
    setGuardianEmail("");
    setNotes("");
    setSelectedCategories([]);
    setSelectedFees([]);
  }

  function toggleItem(
    list: string[],
    id: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) {
    setter(list.includes(id) ? list.filter((i) => i !== id) : [...list, id]);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const res = await createMemberAction({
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
        category_ids: selectedCategories,
        fee_concept_ids: selectedFees,
      });

      if (!res.ok || !res.data) {
        toast.error(res.message ?? "No pudimos dar de alta al socio.");
        return;
      }

      toast.success(res.message ?? "Socio creado correctamente.");
      setCreatedInfo(res.data);
      resetForm();
      router.refresh();
    });
  }

  async function handleCopyWhatsappInvite() {
    if (!createdInfo) return;
    const text = `¡Hola ${createdInfo.fullName}! Ya podés acceder a tu Carnet Digital y estado de cuenta de ${clubName} desde tu celular:\n1. Entrá a: ${createdInfo.portalLoginUrl}\n2. DNI (sin puntos): ${createdInfo.dni}\n3. Contraseña temporal: ${createdInfo.temporaryPassword}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Datos copiados listos para pegar en WhatsApp.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No pudimos copiar automáticamente.");
    }
  }

  const hasNoEmailWarning = !email.trim() && !guardianEmail.trim();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setCreatedInfo(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          className="bg-[var(--club-primary)] text-white hover:opacity-90"
        >
          <UserPlus className="mr-1.5 size-4" />
          {triggerLabel}
        </Button>
      </DialogTrigger>

      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        {createdInfo ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-[var(--semaphore-green)]" />
                Socio creado correctamente (#{createdInfo.memberNumber})
              </DialogTitle>
              <DialogDescription>
                Guardá o enviá estas credenciales a{" "}
                <strong>{createdInfo.fullName}</strong>. La clave temporal se
                muestra por única vez.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 rounded-lg border bg-muted/40 p-4 text-sm">
              <p>
                <span className="text-muted-foreground">Portal del club:</span>{" "}
                <span className="font-mono text-xs">
                  {createdInfo.portalLoginUrl}
                </span>
              </p>
              <p>
                <span className="text-muted-foreground">DNI de ingreso:</span>{" "}
                <strong>{createdInfo.dni}</strong>
              </p>
              <p>
                <span className="text-muted-foreground">
                  Contraseña temporal:
                </span>{" "}
                <code className="rounded bg-background px-2 py-0.5 font-mono text-base font-bold">
                  {createdInfo.temporaryPassword}
                </code>
              </p>
              {createdInfo.email ? (
                <p className="text-xs text-muted-foreground">
                  {createdInfo.emailSimulated
                    ? `Modo desarrollo sin RESEND_API_KEY: correo simulado a ${createdInfo.email}. Entregá esta clave manualmente.`
                    : `Enviamos automáticamente las credenciales a ${createdInfo.email}.`}
                </p>
              ) : (
                <p className="text-xs text-[var(--semaphore-yellow)]">
                  Este socio no tiene email cargado: entregale esta clave
                  temporal manualmente o por WhatsApp.
                </p>
              )}
            </div>

            <DialogFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyWhatsappInvite}
              >
                {copied ? (
                  <Check className="mr-2 size-4 text-[var(--semaphore-green)]" />
                ) : (
                  <Copy className="mr-2 size-4" />
                )}
                Copiar datos para WhatsApp
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setCreatedInfo(null)}
                >
                  Cargar otro socio
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    const targetId = createdInfo.memberId;
                    setOpen(false);
                    setCreatedInfo(null);
                    router.push(`/admin/socios/${targetId}`);
                  }}
                >
                  Ir a la Ficha
                </Button>
              </div>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Alta de Nuevo Socio</DialogTitle>
              <DialogDescription>
                Completá los datos personales, contacto y asigná sus disciplinas
                y cuotas recurrentes.
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1"
            >
              {/* Datos Filiatorios */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="nm-first">Nombre *</Label>
                  <Input
                    id="nm-first"
                    required
                    placeholder="Ej: Juan Ignacio"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nm-last">Apellido *</Label>
                  <Input
                    id="nm-last"
                    required
                    placeholder="Ej: Pérez"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nm-dni">DNI (sin puntos) *</Label>
                  <Input
                    id="nm-dni"
                    required
                    inputMode="numeric"
                    placeholder="42589123"
                    value={dni}
                    onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))}
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nm-birth">Fecha de nacimiento</Label>
                  <Input
                    id="nm-birth"
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nm-email">Email (para portal y recibos)</Label>
                  <Input
                    id="nm-email"
                    type="email"
                    placeholder="socio@mail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nm-wpp">
                    WhatsApp (cód. área + número sin 0 ni 15)
                  </Label>
                  <Input
                    id="nm-wpp"
                    inputMode="numeric"
                    placeholder="2964551234"
                    value={phoneWhatsapp}
                    onChange={(e) =>
                      setPhoneWhatsapp(e.target.value.replace(/\D/g, ""))
                    }
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nm-city">Ciudad de nacimiento</Label>
                  <Input
                    id="nm-city"
                    placeholder="Ej: Río Grande"
                    value={birthCity}
                    onChange={(e) => setBirthCity(e.target.value)}
                    disabled={isPending}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nm-nat">Nacionalidad</Label>
                  <Input
                    id="nm-nat"
                    value={nationality}
                    onChange={(e) => setNationality(e.target.value)}
                    disabled={isPending}
                  />
                </div>
              </div>

              {hasNoEmailWarning ? (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--semaphore-yellow)]/40 bg-[var(--semaphore-yellow)]/10 p-3 text-xs">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--semaphore-yellow)]" />
                  <span>
                    Si dejás el email vacío (y sin email de tutor), el socio no
                    recibirá su clave temporal ni notificaciones por correo;
                    deberás entregársela manualmente.
                  </span>
                </div>
              ) : null}

              <Separator />

              {/* Datos Tutor / Menor (Opcional) */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Datos de Padre / Tutor (opcional, para menores)
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    placeholder="Nombre del tutor"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    disabled={isPending}
                  />
                  <Input
                    placeholder="Teléfono tutor"
                    value={guardianPhone}
                    onChange={(e) =>
                      setGuardianPhone(e.target.value.replace(/\D/g, ""))
                    }
                    disabled={isPending}
                  />
                  <Input
                    type="email"
                    placeholder="Email del tutor"
                    value={guardianEmail}
                    onChange={(e) => setGuardianEmail(e.target.value)}
                    disabled={isPending}
                  />
                </div>
              </div>

              <Separator />

              {/* Disciplinas/Categorías y Cuotas Recurrentes */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Disciplinas y Categorías
                  </p>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border p-2.5">
                    {categories.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Sin categorías configuradas aún.
                      </p>
                    ) : (
                      categories.map((cat) => (
                        <label
                          key={cat.id}
                          className="flex cursor-pointer items-center gap-2 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={selectedCategories.includes(cat.id)}
                            onChange={() =>
                              toggleItem(
                                selectedCategories,
                                cat.id,
                                setSelectedCategories
                              )
                            }
                            disabled={isPending}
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
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Cuotas Recurrentes Asignadas
                  </p>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border p-2.5">
                    {recurrentConcepts.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Sin conceptos recurrentes configurados.
                      </p>
                    ) : (
                      recurrentConcepts.map((fc) => (
                        <label
                          key={fc.id}
                          className="flex cursor-pointer items-center justify-between gap-2 text-xs"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={selectedFees.includes(fc.id)}
                              onChange={() =>
                                toggleItem(selectedFees, fc.id, setSelectedFees)
                              }
                              disabled={isPending}
                              className="size-4 rounded"
                            />
                            <span>{fc.name}</span>
                          </span>
                          <span className="font-medium text-muted-foreground">
                            {formatArs(fc.base_amount)}
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="nm-notes">Notas internas (opcional)</Label>
                <Input
                  id="nm-notes"
                  placeholder="Observaciones administrativas..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={isPending}
                />
              </div>

              <DialogFooter className="pt-2">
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
                      Guardando socio...
                    </>
                  ) : (
                    "Guardar Socio"
                  )}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
