"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClubUser } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/client";
import {
  computeDocumentStatus,
  getArgentinaDateString,
  recalculateMemberSemaphore,
} from "@/lib/members/semaphore";
import { parseRequiredDocumentsConfig } from "@/lib/settings-defaults";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { buildMemberAuthEmail } from "@/types/database";

export interface MemberActionResult<T = undefined> {
  ok: boolean;
  message?: string;
  data?: T;
}

const MAX_DOC_BYTES = 10 * 1024 * 1024;
const ALLOWED_DOC_MIMES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const createMemberSchema = z.object({
  first_name: z
    .string()
    .trim()
    .min(2, "Ingresá el nombre del socio.")
    .max(80),
  last_name: z
    .string()
    .trim()
    .min(2, "Ingresá el apellido del socio.")
    .max(80),
  dni: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine(
      (v) => v.length >= 6 && v.length <= 12,
      "Ingresá un DNI válido sin puntos (6 a 12 dígitos)."
    ),
  birth_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de nacimiento inválida.")
    .or(z.literal(""))
    .optional(),
  birth_city: z.string().trim().max(100).optional(),
  nationality: z.string().trim().max(60).optional(),
  email: z
    .string()
    .trim()
    .email("Ingresá un email válido.")
    .or(z.literal(""))
    .optional(),
  phone_whatsapp: z.string().trim().max(30).optional(),
  guardian_name: z.string().trim().max(120).optional(),
  guardian_phone: z.string().trim().max(30).optional(),
  guardian_email: z
    .string()
    .trim()
    .email("Ingresá un email de tutor válido.")
    .or(z.literal(""))
    .optional(),
  notes: z.string().trim().max(500).optional(),
  category_ids: z.array(z.string().uuid()).default([]),
  fee_concept_ids: z.array(z.string().uuid()).default([]),
});

const updateMemberProfileSchema = z.object({
  memberId: z.string().uuid(),
  first_name: z.string().trim().min(2).max(80),
  last_name: z.string().trim().min(2).max(80),
  dni: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v.length >= 6 && v.length <= 12, "DNI inválido."),
  birth_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .or(z.literal(""))
    .optional(),
  birth_city: z.string().trim().max(100).optional(),
  nationality: z.string().trim().max(60).optional(),
  email: z
    .string()
    .trim()
    .email("Email inválido.")
    .or(z.literal(""))
    .optional(),
  phone_whatsapp: z.string().trim().max(30).optional(),
  guardian_name: z.string().trim().max(120).optional(),
  guardian_phone: z.string().trim().max(30).optional(),
  guardian_email: z
    .string()
    .trim()
    .email("Email de tutor inválido.")
    .or(z.literal(""))
    .optional(),
  notes: z.string().trim().max(500).optional(),
});

const deactivateMemberSchema = z.object({
  memberId: z.string().uuid(),
  reason: z.string().trim().max(300).optional(),
});

const updateCategoriesAndFeesSchema = z.object({
  memberId: z.string().uuid(),
  category_ids: z.array(z.string().uuid()),
  fee_concept_ids: z.array(z.string().uuid()),
});

function generateMemberTemporaryPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(8);
  let out = "Gx";
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function getAppBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

function revalidateMemberPaths(memberId?: string) {
  revalidatePath("/admin");
  revalidatePath("/admin/socios");
  revalidatePath("/admin/delegado");
  if (memberId) {
    revalidatePath(`/admin/socios/${memberId}`);
  }
}

/**
 * Alta de Socio con generación de credenciales Auth multi-tenant (HU-03, CB-06, CB-07).
 * Solo roles `admin` y `secretary`.
 */
export async function createMemberAction(
  input: z.input<typeof createMemberSchema>
): Promise<
  MemberActionResult<{
    memberId: string;
    memberNumber: number;
    fullName: string;
    dni: string;
    email: string | null;
    temporaryPassword: string;
    portalLoginUrl: string;
    emailSent: boolean;
    emailSimulated: boolean;
  }>
> {
  const { club } = await requireClubUser(["admin", "secretary"]);
  const parsed = createMemberSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revisá los datos del socio.",
    };
  }

  const d = parsed.data;
  const admin = createAdminSupabaseClient();

  // 1. Verificar DNI único dentro del club (CB-07 permite mismo DNI en clubes distintos)
  const { data: existingDni } = await admin
    .from("members")
    .select("id")
    .eq("club_id", club.id)
    .eq("dni", d.dni)
    .maybeSingle();

  if (existingDni) {
    return {
      ok: false,
      message: `Ya existe un socio con DNI ${d.dni} en ${club.name}.`,
    };
  }

  // 2. Crear cuenta en Supabase Auth usando email técnico `{dni}@{clubSlug}.member.grex.local`
  const tempPassword = generateMemberTemporaryPassword();
  const technicalEmail = buildMemberAuthEmail(d.dni, club.slug);
  let authUserId: string | null = null;

  const { data: authCreated, error: authErr } =
    await admin.auth.admin.createUser({
      email: technicalEmail,
      password: tempPassword,
      email_confirm: true,
      user_metadata: {
        club_id: club.id,
        dni: d.dni,
        full_name: `${d.first_name} ${d.last_name}`,
      },
    });

  if (authCreated?.user) {
    authUserId = authCreated.user.id;
  } else if (
    authErr &&
    /already been registered|already exists/i.test(authErr.message)
  ) {
    const { data: list } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    const matched = list?.users?.find(
      (u) => u.email?.toLowerCase() === technicalEmail.toLowerCase()
    );
    if (matched) {
      await admin.auth.admin.updateUserById(matched.id, {
        password: tempPassword,
      });
      authUserId = matched.id;
    }
  } else {
    return {
      ok: false,
      message: `No pudimos crear el acceso del socio: ${authErr?.message ?? "Error Auth"}`,
    };
  }

  const cleanPhone = d.phone_whatsapp?.replace(/\D/g, "") || null;
  const cleanEmail = d.email?.trim().toLowerCase() || null;

  // 3. Insertar registro en `members` (member_number correlativo vía trigger FOR UPDATE)
  const { data: createdMember, error: insertError } = await admin
    .from("members")
    .insert({
      club_id: club.id,
      dni: d.dni,
      first_name: d.first_name,
      last_name: d.last_name,
      birth_date: d.birth_date || null,
      birth_city: d.birth_city || null,
      nationality: d.nationality || "Argentina",
      email: cleanEmail,
      phone_whatsapp: cleanPhone,
      guardian_name: d.guardian_name || null,
      guardian_phone: d.guardian_phone?.replace(/\D/g, "") || null,
      guardian_email: d.guardian_email?.trim().toLowerCase() || null,
      notes: d.notes || null,
      auth_user_id: authUserId,
      must_change_password: true,
      status: "active",
    })
    .select("*")
    .single();

  if (insertError || !createdMember) {
    return {
      ok: false,
      message: `No pudimos guardar el socio: ${insertError?.message ?? "Error interno"}`,
    };
  }

  // 4. Asignar categorías iniciales
  if (d.category_ids.length > 0) {
    await admin.from("member_categories").insert(
      d.category_ids.map((category_id) => ({
        club_id: club.id,
        member_id: createdMember.id,
        category_id,
      }))
    );
  }

  // 5. Asignar cuotas recurrentes iniciales
  if (d.fee_concept_ids.length > 0) {
    await admin.from("member_fees").insert(
      d.fee_concept_ids.map((fee_concept_id) => ({
        club_id: club.id,
        member_id: createdMember.id,
        fee_concept_id,
        is_active: true,
      }))
    );
  }

  // 6. Recalcular semáforo inicial del socio
  await recalculateMemberSemaphore(club.id, createdMember.id);

  // 7. Disparar correo de bienvenida con credenciales (si tiene email cargado — CB-06)
  const portalLoginUrl = `${getAppBaseUrl()}/c/${club.slug}/login`;
  let emailSent = false;
  let emailSimulated = false;

  const targetEmail =
    cleanEmail || d.guardian_email?.trim().toLowerCase() || null;

  if (targetEmail) {
    const mailRes = await sendEmail({
      to: targetEmail,
      subject: `¡Bienvenido a ${club.name}! Tu Carnet Digital ya está listo`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.5; color: #0f172a;">
          <h2>¡Hola ${d.first_name}!</h2>
          <p>Te damos la bienvenida al Portal del Socio de <strong>${club.name}</strong> (Socio N° #${createdMember.member_number}).</p>
          <p>Desde tu celular podés exhibir tu Carnet Digital, consultar tu estado de cuenta y descargar recibos:</p>
          <div style="background: #f1f5f9; padding: 14px 18px; border-radius: 8px; margin: 16px 0;">
            <p style="margin: 4px 0;"><strong>Usuario (DNI):</strong> ${d.dni}</p>
            <p style="margin: 4px 0;"><strong>Contraseña temporal:</strong> <code>${tempPassword}</code></p>
          </div>
          <p><a href="${portalLoginUrl}" style="color: #0f766e; font-weight: 600;">Ingresar a mi Portal del Socio</a></p>
          <p style="font-size: 12px; color: #64748b;">Al ingresar por primera vez, podés personalizar tu contraseña desde la sección Mi Perfil.</p>
        </div>
      `,
    });
    emailSent = mailRes.success;
    emailSimulated = Boolean(mailRes.simulated);
  }

  revalidateMemberPaths(createdMember.id);

  return {
    ok: true,
    message: `Socio ${d.last_name}, ${d.first_name} (#${createdMember.member_number}) creado correctamente.`,
    data: {
      memberId: createdMember.id,
      memberNumber: createdMember.member_number,
      fullName: `${d.first_name} ${d.last_name}`,
      dni: d.dni,
      email: targetEmail,
      temporaryPassword: tempPassword,
      portalLoginUrl,
      emailSent,
      emailSimulated,
    },
  };
}

/**
 * Actualiza los datos personales y de contacto del socio (`A-05` Tab 4).
 * Solo roles `admin` y `secretary`.
 */
export async function updateMemberProfileAction(
  input: z.input<typeof updateMemberProfileSchema>
): Promise<MemberActionResult> {
  const { club } = await requireClubUser(["admin", "secretary"]);
  const parsed = updateMemberProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revisá los datos ingresados.",
    };
  }

  const d = parsed.data;
  const admin = createAdminSupabaseClient();

  const { data: current } = await admin
    .from("members")
    .select("id, dni, auth_user_id")
    .eq("club_id", club.id)
    .eq("id", d.memberId)
    .maybeSingle();

  if (!current) {
    return { ok: false, message: "No encontramos al socio." };
  }

  // Si cambió el DNI, actualizar también el email técnico en Supabase Auth
  if (current.dni !== d.dni && current.auth_user_id) {
    const newTechnicalEmail = buildMemberAuthEmail(d.dni, club.slug);
    const { error: authUpdateErr } = await admin.auth.admin.updateUserById(
      current.auth_user_id,
      { email: newTechnicalEmail, email_confirm: true }
    );
    if (authUpdateErr) {
      return {
        ok: false,
        message: "No pudimos actualizar el DNI de acceso del socio.",
      };
    }
  }

  const { error } = await admin
    .from("members")
    .update({
      first_name: d.first_name,
      last_name: d.last_name,
      dni: d.dni,
      birth_date: d.birth_date || null,
      birth_city: d.birth_city || null,
      nationality: d.nationality || "Argentina",
      email: d.email?.trim().toLowerCase() || null,
      phone_whatsapp: d.phone_whatsapp?.replace(/\D/g, "") || null,
      guardian_name: d.guardian_name || null,
      guardian_phone: d.guardian_phone?.replace(/\D/g, "") || null,
      guardian_email: d.guardian_email?.trim().toLowerCase() || null,
      notes: d.notes || null,
    })
    .eq("club_id", club.id)
    .eq("id", d.memberId);

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        message: `El DNI ${d.dni} ya pertenece a otro socio del club.`,
      };
    }
    return { ok: false, message: "No pudimos guardar los datos personales." };
  }

  revalidateMemberPaths(d.memberId);
  return { ok: true, message: "Datos personales actualizados." };
}

/**
 * Blanqueo de contraseña del socio desde la ficha (HU-04).
 * Solo `admin` y `secretary`. Muestra clave temporal por única vez y envía email si existe.
 */
export async function resetMemberPasswordAction(
  memberId: string
): Promise<
  MemberActionResult<{
    temporaryPassword: string;
    emailSentTo: string | null;
    portalLoginUrl: string;
  }>
> {
  const { club } = await requireClubUser(["admin", "secretary"]);
  const admin = createAdminSupabaseClient();

  const { data: member } = await admin
    .from("members")
    .select("id, first_name, last_name, dni, email, guardian_email, auth_user_id")
    .eq("club_id", club.id)
    .eq("id", memberId)
    .maybeSingle();

  if (!member) {
    return { ok: false, message: "No encontramos al socio." };
  }

  const tempPassword = generateMemberTemporaryPassword();
  const technicalEmail = buildMemberAuthEmail(member.dni, club.slug);

  if (member.auth_user_id) {
    const { error } = await admin.auth.admin.updateUserById(
      member.auth_user_id,
      { password: tempPassword }
    );
    if (error) {
      return {
        ok: false,
        message: `No pudimos blanquear la contraseña: ${error.message}`,
      };
    }
  } else {
    const { data: created, error } = await admin.auth.admin.createUser({
      email: technicalEmail,
      password: tempPassword,
      email_confirm: true,
    });
    if (error || !created.user) {
      return {
        ok: false,
        message: "No pudimos crear la cuenta de acceso para el socio.",
      };
    }
    await admin
      .from("members")
      .update({ auth_user_id: created.user.id })
      .eq("club_id", club.id)
      .eq("id", member.id);
  }

  await admin
    .from("members")
    .update({ must_change_password: true })
    .eq("club_id", club.id)
    .eq("id", member.id);

  const portalLoginUrl = `${getAppBaseUrl()}/c/${club.slug}/login`;
  const targetEmail = member.email || member.guardian_email || null;

  if (targetEmail) {
    await sendEmail({
      to: targetEmail,
      subject: `${club.name} — Nueva contraseña temporal para tu Portal`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.5; color: #0f172a;">
          <h2>Hola ${member.first_name},</h2>
          <p>Desde secretaría de <strong>${club.name}</strong> se generó una nueva contraseña temporal para tu acceso:</p>
          <p style="font-size: 18px; font-weight: bold; background: #f1f5f9; padding: 12px 16px; border-radius: 8px; display: inline-block;">
            ${tempPassword}
          </p>
          <p><strong>DNI:</strong> ${member.dni}</p>
          <p><a href="${portalLoginUrl}" style="color: #0f766e; font-weight: 600;">Ingresar a mi Portal</a></p>
        </div>
      `,
    });
  }

  const msg = targetEmail
    ? `Se generó una nueva contraseña temporal para ${member.first_name} y se envió a ${targetEmail}.`
    : `Se generó una nueva contraseña temporal para ${member.first_name}. Como no tiene email cargado, entregásela manualmente.`;

  revalidateMemberPaths(member.id);
  return {
    ok: true,
    message: msg,
    data: {
      temporaryPassword: tempPassword,
      emailSentTo: targetEmail,
      portalLoginUrl,
    },
  };
}

/**
 * Baja administrativa/voluntaria de socio (`Activo` -> `Inactivo / Baja`, CB-03).
 * Aplica `club_settings.on_leave_fee_policy`:
 * - `keep_exigible`: mantiene cuotas emitidas exigibles.
 * - `void_not_overdue`: anula obligaciones `pending` no vencidas del mes en curso;
 *   las cuotas `overdue` (vencidas) SIEMPRE permanecen exigibles.
 */
export async function deactivateMemberAction(
  input: z.input<typeof deactivateMemberSchema>
): Promise<MemberActionResult<{ voidedCurrentMonthCount: number }>> {
  const { club, settings } = await requireClubUser(["admin", "secretary"]);
  const parsed = deactivateMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Datos inválidos." };
  }

  const admin = createAdminSupabaseClient();
  const { memberId, reason } = parsed.data;
  const nowIso = new Date().toISOString();

  const { error } = await admin
    .from("members")
    .update({
      status: "inactive",
      deactivated_at: nowIso,
      deactivation_reason: reason || null,
    })
    .eq("club_id", club.id)
    .eq("id", memberId);

  if (error) {
    return { ok: false, message: "No pudimos dar de baja al socio." };
  }

  let voidedCurrentMonthCount = 0;
  if (settings.on_leave_fee_policy === "void_not_overdue") {
    const todayAr = getArgentinaDateString();
    const [year, month] = todayAr.split("-").map(Number);

    const { data: toVoid } = await admin
      .from("obligations")
      .select("id")
      .eq("club_id", club.id)
      .eq("member_id", memberId)
      .eq("status", "pending")
      .eq("period_year", year)
      .eq("period_month", month)
      .gte("due_date", todayAr);

    if (toVoid && toVoid.length > 0) {
      await admin
        .from("obligations")
        .update({
          status: "voided",
          voided_at: nowIso,
          voided_reason: "Baja de socio dentro del mes en curso (regla del club)",
        })
        .in(
          "id",
          toVoid.map((o) => o.id)
        );
      voidedCurrentMonthCount = toVoid.length;
    }
  }

  await recalculateMemberSemaphore(club.id, memberId);
  revalidateMemberPaths(memberId);

  return {
    ok: true,
    message:
      voidedCurrentMonthCount > 0
        ? `Socio dado de baja. Se anularon ${voidedCurrentMonthCount} cuota(s) no vencidas del mes en curso según la configuración del club.`
        : "Socio dado de baja. No se le generarán nuevas cuotas a partir del próximo mes y su historial se conserva intacto.",
    data: { voidedCurrentMonthCount },
  };
}

/**
 * Reincorporación de socio (`Inactivo / Baja` -> `Activo`).
 * Conserva historial sin generar cuotas retroactivas.
 */
export async function reactivateMemberAction(
  memberId: string
): Promise<MemberActionResult> {
  const { club } = await requireClubUser(["admin", "secretary"]);
  const admin = createAdminSupabaseClient();

  const { error } = await admin
    .from("members")
    .update({
      status: "active",
      deactivated_at: null,
      deactivation_reason: null,
    })
    .eq("club_id", club.id)
    .eq("id", memberId);

  if (error) {
    return { ok: false, message: "No pudimos reincorporar al socio." };
  }

  await recalculateMemberSemaphore(club.id, memberId);
  revalidateMemberPaths(memberId);

  return {
    ok: true,
    message: "Socio reincorporado a estado Activo.",
  };
}

/**
 * Actualiza las Disciplinas/Categorías y Cuotas Recurrentes asignadas a un socio
 * (`A-05` Tab 3). Regla CB-01: NO prorratea ni modifica cuotas ya emitidas.
 */
export async function updateMemberCategoriesAndFeesAction(
  input: z.input<typeof updateCategoriesAndFeesSchema>
): Promise<MemberActionResult> {
  const { club } = await requireClubUser(["admin", "secretary"]);
  const parsed = updateCategoriesAndFeesSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Selección de categorías o cuotas inválida." };
  }

  const { memberId, category_ids, fee_concept_ids } = parsed.data;
  const admin = createAdminSupabaseClient();

  // 1. Sincronizar `member_categories`
  await admin
    .from("member_categories")
    .delete()
    .eq("club_id", club.id)
    .eq("member_id", memberId);

  if (category_ids.length > 0) {
    const uniqueCats = Array.from(new Set(category_ids));
    await admin.from("member_categories").insert(
      uniqueCats.map((category_id) => ({
        club_id: club.id,
        member_id: memberId,
        category_id,
      }))
    );
  }

  // 2. Sincronizar `member_fees` (preservando historial: desactiva las removidas, activa o inserta las seleccionadas)
  const { data: currentFees } = await admin
    .from("member_fees")
    .select("id, fee_concept_id, is_active")
    .eq("club_id", club.id)
    .eq("member_id", memberId);

  const selectedFeeSet = new Set(fee_concept_ids);
  const existingByConcept = new Map(
    (currentFees ?? []).map((f) => [f.fee_concept_id, f])
  );
  const todayAr = getArgentinaDateString();

  // Desactivar las que ya no están tildadas
  for (const existing of currentFees ?? []) {
    if (existing.is_active && !selectedFeeSet.has(existing.fee_concept_id)) {
      await admin
        .from("member_fees")
        .update({ is_active: false, ends_at: todayAr })
        .eq("id", existing.id);
    }
  }

  // Reactivar o insertar las seleccionadas
  for (const feeConceptId of selectedFeeSet) {
    const existing = existingByConcept.get(feeConceptId);
    if (existing) {
      if (!existing.is_active) {
        await admin
          .from("member_fees")
          .update({ is_active: true, ends_at: null })
          .eq("id", existing.id);
      }
    } else {
      await admin.from("member_fees").insert({
        club_id: club.id,
        member_id: memberId,
        fee_concept_id: feeConceptId,
        is_active: true,
        starts_at: todayAr,
      });
    }
  }

  revalidateMemberPaths(memberId);
  return {
    ok: true,
    message:
      "Disciplinas y cuotas actualizadas. Impactarán automáticamente en la próxima emisión sin alterar cuotas ya generadas.",
  };
}

/**
 * Sube o actualiza un documento del Legajo Digital del socio (`A-05` Tab 2, HU-05).
 * Almacena en el bucket privado `member-docs` bajo `{club_id}/{member_id}/{doc_type}_{ts}.{ext}`
 * y recalcula el semáforo al instante.
 */
export async function uploadMemberDocumentAction(
  formData: FormData
): Promise<MemberActionResult> {
  const { user, club, settings } = await requireClubUser([
    "admin",
    "secretary",
  ]);

  const memberId = String(formData.get("memberId") ?? "").trim();
  const docType = String(formData.get("docType") ?? "").trim();
  const expiresAtRaw = String(formData.get("expiresAt") ?? "").trim();
  const file = formData.get("file");

  if (!memberId || !docType) {
    return { ok: false, message: "Faltan datos del socio o tipo de documento." };
  }

  const docsConfig = parseRequiredDocumentsConfig(
    settings.required_documents_config
  );
  const docCfg = docsConfig[docType];
  if (!docCfg) {
    return { ok: false, message: "Tipo de documento no configurado en el club." };
  }

  const expiresAt =
    docCfg.has_expiration && /^\d{4}-\d{2}-\d{2}$/.test(expiresAtRaw)
      ? expiresAtRaw
      : null;

  if (docCfg.has_expiration && !expiresAt) {
    return {
      ok: false,
      message: `Indicá la fecha de vencimiento para ${docCfg.label}.`,
    };
  }

  const admin = createAdminSupabaseClient();

  const { data: existingDoc } = await admin
    .from("member_documents")
    .select("id, file_path")
    .eq("club_id", club.id)
    .eq("member_id", memberId)
    .eq("doc_type", docType)
    .maybeSingle();

  let filePath: string | null = existingDoc?.file_path ?? null;

  if (file instanceof File && file.size > 0) {
    const ext = ALLOWED_DOC_MIMES[file.type];
    if (!ext) {
      return {
        ok: false,
        message: "Formato no permitido. Subí PNG, JPG, WEBP o PDF.",
      };
    }
    if (file.size > MAX_DOC_BYTES) {
      return {
        ok: false,
        message: "El archivo supera el tamaño máximo permitido (10 MB).",
      };
    }

    const storagePath = `${club.id}/${memberId}/${docType}_${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await admin.storage
      .from("member-docs")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      return {
        ok: false,
        message: `Error al subir el archivo: ${uploadError.message}`,
      };
    }
    filePath = storagePath;
  }

  if (!filePath && !expiresAt) {
    return {
      ok: false,
      message: "Seleccioná un archivo para cargar en el legajo.",
    };
  }

  const { status } = computeDocumentStatus({
    hasFile: Boolean(filePath),
    expiresAt,
    hasExpiration: docCfg.has_expiration,
    alertDays: settings.medical_alert_days,
  });

  const { error: upsertErr } = await admin.from("member_documents").upsert(
    {
      club_id: club.id,
      member_id: memberId,
      doc_type: docType,
      file_path: filePath,
      expires_at: expiresAt,
      status,
      uploaded_by: user.id,
    },
    { onConflict: "club_id,member_id,doc_type" }
  );

  if (upsertErr) {
    return {
      ok: false,
      message: `No pudimos guardar el documento: ${upsertErr.message}`,
    };
  }

  await recalculateMemberSemaphore(club.id, memberId);
  revalidateMemberPaths(memberId);

  return {
    ok: true,
    message: `${docCfg.label} actualizado correctamente. El semáforo se recalculó al instante.`,
  };
}
