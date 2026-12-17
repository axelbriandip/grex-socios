import type { CSSProperties, ReactNode } from "react";
import { canUserCollect, requireClubUser } from "@/lib/auth/session";
import { AdminShell } from "@/components/admin/admin-shell";

export default async function AdminPanelLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);

  const canCollect = canUserCollect(clubUser.role, settings);

  const clubThemeStyle = {
    "--club-primary": club.primary_color,
  } as CSSProperties;

  return (
    <div style={clubThemeStyle}>
      <AdminShell
        club={club}
        clubUser={clubUser}
        settings={settings}
        canCollect={canCollect}
      >
        {children}
      </AdminShell>
    </div>
  );
}
