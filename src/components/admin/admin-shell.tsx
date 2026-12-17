"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Settings,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { logoutAction } from "@/lib/auth/actions";
import {
  CLUB_PLAN_LABELS,
  CLUB_ROLE_LABELS,
} from "@/lib/settings-defaults";
import type {
  ClubRow,
  ClubSettingsRow,
  UserClubRow,
} from "@/lib/auth/session";
import { GlobalMemberSearch } from "@/components/admin/global-member-search";
import { QuickCollectModal } from "@/components/admin/quick-collect-modal";
import { ThemeToggle } from "@/components/admin/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface AdminShellProps {
  club: ClubRow;
  clubUser: UserClubRow;
  settings: ClubSettingsRow;
  canCollect: boolean;
  children: React.ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

function getClubInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return "GR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function AdminShell({
  club,
  clubUser,
  settings,
  canCollect,
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const isSecretaryWithCollect =
    clubUser.role === "secretary" && settings.secretary_can_collect === true;

  const navItems: NavItem[] = [
    {
      href: "/admin",
      label: "Inicio",
      icon: LayoutDashboard,
      visible:
        clubUser.role === "admin" ||
        clubUser.role === "treasurer" ||
        clubUser.role === "secretary",
    },
    {
      href: "/admin/socios",
      label: "Padrón de Socios",
      icon: Users,
      visible:
        clubUser.role === "admin" ||
        clubUser.role === "treasurer" ||
        clubUser.role === "secretary",
    },
    {
      href: "/admin/caja",
      label: "Caja y Cobranzas",
      icon: Wallet,
      visible:
        clubUser.role === "admin" ||
        clubUser.role === "treasurer" ||
        isSecretaryWithCollect,
    },
    {
      href: "/admin/comunicaciones",
      label: "Comunicaciones",
      icon: Mail,
      visible:
        clubUser.role === "admin" ||
        clubUser.role === "treasurer" ||
        clubUser.role === "secretary",
    },
    {
      href: "/admin/configuracion",
      label: "Configuración del Club",
      icon: Settings,
      visible: clubUser.role === "admin",
    },
  ].filter((item) => item.visible);

  function isActiveLink(href: string): boolean {
    if (href === "/admin") {
      return pathname === "/admin";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="flex min-h-screen bg-muted/30 text-foreground">
      {/* Sidebar Desktop Fija */}
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-card lg:flex">
        <div className="flex h-16 items-center gap-3 border-b px-4">
          <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--club-primary)] text-xs font-bold text-white">
            {club.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={club.logo_url}
                alt={club.name}
                className="size-full object-contain bg-white p-0.5"
              />
            ) : (
              getClubInitials(club.name)
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{club.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              GREX Socios
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActiveLink(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  active
                    ? "flex items-center gap-3 rounded-lg bg-[var(--club-primary)] px-3 py-2 text-sm font-medium text-white shadow-xs"
                    : "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                }
              >
                <Icon className="size-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t p-3">
          <div className="rounded-lg bg-muted/60 px-3 py-2">
            <p className="text-[11px] font-medium text-muted-foreground">
              Suscripción activa
            </p>
            <p className="truncate text-xs font-semibold">
              {CLUB_PLAN_LABELS[club.plan_type]}
            </p>
          </div>
        </div>
      </aside>

      {/* Drawer Mobile/Tablet */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-card shadow-xl">
            <div className="flex h-16 items-center justify-between border-b px-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--club-primary)] text-xs font-bold text-white">
                  {club.logo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={club.logo_url}
                      alt={club.name}
                      className="size-full object-contain bg-white p-0.5"
                    />
                  ) : (
                    getClubInitials(club.name)
                  )}
                </div>
                <span className="truncate text-sm font-semibold">
                  {club.name}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
              >
                <X className="size-4" />
              </Button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isActiveLink(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={
                      active
                        ? "flex items-center gap-3 rounded-lg bg-[var(--club-primary)] px-3 py-2.5 text-sm font-medium text-white"
                        : "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                    }
                  >
                    <Icon className="size-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      ) : null}

      {/* Columna Principal: Header Global Fijo + Contenido */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-card/95 px-4 backdrop-blur lg:px-6">
          {/* Izquierda: Menú móvil + Identidad Club + Badge Plan */}
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegación"
            >
              <Menu className="size-5" />
            </Button>

            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-semibold lg:hidden">
                {club.name}
              </span>
              <Badge
                variant="outline"
                className="hidden border-[var(--club-primary)]/40 text-xs font-medium text-[var(--club-primary)] xl:inline-flex"
              >
                {CLUB_PLAN_LABELS[club.plan_type]}
              </Badge>
            </div>
          </div>

          {/* Centro: Buscador Global Ctrl + K */}
          <div className="flex flex-1 justify-center px-2">
            <GlobalMemberSearch />
          </div>

          {/* Derecha: [+ Registrar Cobro] + Tema + Menú Usuario */}
          <div className="flex shrink-0 items-center gap-2">
            {canCollect ? <QuickCollectModal /> : null}

            <ThemeToggle />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-2 px-2"
                >
                  <span className="flex size-7 items-center justify-center rounded-full bg-[var(--club-primary)]/15 text-xs font-semibold text-[var(--club-primary)]">
                    {getClubInitials(clubUser.full_name)}
                  </span>
                  <div className="hidden text-left md:block">
                    <p className="max-w-[130px] truncate text-xs font-semibold leading-tight">
                      {clubUser.full_name}
                    </p>
                    <p className="text-[11px] leading-tight text-muted-foreground">
                      {CLUB_ROLE_LABELS[clubUser.role]}
                    </p>
                  </div>
                  <ChevronDown className="hidden size-3.5 text-muted-foreground md:block" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <p className="text-sm font-semibold">{clubUser.full_name}</p>
                  <p className="text-xs font-normal text-muted-foreground">
                    {clubUser.email}
                  </p>
                  <Badge variant="secondary" className="mt-1.5 text-[10px]">
                    {CLUB_ROLE_LABELS[clubUser.role]}
                  </Badge>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {clubUser.role === "admin" ? (
                  <DropdownMenuItem asChild>
                    <Link href="/admin/configuracion">
                      <Settings className="mr-2 size-4" />
                      Configuración del Club
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem asChild>
                  <form
                    action={logoutAction.bind(null, "/login")}
                    className="w-full"
                  >
                    <button
                      type="submit"
                      className="flex w-full items-center text-destructive"
                    >
                      <LogOut className="mr-2 size-4" />
                      Cerrar Sesión
                    </button>
                  </form>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
