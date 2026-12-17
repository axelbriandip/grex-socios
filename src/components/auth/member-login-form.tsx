"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  loginMemberByDniAction,
  requestMemberPasswordResetAction,
} from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface MemberLoginFormProps {
  clubSlug: string;
  clubName: string;
}

export function MemberLoginForm({ clubSlug, clubName }: MemberLoginFormProps) {
  const router = useRouter();
  const [dni, setDni] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  // Estado del modal "Olvidé mi contraseña"
  const [resetOpen, setResetOpen] = React.useState(false);
  const [resetDni, setResetDni] = React.useState("");
  const [resetFeedback, setResetFeedback] = React.useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isResetPending, startResetTransition] = React.useTransition();

  function sanitizeDni(raw: string): string {
    return raw.replace(/\D/g, "");
  }

  function handleLoginSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);

    startTransition(async () => {
      const result = await loginMemberByDniAction({
        clubSlug,
        dni,
        password,
      });

      if (!result.ok) {
        const msg =
          result.message ??
          "El DNI o la contraseña no coinciden. Verificá los datos o tocá 'Olvidé mi contraseña' para recibir una nueva en tu correo.";
        setErrorMsg(msg);
        return;
      }

      toast.success(`Bienvenido al portal de ${clubName}`);
      router.push(result.data?.redirectTo ?? `/c/${clubSlug}/portal`);
      router.refresh();
    });
  }

  function handleResetSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResetFeedback(null);

    startResetTransition(async () => {
      const result = await requestMemberPasswordResetAction({
        clubSlug,
        dni: resetDni,
      });
      setResetFeedback({
        ok: result.ok,
        message:
          result.message ??
          (result.ok
            ? "Te enviamos una nueva clave temporal a tu correo."
            : "No pudimos restablecer tu clave."),
      });
      if (result.ok) {
        toast.success("Revisá tu correo electrónico.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleLoginSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="member-dni">DNI (sin puntos)</Label>
          <Input
            id="member-dni"
            name="dni"
            type="text"
            inputMode="numeric"
            autoComplete="username"
            required
            placeholder="Ej: 42589123"
            value={dni}
            onChange={(e) => setDni(sanitizeDni(e.target.value))}
            disabled={isPending}
            className="h-11 text-base"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="member-password">Contraseña</Label>
            <Dialog
              open={resetOpen}
              onOpenChange={(open) => {
                setResetOpen(open);
                if (open) {
                  setResetDni(dni);
                  setResetFeedback(null);
                }
              }}
            >
              <DialogTrigger asChild>
                <button
                  type="button"
                  className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                  <DialogTitle>Recuperar contraseña</DialogTitle>
                  <DialogDescription>
                    Ingresá tu DNI sin puntos. Si tenés un email registrado en{" "}
                    {clubName}, te enviaremos una nueva clave temporal.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleResetSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="reset-member-dni">DNI (sin puntos)</Label>
                    <Input
                      id="reset-member-dni"
                      type="text"
                      inputMode="numeric"
                      required
                      placeholder="Ej: 42589123"
                      value={resetDni}
                      onChange={(e) => setResetDni(sanitizeDni(e.target.value))}
                      disabled={isResetPending}
                    />
                  </div>

                  {resetFeedback ? (
                    <div
                      className={
                        resetFeedback.ok
                          ? "rounded-md border border-[var(--semaphore-green)]/40 bg-[var(--semaphore-green)]/10 px-3 py-2 text-xs text-foreground"
                          : "rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                      }
                    >
                      {resetFeedback.message}
                    </div>
                  ) : null}

                  <DialogFooter>
                    <Button
                      type="submit"
                      className="w-full bg-[var(--club-primary)] text-white hover:opacity-90"
                      disabled={isResetPending}
                    >
                      {isResetPending ? (
                        <>
                          <Loader2 className="mr-2 size-4 animate-spin" />
                          Enviando nueva clave...
                        </>
                      ) : (
                        "Enviar nueva clave al correo"
                      )}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <div className="relative">
            <Input
              id="member-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isPending}
              className="h-11 pr-10 text-base"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
              aria-label={
                showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
              }
            >
              {showPassword ? (
                <EyeOff className="size-4" />
              ) : (
                <Eye className="size-4" />
              )}
            </button>
          </div>
        </div>

        {errorMsg ? (
          <div
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs leading-relaxed text-destructive"
          >
            {errorMsg}
          </div>
        ) : null}

        <Button
          type="submit"
          className="h-11 w-full bg-[var(--club-primary)] text-base font-medium text-white hover:opacity-90"
          disabled={isPending}
        >
          {isPending ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" />
              Ingresando...
            </>
          ) : (
            "Ingresar a mi Portal"
          )}
        </Button>
      </form>
    </div>
  );
}
