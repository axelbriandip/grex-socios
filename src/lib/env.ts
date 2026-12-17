import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z
    .string()
    .url()
    .default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
});

const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  RESEND_API_KEY: z.string().optional().default(""),
  EMAIL_FROM: z
    .string()
    .min(1)
    .default("GREX Socios <onboarding@resend.dev>"),
  MP_CLIENT_ID: z.string().optional().default(""),
  MP_CLIENT_SECRET: z.string().optional().default(""),
  MP_WEBHOOK_SECRET: z.string().optional().default(""),
  CRON_SECRET: z.string().optional().default(""),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Valida las variables de entorno públicas requeridas para cliente/SSR.
 * Se invoca de forma lazy en tiempo de ejecución para permitir `next build`
 * sin secretos de producción cargados.
 */
export function getPublicEnv(): PublicEnv {
  return publicEnvSchema.parse({
    NEXT_PUBLIC_APP_URL:
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}

/**
 * Valida las variables de entorno completas (solo server-side).
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() solo puede ejecutarse en el servidor.");
  }

  return serverEnvSchema.parse({
    NEXT_PUBLIC_APP_URL:
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY ?? "",
    EMAIL_FROM:
      process.env.EMAIL_FROM || "GREX Socios <onboarding@resend.dev>",
    MP_CLIENT_ID: process.env.MP_CLIENT_ID ?? "",
    MP_CLIENT_SECRET: process.env.MP_CLIENT_SECRET ?? "",
    MP_WEBHOOK_SECRET: process.env.MP_WEBHOOK_SECRET ?? "",
    CRON_SECRET: process.env.CRON_SECRET ?? "",
  });
}
