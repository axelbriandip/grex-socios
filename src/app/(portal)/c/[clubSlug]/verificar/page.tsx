import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { getPublicClubBrandingBySlug } from "@/lib/auth/public-club";
import { verifyMemberQrToken } from "@/lib/portal/qr-token";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

interface VerifyQrPageProps {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ t?: string }>;
}

/**
 * Verificación pública y rápida del QR del Carnet Digital (portería / entrenador).
 * Valida la firma HMAC-SHA256 y muestra ÚNICAMENTE datos de habilitación
 * (sin montos en pesos, sin email, sin teléfono ni datos privados).
 */
export default async function VerifyMemberQrPage({
  params,
  searchParams,
}: VerifyQrPageProps) {
  const { clubSlug } = await params;
  const { t } = await searchParams;

  const club = await getPublicClubBrandingBySlug(clubSlug);
  if (!club) {
    notFound();
  }

  const clubStyle = {
    "--club-primary": club.primary_color,
  } as CSSProperties;

  if (!t) {
    return (
      <main
        style={clubStyle}
        className="flex min-h-screen items-center justify-center bg-muted/40 p-4"
      >
        <Card className="w-full max-w-sm text-center">
          <CardContent className="space-y-3 py-8">
            <ShieldAlert className="mx-auto size-10 text-[var(--semaphore-red)]" />
            <h1 className="text-base font-bold">Código QR inválido</h1>
            <p className="text-xs text-muted-foreground">
              Falta el token de verificación. Solicitá al socio que muestre su
              Carnet Digital actualizado.
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }

  const verified = verifyMemberQrToken(t, club.id);
  if (!verified.valid) {
    return (
      <main
        style={clubStyle}
        className="flex min-h-screen items-center justify-center bg-muted/40 p-4"
      >
        <Card className="w-full max-w-sm text-center">
          <CardContent className="space-y-3 py-8">
            <XCircle className="mx-auto size-10 text-[var(--semaphore-red)]" />
            <h1 className="text-base font-bold">
              Credencial no verificable
            </h1>
            <p className="text-xs text-muted-foreground">
              La firma de este QR no coincide con un carnet oficial de{" "}
              <strong>{club.name}</strong>.
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }

  const admin = createAdminSupabaseClient();
  const [
    { data: member },
    { data: memberCats },
    { data: categories },
    { data: disciplines },
  ] = await Promise.all([
    admin
      .from("members")
      .select(
        "id, member_number, first_name, last_name, status, semaphore_status, semaphore_reasons"
      )
      .eq("club_id", club.id)
      .eq("id", verified.payload.memberId)
      .maybeSingle(),
    admin
      .from("member_categories")
      .select("category_id")
      .eq("club_id", club.id)
      .eq("member_id", verified.payload.memberId),
    admin
      .from("categories")
      .select("id, discipline_id, name")
      .eq("club_id", club.id),
    admin.from("disciplines").select("id, name").eq("club_id", club.id),
  ]);

  if (!member) {
    notFound();
  }

  const discMap = new Map((disciplines ?? []).map((d) => [d.id, d.name]));
  const catMap = new Map((categories ?? []).map((c) => [c.id, c]));
  const catLabels = (memberCats ?? [])
    .map((mc) => {
      const cat = catMap.get(mc.category_id);
      if (!cat) return null;
      const dName = discMap.get(cat.discipline_id);
      return dName ? `${dName} · ${cat.name}` : cat.name;
    })
    .filter((v): v is string => Boolean(v));

  const reasons = Array.isArray(member.semaphore_reasons)
    ? member.semaphore_reasons.map(String)
    : [];

  const semMeta = {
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
  const SemIcon = semMeta.Icon;

  return (
    <main
      style={clubStyle}
      className="flex min-h-screen items-center justify-center bg-muted/40 p-4"
    >
      <Card className="w-full max-w-sm overflow-hidden shadow-md">
        <div className="flex items-center justify-between gap-2 bg-[var(--club-primary)] px-5 py-4 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            {club.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={club.logo_url}
                alt={club.name}
                className="size-9 rounded-lg bg-white object-contain p-0.5"
              />
            ) : null}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{club.name}</p>
              <p className="text-[11px] text-white/80">
                Verificación de Carnet
              </p>
            </div>
          </div>
          <Badge className="bg-white/20 text-white hover:bg-white/20">
            #{String(member.member_number).padStart(4, "0")}
          </Badge>
        </div>

        <CardContent className="space-y-4 pt-5 pb-6 text-center">
          {verified.expired ? (
            <div className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--semaphore-yellow)]/40 bg-[var(--semaphore-yellow)]/10 px-3 py-2 text-xs text-foreground">
              <Clock className="size-4 text-[var(--semaphore-yellow)]" />
              <span>
                QR antiguo (+15 min). Estado consultado en tiempo real abajo.
              </span>
            </div>
          ) : null}

          <div>
            <h1 className="text-xl font-bold">
              {member.first_name} {member.last_name}
            </h1>
            {catLabels.length > 0 ? (
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {catLabels.map((label) => (
                  <Badge key={label} variant="secondary" className="text-xs">
                    {label}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>

          <div
            className={`flex flex-col items-center gap-1.5 rounded-xl px-4 py-4 text-white ${semMeta.bg}`}
          >
            <SemIcon className="size-8" />
            <p className="text-lg font-extrabold tracking-wide">
              {semMeta.label}
            </p>
            {reasons.length > 0 ? (
              <p className="text-xs text-white/95">{reasons.join(" · ")}</p>
            ) : (
              <p className="text-xs text-white/95">
                Cuotas y documentación al día
              </p>
            )}
          </div>

          <p className="text-[11px] text-muted-foreground">
            Verificado en vivo en GREX Socios · Sin exposición de datos
            financieros.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
