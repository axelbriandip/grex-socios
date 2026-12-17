import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, KeyRound, LogOut } from "lucide-react";
import { logoutAction } from "@/lib/auth/actions";
import { getCurrentSessionContext } from "@/lib/auth/session";
import { PortalBottomNav } from "@/components/portal/portal-bottom-nav";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface MemberPortalLayoutProps {
  children: ReactNode;
  params: Promise<{ clubSlug: string }>;
}

export default async function MemberPortalLayout({
  children,
  params,
}: MemberPortalLayoutProps) {
  const { clubSlug } = await params;
  const ctx = await getCurrentSessionContext();

  if (ctx.kind !== "member" || ctx.club.slug !== clubSlug) {
    redirect(`/c/${clubSlug}/login`);
  }

  const { club, member } = ctx;
  const clubStyle = {
    "--club-primary": club.primary_color,
  } as CSSProperties;

  // Pantalla limpia si el club está suspendido por falta de pago SaaS (CB-09)
  if (club.saas_status === "suspended_saas") {
    return (
      <div
        style={clubStyle}
        className="flex min-h-screen items-center justify-center bg-muted/30 p-4"
      >
        <Card className="w-full max-w-sm text-center">
          <CardHeader className="space-y-2">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[var(--semaphore-yellow)]/15 text-[var(--semaphore-yellow)]">
              <AlertTriangle className="size-6" />
            </div>
            <CardTitle className="text-base">
              Portal temporalmente suspendido
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs leading-relaxed text-muted-foreground">
            <p>
              El portal de <strong>{club.name}</strong> se encuentra pausado
              temporalmente por motivos administrativos del club. Tus datos y
              pagos están intactos. Consultá en secretaría.
            </p>
            <form action={logoutAction.bind(null, `/c/${club.slug}/login`)}>
              <Button type="submit" variant="outline" className="w-full">
                <LogOut className="mr-2 size-4" />
                Cerrar Sesión
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div style={clubStyle} className="min-h-screen bg-muted/30 text-foreground">
      <div className="mx-auto min-h-screen max-w-md bg-background pb-20 shadow-sm">
        {/* Banner superior no bloqueante si usa contraseña temporal */}
        {member.must_change_password ? (
          <div className="flex items-center justify-between gap-2 border-b bg-[var(--semaphore-yellow)]/15 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <KeyRound className="size-4 shrink-0 text-[var(--semaphore-yellow)]" />
              <span>Estás usando tu clave temporal. Personalizala ahora.</span>
            </div>
            <Link
              href={`/c/${club.slug}/portal/perfil`}
              className="shrink-0 font-semibold text-[var(--club-primary)] underline underline-offset-2"
            >
              Cambiar
            </Link>
          </div>
        ) : null}

        <main className="p-4">{children}</main>

        <PortalBottomNav clubSlug={club.slug} />
      </div>
    </div>
  );
}
