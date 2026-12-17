import { redirect } from "next/navigation";
import { canUserCollect, requireClubUser } from "@/lib/auth/session";
import { getArgentinaDateString } from "@/lib/members/semaphore";
import { formatReceiptNumber } from "@/lib/pdf/receipt-pdf";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  CashboxClient,
  type CashboxReceiptRow,
} from "@/components/billing/cashbox-client";

const AR_TIMEZONE = "America/Argentina/Buenos_Aires";

function formatArDateTime(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: AR_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export default async function AdminCashboxPage() {
  const { club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);

  if (!canUserCollect(clubUser.role, settings)) {
    redirect("/admin?error=forbidden");
  }

  const supabase = await createServerSupabaseClient();
  const todayAr = getArgentinaDateString();
  const firstDayOfMonthAr = `${todayAr.slice(0, 7)}-01`;

  const [
    { data: receipts },
    { data: receiptItems },
    { data: members },
    { data: staff },
    { data: disciplines },
    { data: categories },
  ] = await Promise.all([
    supabase
      .from("receipts")
      .select("*")
      .eq("club_id", club.id)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("receipt_items")
      .select("receipt_id, concept_name, period_label")
      .eq("club_id", club.id),
    supabase
      .from("members")
      .select("id, first_name, last_name, dni")
      .eq("club_id", club.id),
    supabase
      .from("users_club")
      .select("auth_user_id, full_name")
      .eq("club_id", club.id),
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
  ]);

  const memberMap = new Map(
    (members ?? []).map((m) => [
      m.id,
      { name: `${m.last_name}, ${m.first_name}`, dni: m.dni },
    ])
  );
  const staffMap = new Map(
    (staff ?? []).map((s) => [s.auth_user_id, s.full_name])
  );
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

  const rows: CashboxReceiptRow[] = (receipts ?? []).map((r) => {
    const memberInfo = memberMap.get(r.member_id);
    const concepts = itemsByReceipt.get(r.id) ?? [];
    const collectorName = r.collected_by_user_id
      ? (staffMap.get(r.collected_by_user_id) ?? "Usuario del club")
      : "Online (Mercado Pago)";

    return {
      id: r.id,
      receipt_number: r.receipt_number,
      receipt_number_formatted: formatReceiptNumber(r.receipt_number),
      created_at: r.created_at,
      created_date_ar: getArgentinaDateString(new Date(r.created_at)),
      created_datetime_label: formatArDateTime(r.created_at),
      member_id: r.member_id,
      member_name: memberInfo?.name ?? "Socio",
      member_dni: memberInfo?.dni ?? "-",
      concepts_summary: concepts.join(", ") || "Cuota",
      payment_method: r.payment_method,
      payment_reference: r.payment_reference,
      total_amount: Number(r.total_amount),
      status: r.status,
      collector_name: collectorName,
      voided_reason: r.voided_reason,
    };
  });

  return (
    <CashboxClient
      receipts={rows}
      isAdmin={clubUser.role === "admin"}
      disciplines={disciplines ?? []}
      categories={categories ?? []}
      defaultFromDate={firstDayOfMonthAr}
      defaultToDate={todayAr}
    />
  );
}
