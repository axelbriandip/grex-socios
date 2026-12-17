import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { ClubSaasStatus } from "@/types/database";

export interface PublicClubBranding {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  primary_color: string;
  saas_status: ClubSaasStatus;
}

/**
 * Consulta datos públicos mínimos de un club por su slug para la pantalla S-01
 * (`/c/[clubSlug]/login`). Solo devuelve identidad visual y estado SaaS.
 */
export async function getPublicClubBrandingBySlug(
  clubSlug: string
): Promise<PublicClubBranding | null> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return null;
  }

  const normalizedSlug = clubSlug.trim().toLowerCase();
  if (!normalizedSlug) {
    return null;
  }

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("clubs")
    .select("id, slug, name, logo_url, primary_color, saas_status")
    .eq("slug", normalizedSlug)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data;
}
