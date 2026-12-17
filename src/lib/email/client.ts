import { Resend } from "resend";

const DEFAULT_EMAIL_FROM = "GREX Socios <onboarding@resend.dev>";

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  attachments?: Array<{
    filename: string;
    content: Buffer | string;
  }>;
}

export interface SendEmailResult {
  success: boolean;
  simulated?: boolean;
  id?: string;
  error?: string;
}

let cachedResendClient: Resend | null = null;

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  if (!cachedResendClient) {
    cachedResendClient = new Resend(apiKey);
  }

  return cachedResendClient;
}

export function getEmailFromAddress(): string {
  return process.env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM;
}

/**
 * Wrapper desacoplado de Resend.
 * - Usa `EMAIL_FROM` desde `.env` con fallback `onboarding@resend.dev`
 *   (listo para migrar a `socios@somosgrex.com` sin cambios de código).
 * - En desarrollo, si falta `RESEND_API_KEY`, registra un log seguro y
 *   devuelve `{ success: true, simulated: true }` sin romper el flujo.
 */
export async function sendEmail(
  input: SendEmailInput
): Promise<SendEmailResult> {
  const client = getResendClient();
  const from = getEmailFromAddress();

  if (!client) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        "[GREX Email - Modo Simulado] Falta RESEND_API_KEY. Correo no enviado:",
        {
          from,
          to: input.to,
          subject: input.subject,
        }
      );
      return {
        success: true,
        simulated: true,
        id: `dev-simulated-${Date.now()}`,
      };
    }

    return {
      success: false,
      error: "RESEND_API_KEY no configurada en producción.",
    };
  }

  const { data, error } = await client.emails.send({
    from,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
    replyTo: input.replyTo,
    attachments: input.attachments,
  });

  if (error) {
    return {
      success: false,
      error: error.message,
    };
  }

  return {
    success: true,
    simulated: false,
    id: data?.id,
  };
}
