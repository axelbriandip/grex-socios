import Link from "next/link";
import { ArrowRight, IdCard, ShieldCheck, Users } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-muted/30 p-6">
      <div className="w-full max-w-3xl space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="outline" className="px-3 py-1">
            Ecosistema GREX · MVP Sprint 1
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            GREX Socios
          </h1>
          <p className="mx-auto max-w-xl text-sm text-muted-foreground sm:text-base">
            Plataforma multi-tenant para clubes deportivos: padrón flexible,
            legajo digital, cobranzas y Carnet Digital con semáforo.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader>
              <ShieldCheck className="mb-2 size-6 text-[var(--club-primary)]" />
              <CardTitle className="text-base">Panel Administrativo</CardTitle>
              <CardDescription>
                Acceso para Administrador, Tesorero y Secretario.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild className="w-full" variant="outline">
                <Link href="/login">
                  Ingresar al Panel <ArrowRight className="ml-2 size-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <IdCard className="mb-2 size-6 text-[var(--club-primary)]" />
              <CardTitle className="text-base">Portal del Socio</CardTitle>
              <CardDescription>
                Acceso móvil por DNI (piloto Club Olimpo).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild className="w-full" variant="outline">
                <Link href="/c/club-olimpo/login">
                  Ir a Portal Olimpo <ArrowRight className="ml-2 size-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Users className="mb-2 size-6 text-[var(--club-primary)]" />
              <CardTitle className="text-base">Vista Delegado</CardTitle>
              <CardDescription>
                Semáforo y apto médico sin datos financieros.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild className="w-full" variant="outline">
                <Link href="/admin/delegado">
                  Abrir Vista Delegado <ArrowRight className="ml-2 size-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
