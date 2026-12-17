"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { requestAdminPasswordResetAction } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AdminResetForm() {
  const [email, setEmail] = React.useState("");
  const [sentMessage, setSentMessage] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await requestAdminPasswordResetAction({ email });
      if (!result.ok) {
        toast.error(result.message ?? "No pudimos procesar tu solicitud.");
        return;
      }
      setSentMessage(
        result.message ??
          "Te enviamos un enlace para restablecer tu contraseña."
      );
      toast.success("Solicitud enviada.");
    });
  }

  if (sentMessage) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-[var(--semaphore-green)]/15 text-[var(--semaphore-green)]">
          <CheckCircle2 className="size-5" />
        </div>
        <p className="text-sm text-muted-foreground">{sentMessage}</p>
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">Volver al inicio de sesión</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="reset-email">Email institucional</Label>
        <Input
          id="reset-email"
          type="email"
          required
          placeholder="admin@clubolimpo.org.ar"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isPending}
        />
      </div>

      <Button
        type="submit"
        className="w-full bg-[var(--club-primary)] text-white hover:opacity-90"
        disabled={isPending}
      >
        {isPending ? (
          <>
            <Loader2 className="mr-2 size-4 animate-spin" />
            Enviando enlace...
          </>
        ) : (
          "Enviar enlace de recuperación"
        )}
      </Button>

      <div className="text-center">
        <Link
          href="/login"
          className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Volver al login administrativo
        </Link>
      </div>
    </form>
  );
}
