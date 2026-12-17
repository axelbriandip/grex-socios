"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireClubUser } from "@/lib/auth/session";
import { runFounderSettlementsCheck } from "@/lib/billing/engine";
import { sendEmail } from "@/lib/email/client";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { parseRequiredDocumentsConfig } from "@/lib/settings-defaults";
import type { Database, Json } from "@/types/database";

export interface ConfigActionResult<T = undefined> {
  ok: boolean;
  message?: string;
  data?: T;
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_MIMES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const institutionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "El nombre del club debe tener al menos 2 caracteres.")
    .max(120),
  primary_color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Ingresá un color hexadecimal válido (ej. #0F766E)."),
  contact_email: z
    .string()
    .trim()
    .email("Ingresá un email de contacto válido.")
    .or(z.literal(""))
    .optional(),
  contact_phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(200).optional(),
});

const disciplineCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Ingresá el nombre de la disciplina.")
    .max(80),
});

const disciplineUpdateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(80).optional(),
  is_active: z.boolean().optional(),
});

const categoryCreateSchema = z.object({
  discipline_id: z.string().uuid("Seleccioná una disciplina válida."),
  name: z
    .string()
    .trim()
    .min(1, "Ingresá el nombre de la categoría.")
    .max(80),
});

const categoryUpdateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80).optional(),
  is_active: z.boolean().optional(),
});

const feeConceptSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Ingresá el nombre del concepto de cuota.")
      .max(100),
    periodicity: z.enum(["monthly", "semiannual", "annual", "one_time"]),
    base_amount: z.coerce
      .number()
      .min(0, "El monto base no puede ser negativo."),
    discipline_id: z.string().uuid().nullable().optional(),
    category_id: z.string().uuid().nullable().optional(),
    fixed_start_date: z.string().trim().nullable().optional(),
    fixed_due_date: z.string().trim().nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.periodicity === "semiannual" || data.periodicity === "annual") {
        return Boolean(data.fixed_start_date && data.fixed_due_date);
      }
      return true;
    },
    {
      message:
        "Para cuotas semestrales o anuales debés definir fecha de inicio y vencimiento fija.",
      path: ["fixed_due_date"],
    }
  );

const feeConceptUpdateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(100).optional(),
  periodicity: z.enum(["monthly", "semiannual", "annual", "one_time"]).optional(),
  base_amount: z.coerce.number().min(0).optional(),
  discipline_id: z.string().uuid().nullable().optional(),
  category_id: z.string().uuid().nullable().optional(),
  fixed_start_date: z.string().trim().nullable().optional(),
  fixed_due_date: z.string().trim().nullable().optional(),
  is_active: z.boolean().optional(),
});

const billingRulesSchema = z
  .object({
    emission_day: z.coerce.number().int().min(1).max(28),
    due_day: z.coerce.number().int().min(1).max(28),
    late_fee_type: z.enum(["none", "percentage", "fixed_amount"]),
    late_fee_value: z.coerce.number().min(0),
    days_to_moroso: z.coerce.number().int().min(1).max(90),
    days_to_suspended: z.coerce
      .number()
      .int()
      .min(15)
      .max(365)
      .nullable(),
    on_leave_fee_policy: z.enum(["keep_exigible", "void_not_overdue"]),
  })
  .refine((data) => data.due_day >= data.emission_day, {
    message:
      "El día de vencimiento debe ser igual o posterior al día de emisión.",
    path: ["due_day"],
  });

const onlineSurchargeSchema = z.object({
  online_payment_surcharge_pct: z.coerce
    .number()
    .min(0, "El recargo online no puede ser negativo.")
    .max(100, "El recargo online no puede superar el 100%."),
});

const requiredDocItemSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "El nombre del documento es obligatorio.")
    .max(80, "El nombre del documento no puede superar 80 caracteres."),
  enabled: z.boolean(),
  has_expiration: z.boolean(),
});

const documentsAndSemaphoreSchema = z.object({
  medical_alert_days: z.coerce.number().int().min(5).max(90),
  required_documents_config: z.record(
    z
      .string()
      .regex(
        /^[a-z0-9_]+$/,
        "El código interno del documento debe ser snake_case alfanumérico."
      ),
    requiredDocItemSchema
  ),
  semaphore_rules: z.object({
    red: z.object({
      min_overdue_obligations: z.coerce.number().int().min(1).max(24),
      critical_docs_expired_or_missing: z.array(z.string()),
      suspended_triggers_red: z.boolean(),
      inactive_triggers_red: z.boolean(),
    }),
    yellow: z.object({
      warn_docs_expiring_soon: z.array(z.string()),
      warn_docs_missing: z.array(z.string()),
      pending_obligation_triggers_yellow: z.boolean(),
    }),
  }),
});

const createStaffSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Ingresá el nombre completo del integrante.")
    .max(120),
  email: z.string().trim().email("Ingresá un email válido."),
  role: z.enum(["admin", "treasurer", "secretary", "delegate"]),
  assigned_category_ids: z.array(z.string().uuid()).default([]),
});

const updateStaffSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(["admin", "treasurer", "secretary", "delegate"]),
  assigned_category_ids: z.array(z.string().uuid()).default([]),
  is_active: z.boolean(),
});

function generateStaffTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(10);
  let out = "Grx!";
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function revalidateConfig() {
  revalidatePath("/admin/configuracion");
  revalidatePath("/admin", "layout");
}

// ----------------------------------------------------------------------------
// PESTAÑA 1: INSTITUCIÓN Y LOGO
// ----------------------------------------------------------------------------

export async function updateClubInstitutionAction(
  input: z.input<typeof institutionSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = institutionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Revisá los datos del club.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("clubs")
    .update({
      name: parsed.data.name,
      primary_color: parsed.data.primary_color.toUpperCase(),
      contact_email: parsed.data.contact_email || null,
      contact_phone: parsed.data.contact_phone || null,
      address: parsed.data.address || null,
    })
    .eq("id", club.id);

  if (error) {
    return {
      ok: false,
      message: "No pudimos guardar los datos institucionales.",
    };
  }

  revalidateConfig();
  return { ok: true, message: "Datos institucionales actualizados." };
}

export async function uploadClubLogoAction(
  formData: FormData
): Promise<ConfigActionResult<{ logoUrl: string }>> {
  const { club } = await requireClubUser(["admin"]);
  const file = formData.get("logo");

  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Seleccioná un archivo de imagen válido." };
  }

  const ext = ALLOWED_LOGO_MIMES[file.type];
  if (!ext) {
    return {
      ok: false,
      message: "Formato no soportado. Subí un archivo PNG, JPG o WEBP.",
    };
  }

  if (file.size > MAX_LOGO_BYTES) {
    return {
      ok: false,
      message: "El escudo supera el tamaño máximo permitido (2 MB).",
    };
  }

  const filePath = `${club.id}/logo.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const supabase = await createServerSupabaseClient();

  const { error: uploadError } = await supabase.storage
    .from("club-assets")
    .upload(filePath, buffer, {
      contentType: file.type,
      upsert: true,
    });

  if (uploadError) {
    return {
      ok: false,
      message: `Error al subir el escudo: ${uploadError.message}`,
    };
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from("club-assets").getPublicUrl(filePath);

  const versionedUrl = `${publicUrl}?v=${Date.now()}`;

  const { error: updateError } = await supabase
    .from("clubs")
    .update({ logo_url: versionedUrl })
    .eq("id", club.id);

  if (updateError) {
    return {
      ok: false,
      message: "Se subió la imagen pero no pudimos actualizar la ficha del club.",
    };
  }

  revalidateConfig();
  return {
    ok: true,
    message: "Escudo del club actualizado correctamente.",
    data: { logoUrl: versionedUrl },
  };
}

// ----------------------------------------------------------------------------
// PESTAÑA 2: DISCIPLINAS, CATEGORÍAS Y CONCEPTOS DE CUOTA
// ----------------------------------------------------------------------------

export async function createDisciplineAction(
  input: z.input<typeof disciplineCreateSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = disciplineCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Nombre inválido.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("disciplines").insert({
    club_id: club.id,
    name: parsed.data.name,
    is_active: true,
  });

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        message: "Ya existe una disciplina con ese nombre en tu club.",
      };
    }
    return { ok: false, message: "No pudimos crear la disciplina." };
  }

  revalidateConfig();
  return { ok: true, message: "Disciplina creada." };
}

export async function updateDisciplineAction(
  input: z.input<typeof disciplineUpdateSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = disciplineUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Datos de disciplina inválidos." };
  }

  const payload: { name?: string; is_active?: boolean } = {};
  if (parsed.data.name !== undefined) payload.name = parsed.data.name;
  if (parsed.data.is_active !== undefined)
    payload.is_active = parsed.data.is_active;

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("disciplines")
    .update(payload)
    .eq("id", parsed.data.id)
    .eq("club_id", club.id);

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        message: "Ya existe otra disciplina con ese nombre.",
      };
    }
    return { ok: false, message: "No pudimos actualizar la disciplina." };
  }

  revalidateConfig();
  return { ok: true, message: "Disciplina actualizada." };
}

export async function createCategoryAction(
  input: z.input<typeof categoryCreateSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = categoryCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Datos de categoría inválidos.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("categories").insert({
    club_id: club.id,
    discipline_id: parsed.data.discipline_id,
    name: parsed.data.name,
    is_active: true,
  });

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        message: "Esa categoría ya existe en la disciplina seleccionada.",
      };
    }
    return { ok: false, message: "No pudimos crear la categoría." };
  }

  revalidateConfig();
  return { ok: true, message: "Categoría creada." };
}

export async function updateCategoryAction(
  input: z.input<typeof categoryUpdateSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = categoryUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Datos de categoría inválidos." };
  }

  const payload: { name?: string; is_active?: boolean } = {};
  if (parsed.data.name !== undefined) payload.name = parsed.data.name;
  if (parsed.data.is_active !== undefined)
    payload.is_active = parsed.data.is_active;

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("categories")
    .update(payload)
    .eq("id", parsed.data.id)
    .eq("club_id", club.id);

  if (error) {
    return { ok: false, message: "No pudimos actualizar la categoría." };
  }

  revalidateConfig();
  return { ok: true, message: "Categoría actualizada." };
}

export async function createFeeConceptAction(
  input: z.input<typeof feeConceptSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = feeConceptSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Datos de concepto inválidos.",
    };
  }

  const isFixedPeriod =
    parsed.data.periodicity === "semiannual" ||
    parsed.data.periodicity === "annual";

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("fee_concepts").insert({
    club_id: club.id,
    name: parsed.data.name,
    periodicity: parsed.data.periodicity,
    base_amount: parsed.data.base_amount,
    discipline_id: parsed.data.discipline_id || null,
    category_id: parsed.data.category_id || null,
    fixed_start_date: isFixedPeriod
      ? parsed.data.fixed_start_date || null
      : null,
    fixed_due_date: isFixedPeriod ? parsed.data.fixed_due_date || null : null,
    is_active: true,
  });

  if (error) {
    return { ok: false, message: "No pudimos crear el concepto de cuota." };
  }

  revalidateConfig();
  return { ok: true, message: "Concepto de cuota creado." };
}

export async function updateFeeConceptAction(
  input: z.input<typeof feeConceptUpdateSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = feeConceptUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Datos de concepto inválidos.",
    };
  }

  const payload: Database["public"]["Tables"]["fee_concepts"]["Update"] = {};
  if (parsed.data.name !== undefined) payload.name = parsed.data.name;
  if (parsed.data.periodicity !== undefined) {
    payload.periodicity = parsed.data.periodicity;
    if (
      parsed.data.periodicity !== "semiannual" &&
      parsed.data.periodicity !== "annual"
    ) {
      payload.fixed_start_date = null;
      payload.fixed_due_date = null;
    }
  }
  if (parsed.data.base_amount !== undefined)
    payload.base_amount = parsed.data.base_amount;
  if (parsed.data.discipline_id !== undefined)
    payload.discipline_id = parsed.data.discipline_id || null;
  if (parsed.data.category_id !== undefined)
    payload.category_id = parsed.data.category_id || null;
  if (parsed.data.fixed_start_date !== undefined)
    payload.fixed_start_date = parsed.data.fixed_start_date || null;
  if (parsed.data.fixed_due_date !== undefined)
    payload.fixed_due_date = parsed.data.fixed_due_date || null;
  if (parsed.data.is_active !== undefined)
    payload.is_active = parsed.data.is_active;

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("fee_concepts")
    .update(payload)
    .eq("id", parsed.data.id)
    .eq("club_id", club.id);

  if (error) {
    return { ok: false, message: "No pudimos actualizar el concepto de cuota." };
  }

  revalidateConfig();
  return { ok: true, message: "Concepto de cuota actualizado." };
}

// ----------------------------------------------------------------------------
// PESTAÑA 3: REGLAS DE COBRANZA Y MORA
// ----------------------------------------------------------------------------

export async function updateBillingRulesAction(
  input: z.input<typeof billingRulesSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = billingRulesSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Revisá las reglas de cobranza y mora.",
    };
  }

  const lateFeeValue =
    parsed.data.late_fee_type === "none" ? 0 : parsed.data.late_fee_value;

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("club_settings")
    .update({
      emission_day: parsed.data.emission_day,
      due_day: parsed.data.due_day,
      late_fee_type: parsed.data.late_fee_type,
      late_fee_value: lateFeeValue,
      days_to_moroso: parsed.data.days_to_moroso,
      days_to_suspended: parsed.data.days_to_suspended,
      on_leave_fee_policy: parsed.data.on_leave_fee_policy,
    })
    .eq("club_id", club.id);

  if (error) {
    return {
      ok: false,
      message: "No pudimos guardar las reglas de cobranza y mora.",
    };
  }

  revalidateConfig();
  return {
    ok: true,
    message:
      "Reglas de cobranza guardadas. Se aplicarán en los próximos cálculos sin alterar recibos ya pagados.",
  };
}

// ----------------------------------------------------------------------------
// PESTAÑA 4: PASARELA ONLINE (MERCADO PAGO)
// ----------------------------------------------------------------------------

export async function updateOnlineSurchargeAction(
  input: z.input<typeof onlineSurchargeSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = onlineSurchargeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Porcentaje inválido.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("club_settings")
    .update({
      online_payment_surcharge_pct: parsed.data.online_payment_surcharge_pct,
    })
    .eq("club_id", club.id);

  if (error) {
    return {
      ok: false,
      message: "No pudimos actualizar el recargo por pago online.",
    };
  }

  revalidateConfig();
  return { ok: true, message: "Recargo por pago online guardado." };
}

export async function disconnectMercadoPagoAction(): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const admin = createAdminSupabaseClient();

  const { error } = await admin
    .from("club_integrations")
    .delete()
    .eq("club_id", club.id);

  if (error) {
    return {
      ok: false,
      message: "No pudimos desvincular la cuenta de Mercado Pago.",
    };
  }

  revalidateConfig();
  return {
    ok: true,
    message: "Cuenta de Mercado Pago desvinculada del club.",
  };
}

// ----------------------------------------------------------------------------
// PESTAÑA 5: LEGAJO Y SEMÁFORO DEL CARNET
// ----------------------------------------------------------------------------

export async function updateDocumentsAndSemaphoreAction(
  input: z.input<typeof documentsAndSemaphoreSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = documentsAndSemaphoreSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Revisá la configuración documental y del semáforo.",
    };
  }

  const supabase = await createServerSupabaseClient();

  // Preservar ítems existentes en BD (sin borrado físico) para no romper
  // futuras referencias en `member_documents`.
  const { data: currentSettings } = await supabase
    .from("club_settings")
    .select("required_documents_config")
    .eq("club_id", club.id)
    .maybeSingle();

  const existingDocs = parseRequiredDocumentsConfig(
    currentSettings?.required_documents_config
  );
  const mergedDocs: Record<
    string,
    { label: string; enabled: boolean; has_expiration: boolean }
  > = { ...existingDocs };

  for (const [key, item] of Object.entries(
    parsed.data.required_documents_config
  )) {
    mergedDocs[key] = item;
  }

  const validKeys = new Set(Object.keys(mergedDocs));
  const sanitizedSemaphoreRules = {
    red: {
      ...parsed.data.semaphore_rules.red,
      critical_docs_expired_or_missing:
        parsed.data.semaphore_rules.red.critical_docs_expired_or_missing.filter(
          (k) => validKeys.has(k)
        ),
    },
    yellow: {
      ...parsed.data.semaphore_rules.yellow,
      warn_docs_expiring_soon:
        parsed.data.semaphore_rules.yellow.warn_docs_expiring_soon.filter(
          (k) => validKeys.has(k) && mergedDocs[k]?.has_expiration
        ),
      warn_docs_missing:
        parsed.data.semaphore_rules.yellow.warn_docs_missing.filter((k) =>
          validKeys.has(k)
        ),
    },
  };

  const { error } = await supabase
    .from("club_settings")
    .update({
      medical_alert_days: parsed.data.medical_alert_days,
      required_documents_config: mergedDocs as unknown as Json,
      semaphore_rules: sanitizedSemaphoreRules as unknown as Json,
    })
    .eq("club_id", club.id);

  if (error) {
    return {
      ok: false,
      message: "No pudimos guardar las reglas de legajo y semáforo.",
    };
  }

  revalidateConfig();
  return {
    ok: true,
    message: "Reglas documentales y del semáforo actualizadas.",
  };
}

// ----------------------------------------------------------------------------
// PESTAÑA 6: EQUIPO, ROLES Y PERMISOS
// ----------------------------------------------------------------------------

export async function toggleSecretaryCanCollectAction(
  enabled: boolean
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase
    .from("club_settings")
    .update({ secretary_can_collect: Boolean(enabled) })
    .eq("club_id", club.id);

  if (error) {
    return {
      ok: false,
      message: "No pudimos actualizar el permiso de cobro del Secretario.",
    };
  }

  revalidateConfig();
  return {
    ok: true,
    message: enabled
      ? "Permiso de cobro habilitado para el rol Secretario."
      : "Permiso de cobro desactivado para el rol Secretario.",
  };
}

export async function createClubStaffMemberAction(
  input: z.input<typeof createStaffSchema>
): Promise<
  ConfigActionResult<{
    temporaryPassword: string | null;
    emailSent: boolean;
    emailSimulated: boolean;
  }>
> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = createStaffSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revisá los datos del integrante.",
    };
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const admin = createAdminSupabaseClient();

  // Verificar si ya está registrado en este club
  const { data: existingClubUser } = await admin
    .from("users_club")
    .select("id")
    .eq("club_id", club.id)
    .eq("email", normalizedEmail)
    .maybeSingle();

  if (existingClubUser) {
    return {
      ok: false,
      message: "Ese email ya pertenece a un integrante de tu club.",
    };
  }

  // Crear usuario en Supabase Auth con contraseña temporal segura
  let authUserId: string | null = null;
  let temporaryPassword: string | null = generateStaffTempPassword();

  const { data: createdAuth, error: authCreateError } =
    await admin.auth.admin.createUser({
      email: normalizedEmail,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: {
        full_name: parsed.data.full_name,
      },
    });

  if (createdAuth?.user) {
    authUserId = createdAuth.user.id;
  } else if (
    authCreateError &&
    /already been registered|already exists/i.test(authCreateError.message)
  ) {
    // Si el usuario ya existía en Auth (ej. otro club), buscamos su UUID
    const { data: listData } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    const matched = listData?.users?.find(
      (u) => u.email?.toLowerCase() === normalizedEmail
    );
    if (!matched) {
      return {
        ok: false,
        message:
          "El email ya existe en autenticación pero no pudimos vincularlo automáticamente.",
      };
    }
    authUserId = matched.id;
    temporaryPassword = null;
  } else {
    return {
      ok: false,
      message:
        authCreateError?.message ??
        "No pudimos crear la cuenta de acceso para el integrante.",
    };
  }

  const categoryIds =
    parsed.data.role === "delegate" ? parsed.data.assigned_category_ids : [];

  const { error: insertError } = await admin.from("users_club").insert({
    club_id: club.id,
    auth_user_id: authUserId,
    full_name: parsed.data.full_name,
    email: normalizedEmail,
    role: parsed.data.role,
    assigned_category_ids: categoryIds,
    is_active: true,
  });

  if (insertError) {
    return {
      ok: false,
      message: "No pudimos vincular al integrante en el equipo del club.",
    };
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "http://localhost:3000";

  let emailSent = false;
  let emailSimulated = false;

  if (temporaryPassword) {
    const mailRes = await sendEmail({
      to: normalizedEmail,
      subject: `Acceso al Panel de ${club.name} — GREX Socios`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.5; color: #0f172a;">
          <h2>¡Hola ${parsed.data.full_name}!</h2>
          <p>Te agregaron al equipo de <strong>${club.name}</strong> en GREX Socios.</p>
          <p><strong>Email de acceso:</strong> ${normalizedEmail}</p>
          <p><strong>Contraseña temporal:</strong> <code style="font-size: 16px; background: #f1f5f9; padding: 4px 8px; border-radius: 4px;">${temporaryPassword}</code></p>
          <p><a href="${appUrl}/login" style="color: #0f766e; font-weight: 600;">Ingresar al Panel Administrativo</a></p>
        </div>
      `,
    });
    emailSent = mailRes.success;
    emailSimulated = Boolean(mailRes.simulated);
  }

  revalidateConfig();
  return {
    ok: true,
    message: "Integrante agregado correctamente.",
    data: {
      temporaryPassword,
      emailSent,
      emailSimulated,
    },
  };
}

export async function updateClubStaffMemberAction(
  input: z.input<typeof updateStaffSchema>
): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  const parsed = updateStaffSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Datos de usuario inválidos.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: targetUser } = await supabase
    .from("users_club")
    .select("id, role, is_active")
    .eq("id", parsed.data.id)
    .eq("club_id", club.id)
    .maybeSingle();

  if (!targetUser) {
    return { ok: false, message: "No encontramos el integrante indicado." };
  }

  // Impedir dejar al club sin al menos 1 Administrador activo
  const wasActiveAdmin = targetUser.role === "admin" && targetUser.is_active;
  const willBeActiveAdmin =
    parsed.data.role === "admin" && parsed.data.is_active;

  if (wasActiveAdmin && !willBeActiveAdmin) {
    const { count } = await supabase
      .from("users_club")
      .select("id", { count: "exact", head: true })
      .eq("club_id", club.id)
      .eq("role", "admin")
      .eq("is_active", true);

    if ((count ?? 0) <= 1) {
      return {
        ok: false,
        message:
          "No podés desactivar ni cambiar el rol del último Administrador activo del club.",
      };
    }
  }

  const categoryIds =
    parsed.data.role === "delegate" ? parsed.data.assigned_category_ids : [];

  const { error } = await supabase
    .from("users_club")
    .update({
      role: parsed.data.role,
      assigned_category_ids: categoryIds,
      is_active: parsed.data.is_active,
    })
    .eq("id", parsed.data.id)
    .eq("club_id", club.id);

  if (error) {
    return { ok: false, message: "No pudimos actualizar al integrante." };
  }

  revalidateConfig();
  return { ok: true, message: "Integrante actualizado correctamente." };
}

/**
 * Permite ejecutar el cierre manual de la liquidación del mes anterior
 * para el club actual en Plan Fundador (útil para validar el circuito en Club Olimpo).
 */
export async function closePreviousMonthFounderSettlementAction(): Promise<ConfigActionResult> {
  const { club } = await requireClubUser(["admin"]);
  if (club.plan_type !== "founder_3pct") {
    return {
      ok: false,
      message: "Tu club no se encuentra en Plan Fundadores (3%).",
    };
  }

  const res = await runFounderSettlementsCheck(new Date(), {
    forceClosePreviousMonth: true,
  });

  revalidateConfig();
  return {
    ok: true,
    message:
      res.settlementsCreated > 0
        ? "Liquidación del mes anterior generada correctamente."
        : "La liquidación del mes anterior ya había sido generada previamente.",
  };
}
