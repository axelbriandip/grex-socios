"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, LogOut, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { logoutAction } from "@/lib/auth/actions";
import { changeMemberPasswordAction } from "@/lib/actions/portal";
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
import { Switch } from "@/components/ui/switch";

interface PortalProfileClientProps {
  clubSlug: string;
  fullName: string;
  dni: string;
  memberNumber: number;
  email: string | null;
  phoneWhatsapp: string | null;
  mustChangePassword: boolean;
}

export function PortalProfileClient({
  clubSlug,
  fullName,
  dni,
  memberNumber,
  email,
  phoneWhatsapp,
  mustChangePassword,
}: PortalProfileClientProps) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === "dark";

  function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const res = await changeMemberPasswordAction({
        currentPassword,
        newPassword,
        confirmPassword,
      });

      if (!res.ok) {
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* Datos de Contacto (Solo lectura) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Mis Datos Registrados</CardTitle>
          <CardDescription className="text-xs">
            Si cambiaste tu email o teléfono, avisá en secretaría.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 text-sm">
          <div className="flex justify-between gap-2 border-b pb-2">
            <span className="text-muted-foreground">Nombre</span>
            <span className="font-medium">{fullName}</span>
          </div>
          <div className="flex justify-between gap-2 border-b pb-2">
            <span className="text-muted-foreground">Socio N°</span>
            <span className="font-mono font-semibold">#{memberNumber}</span>
          </div>
          <div className="flex justify-between gap-2 border-b pb-2">
            <span className="text-muted-foreground">DNI</span>
            <span className="font-medium">{dni}</span>
          </div>
          <div className="flex justify-between gap-2 border-b pb-2">
            <span className="text-muted-foreground">Email</span>
            <span className="truncate font-medium">
              {email ?? "Sin cargar"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">Teléfono / WhatsApp</span>
            <span className="font-medium">
              {phoneWhatsapp ?? "Sin cargar"}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Preferencia Visual: Modo Claro / Modo Oscuro */}
      <Card>
        <CardContent className="flex items-center justify-between gap-3 py-4">
          <div className="flex items-center gap-2.5">
            {isDark ? (
              <Moon className="size-4 text-[var(--club-primary)]" />
            ) : (
              <Sun className="size-4 text-[var(--club-primary)]" />
            )}
            <div>
              <p className="text-sm font-semibold">Modo Oscuro</p>
              <p className="text-xs text-muted-foreground">
                Ideal para usar tu carnet de noche o en cancha.
              </p>
            </div>
          </div>
          <Switch
            checked={isDark}
            onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
            aria-label="Activar modo oscuro"
          />
        </CardContent>
      </Card>

      {/* Cambiar Contraseña */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-[var(--club-primary)]" />
            Cambiar Contraseña
          </CardTitle>
          <CardDescription className="text-xs">
            {mustChangePassword
              ? "Estás usando una clave temporal. Elegí una contraseña personal de al menos 8 caracteres."
              : "Actualizá tu contraseña cuando lo necesites."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="cp-current" className="text-xs">
                Contraseña actual
              </Label>
              <Input
                id="cp-current"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cp-new" className="text-xs">
                Nueva contraseña (mín. 8 caracteres)
              </Label>
              <Input
                id="cp-new"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cp-confirm" className="text-xs">
                Confirmar nueva contraseña
              </Label>
              <Input
                id="cp-confirm"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={isPending}
              />
            </div>

            <Button
              type="submit"
              disabled={isPending}
              className="h-10 w-full bg-[var(--club-primary)] text-white hover:opacity-90"
            >
              {isPending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Guardando...
                </>
              ) : (
                "Guardar Nueva Clave"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Cerrar Sesión */}
      <form action={logoutAction.bind(null, `/c/${clubSlug}/login`)}>
        <Button type="submit" variant="outline" className="h-11 w-full">
          <LogOut className="mr-2 size-4" />
          Cerrar Sesión
        </Button>
      </form>
    </div>
  );
}
