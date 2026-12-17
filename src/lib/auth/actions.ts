"use server";

import crypto from "crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sendEmail } from "@/lib/email/client";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { buildMemberAuthEmail } from "@/types/database";

export interface ActionResult<T = undefined> {
  ok: boolean;
  message?: string;
  data?: T;
}

const adminLoginSchema = z.object({
  email: z.string().trim().email("Ingresá un email institucional válido."),
  password: z.string().min(1, "Ingresá tu contraseña."),
});

const adminResetSchema = z.object({
  email: z.string().trim().email("Ingresá un email institucional válido."),
});

const memberLoginSchema = z.object({
  clubSlug: z.string().trim().min(1),
  dni: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine(
      (v) => v.length >= 6 && v.length <= 12,
      "Ingresá un DNI válido sin puntos."
    ),
  password: z.string().min(1, "Ingresá tu contraseña."),
});

const memberResetSchema = z.object({
  clubSlug: z.string().trim().min(1),
  dni: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine(
      (v) => v.length >= 6 && v.length <= 12,
      "Ingresá un DNI válido sin puntos."
    ),
});

const reportSettlementSchema = z.object({
  settlementId: z.string().uuid().optional(),
  paymentReference: z
    .string()
    .trim()
    .min(4, "Ingresá el número de comprobante o referencia de transferencia.")
    .max(200),
  notes: z.string().trim().max(500).optional(),
});

const MEMBER_LOGIN_ERROR_MESSAGE =
  "El DNI o la contraseña no coinciden. Verificá los datos o tocá 'Olvidé mi contraseña' para recibir una nueva en tu correo.";

function generateTemporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(10);
  let pwd = "";
  for (let i = 0; i < bytes.length; i++) {
    pwd += alphabet[bytes[i] % alphabet.length];
  }
  return `Gx${pwd}`;
}

/**
 * Login Administrativo (Pantalla A-01).
 */
export async function loginAdminAction(
  input: z.input<typeof adminLoginSchema>
): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = adminLoginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Revisá los datos ingresados.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: authData, error: signInError } =
    await supabase.auth.signInWithPassword({
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
    });

  if (signInError || !authData.user) {
    return {
      ok: false,
      message: "Email o contraseña incorrectos. Verificá tus credenciales.",
    };
  }

  // Verificar membresía activa en users_club
  const { data: clubUser } = await supabase
    .from("users_club")
    .select("club_id, role, is_active")
    .eq("auth_user_id", authData.user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (!clubUser) {
    await supabase.auth.signOut();
    return {
      ok: false,
      message:
        "Tu cuenta no tiene un rol administrativo activo en ningún club. Contactá al Administrador.",
    };
  }

  const { data: club } = await supabase
    .from("clubs")
    .select("saas_status")
    .eq("id", clubUser.club_id)
    .maybeSingle();

  if (!club) {
    await supabase.auth.signOut();
    return {
      ok: false,
      message: "No pudimos cargar los datos de tu club. Intentá nuevamente.",
    };
  }

  if (club.saas_status === "suspended_saas") {
    return { ok: true, data: { redirectTo: "/suspendido" } };
  }

  if (clubUser.role === "delegate") {
    return { ok: true, data: { redirectTo: "/admin/delegado" } };
  }

  return { ok: true, data: { redirectTo: "/admin" } };
}

/**
 * Solicitud de recuperación de contraseña para usuarios internos (/recuperar-clave).
 */
export async function requestAdminPasswordResetAction(
  input: z.input<typeof adminResetSchema>
): Promise<ActionResult> {
  const parsed = adminResetSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Email inválido.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "http://localhost:3000";

  await supabase.auth.resetPasswordForEmail(parsed.data.email.toLowerCase(), {
    redirectTo: `${appUrl}/login?reset=ok`,
  });

  // Mensaje neutro para no revelar existencia de cuentas
  return {
    ok: true,
    message:
      "Si el email está registrado en GREX Socios, te enviamos un enlace para restablecer tu contraseña.",
  };
}

/**
 * Login de Socio por Club (Pantalla S-01, compatible con CB-07).
 * Traduce DNI + clubSlug -> `{dni}@{clubSlug}.member.grex.local`.
 */
export async function loginMemberByDniAction(
  input: z.input<typeof memberLoginSchema>
): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = memberLoginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: MEMBER_LOGIN_ERROR_MESSAGE,
    };
  }

  const { clubSlug, dni, password } = parsed.data;
  const admin = createAdminSupabaseClient();

  const { data: club } = await admin
    .from("clubs")
    .select("id, slug, saas_status")
    .eq("slug", clubSlug.toLowerCase())
    .maybeSingle();

  if (!club) {
    return {
      ok: false,
      message: "No encontramos el club indicado.",
    };
  }

  if (club.saas_status === "suspended_saas") {
    return {
      ok: false,
      message:
        "El portal de este club se encuentra temporalmente suspendido. Consultá en secretaría.",
    };
  }

  const technicalEmail = buildMemberAuthEmail(dni, club.slug);
  const supabase = await createServerSupabaseClient();
  const { data: authData, error: signInError } =
    await supabase.auth.signInWithPassword({
      email: technicalEmail,
      password,
    });

  if (signInError || !authData.user) {
    return {
      ok: false,
      message: MEMBER_LOGIN_ERROR_MESSAGE,
    };
  }

  // Confirmar que pertenece a este club
  const { data: member } = await supabase
    .from("members")
    .select("id")
    .eq("club_id", club.id)
    .eq("auth_user_id", authData.user.id)
    .maybeSingle();

  if (!member) {
    await supabase.auth.signOut();
    return {
      ok: false,
      message: MEMBER_LOGIN_ERROR_MESSAGE,
    };
  }

  return {
    ok: true,
    data: { redirectTo: `/c/${club.slug}/portal` },
  };
}

/**
 * Recuperación de contraseña del Socio desde S-01 ("Olvidé mi contraseña").
 * Busca (club_id, dni) con service_role, valida que exista `members.email` (CB-06),
 * genera nueva clave temporal y la envía al correo real del socio.
 */
export async function requestMemberPasswordResetAction(
  input: z.input<typeof memberResetSchema>
): Promise<ActionResult> {
  const parsed = memberResetSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Ingresá un DNI válido.",
    };
  }

  const { clubSlug, dni } = parsed.data;
  const admin = createAdminSupabaseClient();

  const { data: club } = await admin
    .from("clubs")
    .select("id, slug, name, saas_status")
    .eq("slug", clubSlug.toLowerCase())
    .maybeSingle();

  if (!club) {
    return { ok: false, message: "No encontramos el club indicado." };
  }

  if (club.saas_status === "suspended_saas") {
    return {
      ok: false,
      message: "El portal del club se encuentra temporalmente suspendido.",
    };
  }

  const { data: member } = await admin
    .from("members")
    .select("id, first_name, last_name, email, auth_user_id, dni")
    .eq("club_id", club.id)
    .eq("dni", dni)
    .maybeSingle();

  if (!member) {
    return {
      ok: false,
      message:
        "No encontramos un socio con ese DNI en este club. Verificá el número o consultá en secretaría.",
    };
  }

  if (!member.email || member.email.trim().length === 0) {
    return {
      ok: false,
      message:
        "Tu ficha no tiene un correo electrónico registrado. Pedile a secretaría que ejecute 'Blanquear contraseña' para entregarte una nueva clave.",
    };
  }

  const tempPassword = generateTemporaryPassword();
  const technicalEmail = buildMemberAuthEmail(member.dni, club.slug);

  if (member.auth_user_id) {
    const { error: updateError } = await admin.auth.admin.updateUserById(
      member.auth_user_id,
      { password: tempPassword }
    );
    if (updateError) {
      return {
        ok: false,
        message:
          "No pudimos restablecer tu contraseña en este momento. Intentá más tarde o contactá a secretaría.",
      };
    }
  } else {
    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email: technicalEmail,
        password: tempPassword,
        email_confirm: true,
      });

    if (createError || !created.user) {
      return {
        ok: false,
        message:
          "No pudimos activar tu acceso en este momento. Contactá a secretaría.",
      };
    }

    await admin
      .from("members")
      .update({ auth_user_id: created.user.id, must_change_password: true })
      .eq("id", member.id);
  }

  await admin
    .from("members")
    .update({ must_change_password: true })
    .eq("id", member.id);

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "http://localhost:3000";
  const portalLoginUrl = `${appUrl}/c/${club.slug}/login`;

  const emailResult = await sendEmail({
    to: member.email.trim(),
    subject: `${club.name} — Nueva contraseña temporal para tu Portal`,
    html: `
      <div style="font-family: sans-serif; line-height: 1.5; color: #0f172a;">
        <h2>Hola ${member.first_name},</h2>
        <p>Generamos una nueva contraseña temporal para tu acceso al Portal del Socio de <strong>${club.name}</strong>:</p>
        <p style="font-size: 18px; font-weight: bold; background: #f1f5f9; padding: 12px 16px; border-radius: 8px; display: inline-block;">
          ${tempPassword}
        </p>
        <p><strong>DNI de ingreso:</strong> ${member.dni}</p>
        <p><a href="${portalLoginUrl}" style="color: #0f766e; font-weight: 600;">Ingresar a mi Portal</a></p>
        <p style="font-size: 12px; color: #64748b;">Al ingresar, te recomendamos cambiar tu contraseña desde la sección Mi Perfil.</p>
      </div>
    `,
  });

  if (!emailResult.success) {
    return {
      ok: false,
      message:
        "Generamos tu clave pero falló el envío de correo. Pedile a secretaría que te la brinde manualmente.",
    };
  }

  const maskedEmail = member.email.replace(/(^.).*(@.*$)/, "$1***$2");
  return {
    ok: true,
    message: `Enviamos una nueva contraseña temporal a tu correo registrado (${maskedEmail}).`,
  };
}

/**
 * Cierra la sesión actual en Supabase Auth y redirige.
 */
export async function logoutAction(redirectTo = "/login") {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  redirect(redirectTo);
}

/**
 * Informa pago/comprobante de una liquidación Fundadores vencida desde A-02 (/suspendido).
 */
export async function reportSettlementPaymentAction(
  input: z.input<typeof reportSettlementSchema>
): Promise<ActionResult> {
  const parsed = reportSettlementSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Revisá los datos ingresados.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, message: "Sesión expirada. Iniciá sesión nuevamente." };
  }

  const { data: clubUser } = await supabase
    .from("users_club")
    .select("club_id, full_name, email")
    .eq("auth_user_id", user.id)
    .eq("is_active", true)
    .maybeSingle();

  if (!clubUser) {
    return { ok: false, message: "No encontramos un club asociado a tu cuenta." };
  }

  const { data: club } = await supabase
    .from("clubs")
    .select("name, slug")
    .eq("id", clubUser.club_id)
    .maybeSingle();

  // Guardar referencia en la liquidación si existe (vía service_role, sin marcarla como pagada hasta confirmación de GREX)
  const admin = createAdminSupabaseClient();
  if (parsed.data.settlementId) {
    await admin
      .from("founder_settlements")
      .update({
        payment_reference: `INFORMADO: ${parsed.data.paymentReference}`,
      })
      .eq("id", parsed.data.settlementId)
      .eq("club_id", clubUser.club_id);
  }

  await sendEmail({
    to: process.env.EMAIL_FROM || "onboarding@resend.dev",
    subject: `[GREX Socios] Aviso de pago liquidación — ${club?.name ?? clubUser.club_id}`,
    html: `
      <div style="font-family: sans-serif; line-height: 1.5;">
        <h3>Aviso de pago de liquidación Fundadores (3%)</h3>
        <p><strong>Club:</strong> ${club?.name ?? "-"} (${club?.slug ?? "-"})</p>
        <p><strong>Informado por:</strong> ${clubUser.full_name} (${clubUser.email})</p>
        <p><strong>Referencia / Comprobante:</strong> ${parsed.data.paymentReference}</p>
        <p><strong>Observaciones:</strong> ${parsed.data.notes || "Sin observaciones"}</p>
      </div>
    `,
  });

  return {
    ok: true,
    message:
      "Recibimos tu aviso de pago. El equipo de GREX verificará la acreditación y restablecerá el acceso al instante.",
  };
}
