import { requireMemberSession } from "@/lib/auth/session";
import { formatReceiptNumber } from "@/lib/pdf/receipt-pdf";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  PortalFeesClient,
  type PortalReceiptItem,
} from "@/components/portal/portal-fees-client";

interface MemberPortalFeesPageProps {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{
    mp_status?: string;
    collection_status?: string;
    payment?: string;
  }>;
}

const AR_TIMEZONE = "America/Argentina/Buenos_Aires";

function formatArDate(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: AR_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

export default async function MemberPortalFeesPage({
  params,
  searchParams,
}: MemberPortalFeesPageProps) {
  const { clubSlug } = await params;
  const sp = await searchParams;
  const { member, club, settings } = await requireMemberSession(clubSlug);
  const supabase = await createServerSupabaseClient();
  const admin = createAdminSupabaseClient();

  const [
    { data: unpaid },
    { data: receipts },
    { data: receiptItems },
    { data: mpIntegration },
  ] = await Promise.all([
    supabase
      .from("obligations")
      .select("*")
      .eq("club_id", club.id)
      .eq("member_id", member.id)
      .in("status", ["pending", "overdue"])
      .order("due_date", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("receipts")
      .select("*")
      .eq("club_id", club.id)
      .eq("member_id", member.id)
      .eq("status", "confirmed")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("receipt_items")
      .select("receipt_id, concept_name, period_label")
      .eq("club_id", club.id),
    admin
      .from("club_integrations")
      .select("mp_user_id")
      .eq("club_id", club.id)
      .maybeSingle(),
  ]);

  const itemsByReceipt = new Map<string, string[]>();
  for (const item of receiptItems ?? []) {
    const arr = itemsByReceipt.get(item.receipt_id) ?? [];
    arr.push(
      item.period_label
        ? `${item.concept_name} (${item.period_label})`
        : item.concept_name
    );
    itemsByReceipt.set(item.receipt_id, arr);
  }

  const formattedReceipts: PortalReceiptItem[] = (receipts ?? []).map((r) => ({
    id: r.id,
    receipt_number_formatted: formatReceiptNumber(r.receipt_number),
    created_label: formatArDate(r.created_at),
    concepts_summary: (itemsByReceipt.get(r.id) ?? []).join(", ") || "Cuota",
    payment_method: r.payment_method,
    total_amount: Number(r.total_amount),
  }));

  const mpReturnStatus =
    sp.mp_status ?? sp.collection_status ?? sp.payment ?? null;

  return (
    <PortalFeesClient
      clubName={club.name}
      clubContactEmail={club.contact_email}
      clubContactPhone={club.contact_phone}
      isMpConnected={Boolean(mpIntegration?.mp_user_id)}
      onlineSurchargePct={Number(settings.online_payment_surcharge_pct ?? 0)}
      unpaidObligations={(unpaid ?? []).map((o) => ({
        id: o.id,
        fee_concept_id: o.fee_concept_id,
        concept_name: o.concept_name,
        kind: o.kind,
        period_year: o.period_year,
        period_month: o.period_month,
        due_date: o.due_date,
        base_amount: Number(o.base_amount),
        surcharge_amount: Number(o.surcharge_amount),
        total_amount: Number(o.total_amount),
        status: o.status,
        created_at: o.created_at,
      }))}
      receipts={formattedReceipts}
      mpReturnStatus={mpReturnStatus}
    />
  );
}
