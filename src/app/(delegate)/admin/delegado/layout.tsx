import type { CSSProperties, ReactNode } from "react";
import { LogOut, Shield } from "lucide-react";
import { logoutAction } from "@/lib/auth/actions";
import { requireClubUser } from "@/lib/auth/session";
import { ThemeToggle } from "@/components/admin/theme-toggle";
import { Button } from "@/components/ui/button";

export default async function DelegateLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { club, clubUser } = await requireClubUser(["delegate", "admin"]);

  const clubStyle = {
    "--club-primary": club.primary_color,
  } as CSSProperties;

  return (
    <div style={clubStyle} className="min-h-screen bg-muted/30 text-foreground">
      <header className="sticky top-0 z-30 border-b bg-card px-4 py-3">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--club-primary)] text-white">
              {club.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={club.logo_url}
                  alt={club.name}
                  className="size-full object-contain bg-white p-0.5"
                />
              ) : (
                <Shield className="size-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{club.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                Delegado · {clubUser.full_name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <ThemeToggle />
            <form action={logoutAction.bind(null, "/login")}>
              <Button
                type="submit"
                variant="ghost"
                size="icon"
                aria-label="Cerrar sesión"
                title="Cerrar sesión"
              >
                <LogOut className="size-4" />
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl p-4">{children}</main>
    </div>
  );
}
