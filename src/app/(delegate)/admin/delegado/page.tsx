import { requireClubUser } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  DelegateRosterClient,
  type DelegatePlayerCard,
} from "@/components/delegate/delegate-roster-client";

export default async function DelegateViewPage() {
  const { club, clubUser } = await requireClubUser(["delegate", "admin"]);
  const supabase = await createServerSupabaseClient();
  const isAdminPreview = clubUser.role === "admin";

  // RLS aísla automáticamente a los socios de las `assigned_category_ids` del delegado
  // y jamás consulta obligaciones, recibos ni montos en pesos.
  const [
    { data: members },
    { data: memberCategories },
    { data: categories },
    { data: disciplines },
  ] = await Promise.all([
    supabase
      .from("members")
      .select(
        "id, first_name, last_name, semaphore_status, semaphore_reasons, status"
      )
      .eq("club_id", club.id)
      .eq("status", "active")
      .order("last_name", { ascending: true })
      .order("first_name", { ascending: true }),
    supabase
      .from("member_categories")
      .select("member_id, category_id")
      .eq("club_id", club.id),
    supabase
      .from("categories")
      .select("id, discipline_id, name")
      .eq("club_id", club.id)
      .order("name", { ascending: true }),
    supabase
      .from("disciplines")
      .select("id, name")
      .eq("club_id", club.id),
  ]);

  const disciplineMap = new Map(
    (disciplines ?? []).map((d) => [d.id, d.name])
  );
  const categoryLabelMap = new Map<string, string>();
  for (const cat of categories ?? []) {
    const disc = disciplineMap.get(cat.discipline_id);
    categoryLabelMap.set(cat.id, disc ? `${disc} · ${cat.name}` : cat.name);
  }

  const assignedCategoryNames = (clubUser.assigned_category_ids ?? [])
    .map((id) => categoryLabelMap.get(id))
    .filter((label): label is string => Boolean(label));

  const labelsByMember = new Map<string, string[]>();
  for (const link of memberCategories ?? []) {
    const label = categoryLabelMap.get(link.category_id);
    if (!label) continue;
    const arr = labelsByMember.get(link.member_id) ?? [];
    arr.push(label);
    labelsByMember.set(link.member_id, arr);
  }

  const players: DelegatePlayerCard[] = (members ?? []).map((m) => ({
    id: m.id,
    first_name: m.first_name,
    last_name: m.last_name,
    category_labels: labelsByMember.get(m.id) ?? [],
    semaphore_status: m.semaphore_status,
    semaphore_reasons: Array.isArray(m.semaphore_reasons)
      ? m.semaphore_reasons.map(String)
      : [],
  }));

  return (
    <DelegateRosterClient
      assignedCategoryNames={assignedCategoryNames}
      players={players}
      isAdminPreview={isAdminPreview}
    />
  );
}
