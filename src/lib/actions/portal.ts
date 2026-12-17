"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentSessionContext } from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { buildMemberAuthEmail } from "@/types/database";

const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Ingresá tu contraseña actual."),
    newPassword: z
      .string()
      .min(8, "La nueva contraseña debe tener al menos 8 caracteres.")
      .max(72),
    confirmPassword: z.string().min(1, "Confirmá tu nueva contraseña."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Las contraseñas nuevas no coinciden.",
    path: ["confirmPassword"],
  });

export interface PortalActionResult {
  ok: boolean;
  message: string;
}

/**
 * Cambio de contraseña desde el Portal del Socio (`S-05`, HU-04):
 * - Reautentica contra Supabase con la contraseña actual.
 * - Actualiza la clave y marca `members.must_change_password = false`.
 */
export async function changeMemberPasswordAction(
  input: z.input<typeof changePasswordSchema>
): Promise<PortalActionResult> {
  const ctx = await getCurrentSessionContext();
  if (ctx.kind !== "member") {
    return {
      ok: false,
      message: "Tu sesión expiró. Iniciá sesión nuevamente.",
    };
  }

  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Revisá los datos ingresados.",
    };
  }

  const technicalEmail = buildMemberAuthEmail(ctx.member.dni, ctx.club.slug);
  const supabase = await createServerSupabaseClient();

  // Validar contraseña actual reautenticando
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: technicalEmail,
    password: parsed.data.currentPassword,
  });

  if (verifyError) {
    return {
      ok: false,
      message: "La contraseña actual no es correcta.",
    };
  }

  // Actualizar contraseña en Supabase Auth
  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.newPassword,
  });

  if (updateError) {
    return {
      ok: false,
      message: `No pudimos actualizar tu contraseña: ${updateError.message}`,
    };
  }

  // Marcar `must_change_password = false`
  const admin = createAdminSupabaseClient();
  await admin
    .from("members")
    .update({ must_change_password: false })
    .eq("club_id", ctx.club.id)
    .eq("id", ctx.member.id);

  revalidatePath(`/c/${ctx.club.slug}/portal`, "layout");
  revalidatePath(`/c/${ctx.club.slug}/portal/perfil`);

  return {
    ok: true,
    message: "Contraseña actualizada correctamente.",
  };
}
