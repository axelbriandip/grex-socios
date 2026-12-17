import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getCurrentSessionContext } from "@/lib/auth/session";
import { AdminLoginForm } from "@/components/auth/admin-login-form";
import { ThemeToggle } from "@/components/admin/theme-toggle";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function AdminLoginPage() {
  const ctx = await getCurrentSessionContext();

  if (ctx.kind === "club_user") {
    if (ctx.club.saas_status === "suspended_saas") {
      redirect("/suspendido");
    }
    if (ctx.clubUser.role === "delegate") {
      redirect("/admin/delegado");
    }
    redirect("/admin");
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <Card className="w-full max-w-md shadow-sm">
        <CardHeader className="space-y-1 text-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-xl bg-[var(--club-primary)] text-white shadow-xs">
            <ShieldCheck className="size-6" />
          </div>
          <CardTitle className="text-2xl font-bold tracking-tight">
            GREX Socios
          </CardTitle>
          <CardDescription>
            Ingresá al panel administrativo de tu club
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdminLoginForm />
        </CardContent>
      </Card>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Ecosistema GREX · Gestión integral para clubes deportivos
      </p>
    </main>
  );
}
