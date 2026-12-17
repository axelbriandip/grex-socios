"use client";

import * as React from "react";
import { Check, Copy, ImagePlus, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import {
  updateClubInstitutionAction,
  uploadClubLogoAction,
} from "@/app/(admin)/admin/configuracion/actions";
import type { ClubRow } from "@/lib/auth/session";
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
import { Label } from "@/components/ui/label";

interface TabInstitutionProps {
  club: ClubRow;
  appUrl: string;
}

export function TabInstitution({ club, appUrl }: TabInstitutionProps) {
  const [name, setName] = React.useState(club.name);
  const [primaryColor, setPrimaryColor] = React.useState(club.primary_color);
  const [contactEmail, setContactEmail] = React.useState(
    club.contact_email ?? ""
  );
  const [contactPhone, setContactPhone] = React.useState(
    club.contact_phone ?? ""
  );
  const [address, setAddress] = React.useState(club.address ?? "");
  const [logoUrl, setLogoUrl] = React.useState(club.logo_url ?? "");
  const [copied, setCopied] = React.useState(false);

  const [isSaving, startSaveTransition] = React.useTransition();
  const [isUploading, startUploadTransition] = React.useTransition();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const portalUrl = `${appUrl.replace(/\/$/, "")}/c/${club.slug}/login`;
  const isHexValid = /^#[0-9A-Fa-f]{6}$/.test(primaryColor);

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startSaveTransition(async () => {
      const result = await updateClubInstitutionAction({
        name,
        primary_color: primaryColor,
        contact_email: contactEmail,
        contact_phone: contactPhone,
        address,
      });

      if (!result.ok) {
        toast.error(result.message ?? "No pudimos guardar los cambios.");
        return;
      }

      toast.success(result.message ?? "Datos institucionales guardados.");
    });
  }

  function handleLogoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error("El archivo supera el límite de 2 MB.");
      event.target.value = "";
      return;
    }

    const formData = new FormData();
    formData.set("logo", file);

    startUploadTransition(async () => {
      const result = await uploadClubLogoAction(formData);
      if (!result.ok) {
        toast.error(result.message ?? "No pudimos subir el escudo.");
        return;
      }
      if (result.data?.logoUrl) {
        setLogoUrl(result.data.logoUrl);
      }
      toast.success(result.message ?? "Escudo actualizado.");
    });
  }

  async function handleCopyPortalUrl() {
    try {
      await navigator.clipboard.writeText(portalUrl);
      setCopied(true);
      toast.success("Enlace del Portal del Socio copiado.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No pudimos copiar automáticamente el enlace.");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Identidad e Información Institucional</CardTitle>
          <CardDescription>
            Estos datos se reflejan en el panel, en los recibos PDF y en el
            Carnet Digital de tus socios.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="club-name">Nombre del club</Label>
                <Input
                  id="club-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="club-color-hex">Color institucional</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Selector de color primario del club"
                    value={isHexValid ? primaryColor : "#0F766E"}
                    onChange={(e) =>
                      setPrimaryColor(e.target.value.toUpperCase())
                    }
                    disabled={isSaving}
                    className="h-9 w-12 cursor-pointer rounded-md border bg-transparent p-0.5"
                  />
                  <Input
                    id="club-color-hex"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    placeholder="#0F766E"
                    maxLength={7}
                    disabled={isSaving}
                    className="font-mono uppercase"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="club-phone">Teléfono de contacto</Label>
                <Input
                  id="club-phone"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Ej: 2964551234"
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="club-email">Email institucional</Label>
                <Input
                  id="club-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="secretaria@tuclub.org.ar"
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="club-address">Dirección de sede</Label>
                <Input
                  id="club-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Calle 123, Ciudad"
                  disabled={isSaving}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
              <Label htmlFor="portal-link" className="text-xs">
                Enlace público del Portal del Socio (solo lectura)
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="portal-link"
                  readOnly
                  value={portalUrl}
                  className="bg-background font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyPortalUrl}
                >
                  {copied ? (
                    <Check className="size-4 text-[var(--semaphore-green)]" />
                  ) : (
                    <Copy className="size-4" />
                  )}
                  <span className="ml-1.5 hidden sm:inline">Copiar</span>
                </Button>
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={isSaving || !isHexValid}
                className="bg-[var(--club-primary)] text-white hover:opacity-90"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Guardando...
                  </>
                ) : (
                  <>
                    <Save className="mr-2 size-4" />
                    Guardar cambios
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Escudo / Logo del Club</CardTitle>
            <CardDescription className="text-xs">
              Formatos PNG, JPG o WEBP. Tamaño máximo 2 MB.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-muted/30 p-6">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoUrl}
                  alt={`Escudo de ${name}`}
                  className="size-24 rounded-xl bg-white object-contain p-2 shadow-xs"
                />
              ) : (
                <div
                  className="flex size-24 items-center justify-center rounded-xl text-2xl font-bold text-white"
                  style={{
                    backgroundColor: isHexValid ? primaryColor : "#0F766E",
                  }}
                >
                  {name.slice(0, 2).toUpperCase()}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoChange}
                className="hidden"
              />

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Subiendo escudo...
                  </>
                ) : (
                  <>
                    <ImagePlus className="mr-2 size-4" />
                    Subir / Actualizar Escudo
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Vista previa en vivo</CardTitle>
            <CardDescription className="text-xs">
              Así se verá el encabezado del Carnet Digital y del Panel.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div
              className="flex items-center justify-between rounded-lg px-4 py-3 text-white shadow-xs"
              style={{
                backgroundColor: isHexValid ? primaryColor : "#0F766E",
              }}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {name || "Nombre del Club"}
                </p>
                <p className="text-[11px] text-white/80">Carnet Digital</p>
              </div>
              <Badge className="bg-white/20 text-white hover:bg-white/20">
                Socio #001
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Los colores del semáforo (Verde, Ámbar y Rojo) se mantienen fijos
              para garantizar claridad visual.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
