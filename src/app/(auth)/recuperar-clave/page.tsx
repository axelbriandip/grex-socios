import { KeyRound } from "lucide-react";
import { AdminResetForm } from "@/components/auth/admin-reset-form";
import { ThemeToggle } from "@/components/admin/theme-toggle";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function RecoverPasswordPage() {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <Card className="w-full max-w-md shadow-sm">
        <CardHeader className="space-y-1 text-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-xl bg-[var(--club-primary)] text-white">
            <KeyRound className="size-6" />
          </div>
          <CardTitle className="text-xl font-bold">
            Recuperar contraseña
          </CardTitle>
          <CardDescription>
            Ingresá tu email institucional y te enviaremos un enlace para crear
            una nueva clave.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AdminResetForm />
        </CardContent>
      </Card>
    </main>
  );
}
