import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";
import type { Database } from "@/types/database";

/**
 * Cliente Supabase con privilegios `service_role`.
 * USO EXCLUSIVO SERVER-SIDE (Webhooks de Mercado Pago, Cron Jobs,
 * alta/blanqueo de cuentas Auth y lectura de `club_integrations`).
 *
 * NUNCA importar en Client Components ni exponer en el navegador.
 */
export function createAdminSupabaseClient() {
  if (typeof window !== "undefined") {
    throw new Error(
      "createAdminSupabaseClient() está prohibido en el cliente."
    );
  }

  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } =
    getServerEnv();

  return createClient<Database>(
    NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
