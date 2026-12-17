import { canUserCollect, requireClubUser } from "@/lib/auth/session";
import { formatObligationPeriod } from "@/lib/billing/chronological";
import { computeDocumentStatus } from "@/lib/members/semaphore";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  CommunicationsClient,
  type CommLogRow,
  type CommMemberSnapshot,
} from "@/components/communications/communications-client";

interface AdminCommunicationsPageProps {
  searchParams: Promise<{ segment?: string }>;
}

const AR_TIMEZONE = "America/Argentina/Buenos_Aires";

function formatArs(amount: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatArDate(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: AR_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export default async function AdminCommunicationsPage({
  searchParams,
}: AdminCommunicationsPageProps) {
  const { club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);
  const { segment } = await searchParams;
  const canSeeObligations = canUserCollect(clubUser.role, settings);
  const supabase = await createServerSupabaseClient();

  const [
    { data: members },
    { data: disciplines },
    { data: categories },
    { data: memberCategories },
    { data: medicalDocs },
    { data: unpaidObligations },
    { data: logs },
  ] = await Promise.all([
    supabase
      .from("members")
      .select(
        "id, first_name, last_name, email, guardian_email, phone_whatsapp, financial_status"
      )
      .eq("club_id", club.id)
      .eq("status", "active")
      .order("last_name", { ascending: true }),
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
      .from("member_categories")
      .select("member_id, category_id")
      .eq("club_id", club.id),
    supabase
      .from("member_documents")
      .select("member_id, file_path, expires_at")
      .eq("club_id", club.id)
      .eq("doc_type", "apto_medico"),
    canSeeObligations
      ? supabase
          .from("obligations")
          .select(
            "member_id, concept_name, period_year, period_month, due_date, kind, total_amount"
          )
          .eq("club_id", club.id)
          .in("status", ["pending", "overdue"])
          .order("due_date", { ascending: true })
      : Promise.resolve({
          data: [] as Array<{
            member_id: string;
            concept_name: string;
            period_year: number | null;
            period_month: number | null;
            due_date: string;
            kind: "recurrent" | "one_time";
            total_amount: number;
          }>,
        }),
    supabase
      .from("communication_logs")
      .select(
        "id, template_type, subject, recipients_count, omitted_no_email_count, created_at"
      )
      .eq("club_id", club.id)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const catDiscMap = new Map(
    (categories ?? []).map((c) => [c.id, c.discipline_id])
  );
  const catsByMember = new Map<
    string,
    { catIds: string[]; discIds: Set<string> }
  >();
  for (const link of memberCategories ?? []) {
    const entry = catsByMember.get(link.member_id) ?? {
      catIds: [],
      discIds: new Set<string>(),
    };
    entry.catIds.push(link.category_id);
    const dId = catDiscMap.get(link.category_id);
    if (dId) entry.discIds.add(dId);
    catsByMember.set(link.member_id, entry);
  }

  const medByMember = new Map(
    (medicalDocs ?? []).map((d) => [d.member_id, d])
  );

  const debtByMember = new Map<
    string,
    { lines: string[]; total: number }
  >();
  for (const ob of unpaidObligations ?? []) {
    const entry = debtByMember.get(ob.member_id) ?? { lines: [], total: 0 };
    const amt = Number(ob.total_amount);
    entry.lines.push(
      `• ${ob.concept_name} (${formatObligationPeriod(ob)}): ${formatArs(amt)}`
    );
    entry.total += amt;
    debtByMember.set(ob.member_id, entry);
  }

  const memberSnapshots: CommMemberSnapshot[] = (members ?? []).map((m) => {
    const med = medByMember.get(m.id);
    const medComputed = computeDocumentStatus({
      hasFile: Boolean(med?.file_path),
      expiresAt: med?.expires_at ?? null,
      hasExpiration: true,
      alertDays: settings.medical_alert_days,
    });
    const catInfo = catsByMember.get(m.id);
    const debt = debtByMember.get(m.id);

    return {
      id: m.id,
      first_name: m.first_name,
      last_name: m.last_name,
      email: m.email || m.guardian_email || null,
      phone_whatsapp: m.phone_whatsapp,
      financial_status: m.financial_status,
      medical_status: medComputed.status,
      category_ids: catInfo?.catIds ?? [],
      discipline_ids: catInfo ? Array.from(catInfo.discIds) : [],
      unpaid_summary: debt?.lines.join("\n") ?? "",
      total_debt: debt?.total ?? 0,
    };
  });

  const formattedLogs: CommLogRow[] = (logs ?? []).map((l) => ({
    id: l.id,
    template_type: l.template_type,
    subject: l.subject,
    recipients_count: l.recipients_count,
    omitted_no_email_count: l.omitted_no_email_count,
    created_label: formatArDate(l.created_at),
  }));

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

  return (
    <CommunicationsClient
      clubName={club.name}
      clubSlug={club.slug}
      appUrl={appUrl}
      userRole={clubUser.role}
      members={memberSnapshots}
      disciplines={disciplines ?? []}
      categories={categories ?? []}
      logs={formattedLogs}
      initialSegment={segment}
    />
  );
}
