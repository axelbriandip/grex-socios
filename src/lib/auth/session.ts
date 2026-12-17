import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ClubUserRole, Database } from "@/types/database";

export type ClubRole = ClubUserRole;
export type PlatformAdminRow =
  Database["public"]["Tables"]["platform_admins"]["Row"];
export type ClubRow = Database["public"]["Tables"]["clubs"]["Row"];
export type ClubSettingsRow =
  Database["public"]["Tables"]["club_settings"]["Row"];
export type UserClubRow = Database["public"]["Tables"]["users_club"]["Row"];
export type MemberRow = Database["public"]["Tables"]["members"]["Row"];

export type SessionContext =
  | { kind: "anonymous"; user: null }
  | { kind: "platform_admin"; user: User; platformAdmin: PlatformAdminRow }
  | {
      kind: "club_user";
      user: User;
      clubUser: UserClubRow;
      club: ClubRow;
      settings: ClubSettingsRow;
    }
  | {
      kind: "member";
      user: User;
      member: MemberRow;
      club: ClubRow;
      settings: ClubSettingsRow;
    }
  | { kind: "unlinked"; user: User };

export interface AuthenticatedClubUserContext {
  user: User;
  clubUser: UserClubRow;
  club: ClubRow;
  settings: ClubSettingsRow;
}

/**
 * Devuelve true únicamente si el rol y la configuración del club
 * habilitan el registro y anulación de cobros (Matriz RBAC).
 */
export function canUserCollect(
  role: ClubRole,
  settings: Pick<ClubSettingsRow, "secretary_can_collect">
): boolean {
  if (role === "admin" || role === "treasurer") {
    return true;
  }
  if (role === "secretary") {
    return settings.secretary_can_collect === true;
  }
  return false;
}

/**
 * Obtiene el contexto autenticado actual en el servidor:
 * - `platform_admin` (SuperAdmin GREX)
 * - `club_user` (usuario interno activo del club + club + club_settings)
 * - `member` (socio del portal + club + club_settings)
 */
export async function getCurrentSessionContext(): Promise<SessionContext> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return { kind: "anonymous", user: null };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { kind: "anonymous", user: null };
  }

  // 1. Verificar SuperAdmin de plataforma
  const { data: platformAdmin } = await supabase
    .from("platform_admins")
    .select("*")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (platformAdmin) {
    return {
      kind: "platform_admin",
      user,
      platformAdmin,
    };
  }

  // 2. Verificar usuario interno activo del club (users_club)
  const { data: clubUser } = await supabase
    .from("users_club")
    .select("*")
    .eq("auth_user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (clubUser) {
    const [{ data: club }, { data: settings }] = await Promise.all([
      supabase
        .from("clubs")
        .select("*")
        .eq("id", clubUser.club_id)
        .maybeSingle(),
      supabase
        .from("club_settings")
        .select("*")
        .eq("club_id", clubUser.club_id)
        .maybeSingle(),
    ]);

    if (club && settings) {
      return {
        kind: "club_user",
        user,
        clubUser,
        club,
        settings,
      };
    }
  }

  // 3. Verificar socio autenticado en el portal (members)
  const { data: member } = await supabase
    .from("members")
    .select("*")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (member) {
    const [{ data: club }, { data: settings }] = await Promise.all([
      supabase
        .from("clubs")
        .select("*")
        .eq("id", member.club_id)
        .maybeSingle(),
      supabase
        .from("club_settings")
        .select("*")
        .eq("club_id", member.club_id)
        .maybeSingle(),
    ]);

    if (club && settings) {
      return {
        kind: "member",
        user,
        member,
        club,
        settings,
      };
    }
  }

  return { kind: "unlinked", user };
}

/**
 * Exige una sesión válida de usuario interno de club (`users_club`).
 * - Sin sesión -> redirige a `/login`.
 * - Socio intentando entrar al panel -> redirige a su portal `/c/[slug]/portal`.
 * - Club con `saas_status === 'suspended_saas'` -> redirige a `/suspendido` (A-02).
 * - Rol `delegate` intentando acceder a rutas administrativas -> redirige a `/admin/delegado`.
 * - Rol no autorizado -> redirige a `/admin?error=forbidden`.
 */
export async function requireClubUser(
  allowedRoles?: ClubRole[]
): Promise<AuthenticatedClubUserContext> {
  const ctx = await getCurrentSessionContext();

  if (ctx.kind === "anonymous" || ctx.kind === "unlinked") {
    redirect("/login");
  }

  if (ctx.kind === "member") {
    redirect(`/c/${ctx.club.slug}/portal`);
  }

  if (ctx.kind === "platform_admin") {
    redirect("/login?notice=platform_admin");
  }

  if (ctx.club.saas_status === "suspended_saas") {
    redirect("/suspendido");
  }

  if (
    ctx.clubUser.role === "delegate" &&
    (!allowedRoles || !allowedRoles.includes("delegate"))
  ) {
    redirect("/admin/delegado");
  }

  if (allowedRoles && !allowedRoles.includes(ctx.clubUser.role)) {
    if (ctx.clubUser.role === "delegate") {
      redirect("/admin/delegado");
    }
    redirect("/admin?error=forbidden");
  }

  return {
    user: ctx.user,
    clubUser: ctx.clubUser,
    club: ctx.club,
    settings: ctx.settings,
  };
}

/**
 * Guard específico para la pantalla `/suspendido` (A-02).
 */
export async function requireSuspendedClubUser(): Promise<AuthenticatedClubUserContext> {
  const ctx = await getCurrentSessionContext();

  if (ctx.kind === "anonymous" || ctx.kind === "unlinked") {
    redirect("/login");
  }

  if (ctx.kind === "member") {
    redirect(`/c/${ctx.club.slug}/login`);
  }

  if (ctx.kind === "platform_admin") {
    redirect("/login");
  }

  if (ctx.club.saas_status !== "suspended_saas") {
    if (ctx.clubUser.role === "delegate") {
      redirect("/admin/delegado");
    }
    redirect("/admin");
  }

  return {
    user: ctx.user,
    clubUser: ctx.clubUser,
    club: ctx.club,
    settings: ctx.settings,
  };
}

/**
 * Guard específico para el Portal del Socio `/c/[clubSlug]/portal/*`.
 */
export async function requireMemberSession(clubSlug: string) {
  const ctx = await getCurrentSessionContext();

  if (ctx.kind !== "member") {
    redirect(`/c/${clubSlug}/login`);
  }

  if (ctx.club.slug !== clubSlug) {
    redirect(`/c/${clubSlug}/login`);
  }

  if (ctx.club.saas_status === "suspended_saas") {
    redirect(`/c/${clubSlug}/login?suspended=1`);
  }

  return {
    user: ctx.user,
    member: ctx.member,
    club: ctx.club,
    settings: ctx.settings,
  };
}
