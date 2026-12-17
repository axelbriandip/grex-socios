"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CreditCard, IdCard, UserCircle } from "lucide-react";

interface PortalBottomNavProps {
  clubSlug: string;
}

export function PortalBottomNav({ clubSlug }: PortalBottomNavProps) {
  const pathname = usePathname();
  const basePath = `/c/${clubSlug}/portal`;

  const items = [
    {
      href: basePath,
      label: "Mi Carnet",
      icon: IdCard,
      active: pathname === basePath,
    },
    {
      href: `${basePath}/cuotas`,
      label: "Mis Cuotas",
      icon: CreditCard,
      active: pathname.startsWith(`${basePath}/cuotas`),
    },
    {
      href: `${basePath}/perfil`,
      label: "Mi Perfil",
      icon: UserCircle,
      active: pathname.startsWith(`${basePath}/perfil`),
    },
  ];

  return (
    <nav
      aria-label="Navegación del portal del socio"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur"
    >
      <div className="mx-auto grid max-w-md grid-cols-3">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex min-h-[60px] flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-medium transition-colors ${
                item.active
                  ? "text-[var(--club-primary)]"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
