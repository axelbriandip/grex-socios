"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canUserCollect, requireClubUser } from "@/lib/auth/session";
import {
  runDailyOverdueAndStatusCheck,
  runMonthlyEmissionForClub,
} from "@/lib/billing/engine";
import {
  getArgentinaDateString,
  recalculateMemberSemaphore,
} from "@/lib/members/semaphore";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

type ObligationInsert = Database["public"]["Tables"]["obligations"]["Insert"];

export interface BillingActionResult<T = undefined> {
  ok: boolean;
  message?: string;
  data?: T;
}

const oneTimeObligationSchema = z
  .object({
    scope: z.enum(["single", "all_active", "discipline", "category"]),
    memberId: z.string().uuid().optional(),
    disciplineId: z.string().uuid().optional(),
    categoryId: z.string().uuid().optional(),
    conceptName: z
      .string()
      .trim()
      .min(2, "Ingresá el nombre del concepto.")
      .max(120),
    baseAmount: z.coerce
      .number()
      .positive("El monto debe ser mayor a $0."),
    dueDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Seleccioná una fecha de vencimiento válida."),
    notes: z.string().trim().max(300).optional(),
  })
  .refine(
    (d) =>
      (d.scope === "single" && Boolean(d.memberId)) ||
      (d.scope === "discipline" && Boolean(d.disciplineId)) ||
      (d.scope === "category" && Boolean(d.categoryId)) ||
      d.scope === "all_active",
    {
      message: "Seleccioná el destinatario correspondiente para el pago único.",
    }
  );

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Crea un Pago Único (`kind = 'one_time'`) para un socio puntual (desde A-05)
 * o por lote (para todos los socios activos, una disciplina o una categoría desde A-06).
 */
export async function createOneTimeObligationAction(
  input: z.input<typeof oneTimeObligationSchema>
): Promise<BillingActionResult<{ createdCount: number }>> {
  const { club, clubUser, settings } = await requireClubUser([
    "admin",
    "treasurer",
    "secretary",
  ]);

  if (!canUserCollect(clubUser.role, settings)) {
    return {
      ok: false,
      message: "Tu rol no tiene permisos para asignar obligaciones de pago.",
    };
  }

  const parsed = oneTimeObligationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revisá los datos del pago único.",
    };
  }

  const admin = createAdminSupabaseClient();
  const todayIso = getArgentinaDateString();
  const { scope, memberId, disciplineId, categoryId, conceptName, dueDate, notes } =
    parsed.data;
  const amount = round2(parsed.data.baseAmount);

  let targetMemberIds: string[] = [];

  if (scope === "single" && memberId) {
    const { data: member } = await admin
      .from("members")
      .select("id")
      .eq("club_id", club.id)
      .eq("id", memberId)
      .maybeSingle();

    if (!member) {
      return { ok: false, message: "No encontramos el socio seleccionado." };
    }
    targetMemberIds = [member.id];
  } else if (scope === "all_active") {
    const { data: members } = await admin
      .from("members")
      .select("id")
      .eq("club_id", club.id)
      .eq("status", "active");

    targetMemberIds = (members ?? []).map((m) => m.id);
  } else if (scope === "category" && categoryId) {
    const { data: links } = await admin
      .from("member_categories")
      .select("member_id")
      .eq("club_id", club.id)
      .eq("category_id", categoryId);

    const candidateIds = Array.from(
      new Set((links ?? []).map((l) => l.member_id))
    );
    if (candidateIds.length > 0) {
      const { data: activeMembers } = await admin
        .from("members")
        .select("id")
        .eq("club_id", club.id)
        .eq("status", "active")
        .in("id", candidateIds);
      targetMemberIds = (activeMembers ?? []).map((m) => m.id);
    }
  } else if (scope === "discipline" && disciplineId) {
    const { data: cats } = await admin
      .from("categories")
      .select("id")
      .eq("club_id", club.id)
      .eq("discipline_id", disciplineId);

    const catIds = (cats ?? []).map((c) => c.id);
    if (catIds.length > 0) {
      const { data: links } = await admin
        .from("member_categories")
        .select("member_id")
        .eq("club_id", club.id)
        .in("category_id", catIds);

      const candidateIds = Array.from(
        new Set((links ?? []).map((l) => l.member_id))
      );
      if (candidateIds.length > 0) {
        const { data: activeMembers } = await admin
          .from("members")
          .select("id")
          .eq("club_id", club.id)
          .eq("status", "active")
          .in("id", candidateIds);
        targetMemberIds = (activeMembers ?? []).map((m) => m.id);
      }
    }
  }

  if (targetMemberIds.length === 0) {
    return {
      ok: false,
      message:
        "No hay socios activos que coincidan con el alcance seleccionado.",
    };
  }

  const isAlreadyOverdue = dueDate < todayIso;
  const rows: ObligationInsert[] = targetMemberIds.map((mId) => ({
    club_id: club.id,
    member_id: mId,
    fee_concept_id: null,
    concept_name: conceptName,
    kind: "one_time",
    period_year: Number(dueDate.slice(0, 4)),
    period_month: Number(dueDate.slice(5, 7)),
    issue_date: todayIso,
    due_date: dueDate,
    base_amount: amount,
    surcharge_amount: 0,
    total_amount: amount,
    status: isAlreadyOverdue ? "overdue" : "pending",
    notes: notes || null,
  }));

  const { error } = await admin.from("obligations").insert(rows);
  if (error) {
    return {
      ok: false,
      message: `No pudimos asignar el pago único: ${error.message}`,
    };
  }

  for (const mId of targetMemberIds) {
    await recalculateMemberSemaphore(club.id, mId);
  }

  revalidatePath("/admin/caja");
  revalidatePath("/admin/socios");
  if (memberId) {
    revalidatePath(`/admin/socios/${memberId}`);
  }

  return {
    ok: true,
    message:
      targetMemberIds.length === 1
        ? `Pago único "${conceptName}" asignado correctamente.`
        : `Pago único "${conceptName}" asignado a ${targetMemberIds.length} socios activos.`,
    data: { createdCount: targetMemberIds.length },
  };
}

/**
 * Trigger manual (SOLO `admin`) desde A-06 para emitir cuotas del mes en curso
 * y ejecutar el chequeo de mora/documentos/semáforos del club actual en 1 clic.
 */
export async function triggerManualBillingCycleAction(): Promise<
  BillingActionResult<{
    emittedCount: number;
    skippedCount: number;
    markedOverdueCount: number;
    surchargesAppliedCount: number;
    membersRecalculatedCount: number;
  }>
> {
  const { club } = await requireClubUser(["admin"]);
  const now = new Date();

  try {
    const emission = await runMonthlyEmissionForClub(club.id, now);
    const overdue = await runDailyOverdueAndStatusCheck(club.id, now);

    revalidatePath("/admin");
    revalidatePath("/admin/caja");
    revalidatePath("/admin/socios");

    return {
      ok: true,
      message: `Ciclo ejecutado: ${emission.createdCount} cuota(s) emitida(s), ${overdue.markedOverdueCount} vencida(s), ${overdue.membersRecalculatedCount} semáforo(s) actualizado(s).`,
      data: {
        emittedCount: emission.createdCount,
        skippedCount: emission.skippedCount,
        markedOverdueCount: overdue.markedOverdueCount,
        surchargesAppliedCount: overdue.surchargesAppliedCount,
        membersRecalculatedCount: overdue.membersRecalculatedCount,
      },
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "No pudimos ejecutar el ciclo de emisión y mora.",
    };
  }
}
