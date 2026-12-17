import { canUserCollect, requireClubUser } from "@/lib/auth/session";
import { computeDocumentStatus } from "@/lib/members/semaphore";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  MembersDirectoryClient,
  type DirectoryMemberRow,
} from "@/components/members/members-directory-client";

interface AdminMembersPageProps {
  searchParams: Promise<{ q?: string; financial?: string; doc?: string }>;
}

export default async function AdminMembersPage({
  searchParams,
}: AdminMembersPageProps) {
  const { club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);
  const { q, financial, doc } = await searchParams;
  const canCollect = canUserCollect(clubUser.role, settings);
  const canEditMembers =
    clubUser.role === "admin" || clubUser.role === "secretary";

  const supabase = await createServerSupabaseClient();

  const [
    { data: members },
    { data: disciplines },
    { data: categories },
    { data: feeConcepts },
    { data: memberCategories },
    { data: medicalDocs },
    { data: overdueObligations },
  ] = await Promise.all([
    supabase
      .from("members")
      .select("*")
      .eq("club_id", club.id)
      .order("last_name", { ascending: true })
      .order("first_name", { ascending: true }),
    supabase
      .from("disciplines")
      .select("id, name")
      .eq("club_id", club.id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("categories")
      .select("id, discipline_id, name")
      .eq("club_id", club.id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("fee_concepts")
      .select("id, name, base_amount, periodicity")
      .eq("club_id", club.id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("member_categories")
      .select("member_id, category_id")
      .eq("club_id", club.id),
    supabase
      .from("member_documents")
      .select("member_id, file_path, expires_at, status")
      .eq("club_id", club.id)
      .eq("doc_type", "apto_medico"),
    canCollect
      ? supabase
          .from("obligations")
          .select("member_id, total_amount")
          .eq("club_id", club.id)
          .eq("status", "overdue")
      : Promise.resolve({ data: [] as Array<{ member_id: string; total_amount: number }> }),
  ]);

  const disciplineMap = new Map(
    (disciplines ?? []).map((d) => [d.id, d.name])
  );
  const categoryMap = new Map(
    (categories ?? []).map((c) => [c.id, c])
  );

  // Mapear categorías y disciplinas por socio
  const catsByMember = new Map<
    string,
    { catIds: string[]; discIds: Set<string>; labels: string[] }
  >();
  for (const link of memberCategories ?? []) {
    const cat = categoryMap.get(link.category_id);
    if (!cat) continue;
    const entry = catsByMember.get(link.member_id) ?? {
      catIds: [],
      discIds: new Set<string>(),
      labels: [],
    };
    entry.catIds.push(cat.id);
    entry.discIds.add(cat.discipline_id);
    const discName = disciplineMap.get(cat.discipline_id);
    entry.labels.push(discName ? `${discName} · ${cat.name}` : cat.name);
    catsByMember.set(link.member_id, entry);
  }

  // Mapear Apto Médico por socio
  const medicalByMember = new Map(
    (medicalDocs ?? []).map((d) => [d.member_id, d])
  );

  // Mapear deuda vencida por socio
  const debtByMember = new Map<string, number>();
  for (const ob of overdueObligations ?? []) {
    debtByMember.set(
      ob.member_id,
      (debtByMember.get(ob.member_id) ?? 0) + Number(ob.total_amount)
    );
  }

  const rows: DirectoryMemberRow[] = (members ?? []).map((m) => {
    const catInfo = catsByMember.get(m.id);
    const medDoc = medicalByMember.get(m.id);
    const medComputed = computeDocumentStatus({
      hasFile: Boolean(medDoc?.file_path),
      expiresAt: medDoc?.expires_at ?? null,
      hasExpiration: true,
      alertDays: settings.medical_alert_days,
    });

    return {
      id: m.id,
      member_number: m.member_number,
      dni: m.dni,
      first_name: m.first_name,
      last_name: m.last_name,
      email: m.email,
      phone_whatsapp: m.phone_whatsapp,
      status: m.status,
      financial_status: m.financial_status,
      semaphore_status: m.semaphore_status,
      semaphore_reasons: Array.isArray(m.semaphore_reasons)
        ? m.semaphore_reasons.map(String)
        : [],
      overdue_debt: debtByMember.get(m.id) ?? 0,
      category_ids: catInfo?.catIds ?? [],
      discipline_ids: catInfo ? Array.from(catInfo.discIds) : [],
      category_labels: catInfo?.labels ?? [],
      medical_status: medComputed.status,
      medical_days_left: medComputed.daysUntilExpiration,
    };
  });

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

  return (
    <MembersDirectoryClient
      clubName={club.name}
      clubSlug={club.slug}
      appUrl={appUrl}
      members={rows}
      disciplines={disciplines ?? []}
      categories={categories ?? []}
      feeConcepts={(feeConcepts ?? []).map((fc) => ({
        id: fc.id,
        name: fc.name,
        base_amount: Number(fc.base_amount),
        periodicity: fc.periodicity,
      }))}
      canEditMembers={canEditMembers}
      canCollect={canCollect}
      initialSearch={q ?? ""}
      initialFinancialFilter={financial ?? "all"}
      initialDocFilter={doc ?? "all"}
    />
  );
}
