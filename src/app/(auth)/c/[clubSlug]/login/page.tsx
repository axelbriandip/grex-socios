import type { CSSProperties } from "react";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, IdCard } from "lucide-react";
import { getPublicClubBrandingBySlug } from "@/lib/auth/public-club";
import { getCurrentSessionContext } from "@/lib/auth/session";
import { MemberLoginForm } from "@/components/auth/member-login-form";
import { ThemeToggle } from "@/components/admin/theme-toggle";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface MemberLoginPageProps {
  params: Promise<{ clubSlug: string }>;
}

export default async function MemberLoginPage({
  params,
}: MemberLoginPageProps) {
  const { clubSlug } = await params;
  const club = await getPublicClubBrandingBySlug(clubSlug);

  if (!club) {
    notFound();
  }

  const ctx = await getCurrentSessionContext();
  if (
    ctx.kind === "member" &&
    ctx.club.slug === club.slug &&
    club.saas_status === "active"
  ) {
    redirect(`/c/${club.slug}/portal`);
  }

  const clubThemeStyle = {
    "--club-primary": club.primary_color,
  } as CSSProperties;

  return (
    <main
      style={clubThemeStyle}
      className="relative flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4"
    >
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <Card className="w-full max-w-sm overflow-hidden shadow-sm">
        <div className="bg-[var(--club-primary)] px-6 py-6 text-center text-white">
          <div className="mx-auto mb-3 flex size-16 items-center justify-center overflow-hidden rounded-2xl bg-white/15 ring-2 ring-white/30">
            {club.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={club.logo_url}
                alt={`Escudo de ${club.name}`}
                className="size-full object-contain p-1.5"
              />
            ) : (
              <IdCard className="size-8 text-white" />
            )}
          </div>
          <h1 className="text-xl font-bold tracking-tight">{club.name}</h1>
          <p className="mt-1 text-xs text-white/85">
            Portal del Socio y Carnet Digital
          </p>
        </div>

        {club.saas_status === "suspended_saas" ? (
          <CardContent className="space-y-3 py-6 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-[var(--semaphore-yellow)]/15 text-[var(--semaphore-yellow)]">
              <AlertTriangle className="size-5" />
            </div>
            <CardTitle className="text-base">
              Portal temporalmente suspendido
            </CardTitle>
            <CardDescription className="text-xs leading-relaxed">
              El acceso al portal de <strong>{club.name}</strong> se encuentra
              pausado temporalmente por motivos administrativos del club. Tus
              datos y pagos registrados están intactos. Consultá en secretaría.
            </CardDescription>
          </CardContent>
        ) : (
          <>
            <CardHeader className="pb-2 text-center">
              <CardTitle className="text-base font-semibold">
                Ingresá con tu DNI
              </CardTitle>
              <CardDescription className="text-xs">
                Consultá tu Carnet Digital, tus cuotas y recibos desde el
                celular.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-2">
              <MemberLoginForm clubSlug={club.slug} clubName={club.name} />
            </CardContent>
          </>
        )}
      </Card>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Impulsado por <strong>GREX Socios</strong>
      </p>
    </main>
  );
}
