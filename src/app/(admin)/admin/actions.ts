"use server";

import { requireClubUser } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { MemberFinancialStatus, SemaphoreStatus } from "@/types/database";

export interface GlobalMemberSearchItem {
  id: string;
  member_number: number;
  dni: string;
  first_name: string;
  last_name: string;
  financial_status: MemberFinancialStatus;
  semaphore_status: SemaphoreStatus;
}

/**
 * Búsqueda rápida global (`Ctrl + K`) sobre el padrón del club actual.
 * Protegida por `requireClubUser` y políticas RLS multi-tenant.
 */
export async function searchClubMembersAction(
  rawQuery: string
): Promise<GlobalMemberSearchItem[]> {
  const { club } = await requireClubUser(["admin", "treasurer", "secretary"]);
  const query = rawQuery.trim();
  if (query.length < 2) {
    return [];
  }

  // Sanitizar caracteres especiales de filtros PostgREST
  const safe = query.replace(/[,()%]/g, "").trim();
  if (!safe) {
    return [];
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("members")
    .select(
      "id, member_number, dni, first_name, last_name, financial_status, semaphore_status"
    )
    .eq("club_id", club.id)
    .or(
      `first_name.ilike.%${safe}%,last_name.ilike.%${safe}%,dni.ilike.%${safe}%`
    )
    .order("last_name", { ascending: true })
    .limit(8);

  if (error || !data) {
    return [];
  }

  return data;
}
