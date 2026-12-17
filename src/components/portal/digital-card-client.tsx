"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type { SemaphoreStatus } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

export interface PortalRequirementCheckItem {
  key: string;
  label: string;
  state: "ok" | "warn" | "error";
  detail: string;
}

interface DigitalCardClientProps {
  clubName: string;
  clubLogoUrl: string | null;
  memberNumber: number;
  fullName: string;
  dni: string;
  photoUrl: string | null;
  categoryLabels: string[];
  semaphoreStatus: SemaphoreStatus;
  qrDataUrl: string;
  requirements: PortalRequirementCheckItem[];
  expiredMedicalDateFormatted: string | null;
}

const AR_TIMEZONE = "America/Argentina/Buenos_Aires";

function formatLiveArClock(date: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: AR_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function DigitalCardClient({
  clubName,
  clubLogoUrl,
  memberNumber,
  fullName,
  dni,
  photoUrl,
  categoryLabels,
  semaphoreStatus,
  qrDataUrl,
  requirements,
  expiredMedicalDateFormatted,
}: DigitalCardClientProps) {
  const [liveClock, setLiveClock] = React.useState<string>("");
  const [detailsOpen, setDetailsOpen] = React.useState(true);

  React.useEffect(() => {
    setLiveClock(formatLiveArClock(new Date()));
    const interval = setInterval(() => {
      setLiveClock(formatLiveArClock(new Date()));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const clubInitials = clubName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const bannerMeta = {
    green: {
      bg: "bg-[var(--semaphore-green)]",
      title: "HABILITADO — Cuotas y documentación al día",
      Icon: CheckCircle2,
    },
    yellow: {
      bg: "bg-[var(--semaphore-yellow)]",
      title:
        "ATENCIÓN — Revisá tu documentación o cuotas próximas a vencer",
      Icon: AlertTriangle,
    },
    red: {
      bg: "bg-[var(--semaphore-red)]",
      title:
        "INHABILITADO — Tenés cuotas vencidas o documentación pendiente",
      Icon: XCircle,
    },
  }[semaphoreStatus];
  const BannerIcon = bannerMeta.Icon;

  return (
    <div className="space-y-4">
      {/* Tarjeta Vertical Tipo Credencial Oficial */}
      <Card className="overflow-hidden border shadow-md">
        {/* Franja Superior Institucional */}
        <div className="flex items-center justify-between gap-3 bg-[var(--club-primary)] px-4 py-4 text-white">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/15 ring-1 ring-white/30">
              {clubLogoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={clubLogoUrl}
                  alt={clubName}
                  className="size-full bg-white object-contain p-1"
                />
              ) : (
                <span className="text-sm font-bold">{clubInitials}</span>
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-bold leading-tight">
                {clubName}
              </p>
              <p className="text-[11px] text-white/80">Carnet Digital Oficial</p>
            </div>
          </div>

          <div className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-right">
            <p className="text-[10px] uppercase tracking-wider text-white/75">
              Socio N°
            </p>
            <p className="font-mono text-sm font-bold">
              #{String(memberNumber).padStart(4, "0")}
            </p>
          </div>
        </div>

        {/* Cuerpo Central */}
        <CardContent className="space-y-4 px-5 pt-5 pb-5">
          <div className="flex flex-col items-center text-center">
            <div className="mb-3 flex size-20 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--club-primary)]/30 bg-[var(--club-primary)]/10 text-xl font-bold text-[var(--club-primary)]">
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoUrl}
                  alt={fullName}
                  className="size-full object-cover"
                />
              ) : (
                initials || "SO"
              )}
            </div>

            <h1 className="text-xl font-bold tracking-tight">{fullName}</h1>
            <p className="text-sm text-muted-foreground">DNI {dni}</p>

            {categoryLabels.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
                {categoryLabels.map((label) => (
                  <Badge
                    key={label}
                    variant="secondary"
                    className="text-xs font-medium"
                  >
                    {label}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>

          {/* Código QR Dinámico + Reloj en Vivo */}
          <div className="flex flex-col items-center rounded-xl border bg-white p-4 text-slate-900 shadow-xs">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrDataUrl}
              alt="Código QR de identificación del socio"
              className="size-44"
            />
            <div className="mt-2 flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 font-mono text-[11px] font-semibold text-slate-700">
              <Clock className="size-3.5 text-slate-500" />
              <span>{liveClock || "Sincronizando reloj..."} hs (ART)</span>
            </div>
          </div>

          {/* Banner Semáforo Protagonista */}
          <div
            className={`flex items-center gap-3 rounded-xl px-4 py-3.5 text-white shadow-xs ${bannerMeta.bg}`}
          >
            <BannerIcon className="size-6 shrink-0" />
            <p className="text-xs font-bold leading-snug sm:text-sm">
              {bannerMeta.title}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Alerta explícita si el Apto Médico está vencido (UX Writing exacto) */}
      {expiredMedicalDateFormatted ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--semaphore-red)]/40 bg-[var(--semaphore-red)]/10 p-3.5 text-xs leading-relaxed text-foreground"
        >
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-[var(--semaphore-red)]" />
          <p>
            Apto médico vencido el{" "}
            <strong>{expiredMedicalDateFormatted}</strong>. Presentá el
            certificado renovado en secretaría para regularizar tu habilitación.
          </p>
        </div>
      ) : null}

      {/* Detalle Desplegable del Estado */}
      <Card>
        <button
          type="button"
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold"
        >
          <span>Detalle de tu habilitación</span>
          {detailsOpen ? (
            <ChevronUp className="size-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="size-4 text-muted-foreground" />
          )}
        </button>

        {detailsOpen ? (
          <CardContent className="space-y-2 border-t pt-3 pb-4">
            {requirements.map((req) => (
              <div
                key={req.key}
                className="flex items-start justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs"
              >
                <div className="flex items-start gap-2">
                  {req.state === "ok" ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[var(--semaphore-green)]" />
                  ) : req.state === "warn" ? (
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--semaphore-yellow)]" />
                  ) : (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-[var(--semaphore-red)]" />
                  )}
                  <div>
                    <p className="font-semibold text-foreground">{req.label}</p>
                    <p className="text-muted-foreground">{req.detail}</p>
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        ) : null}
      </Card>
    </div>
  );
}
