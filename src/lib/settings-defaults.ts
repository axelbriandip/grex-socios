import type {
  ClubPlanType,
  ClubUserRole,
  Json,
  RequiredDocumentsConfig,
  SemaphoreRulesConfig,
} from "@/types/database";

export const DEFAULT_REQUIRED_DOCUMENTS_CONFIG: RequiredDocumentsConfig = {
  apto_medico: {
    label: "Apto Médico",
    enabled: true,
    has_expiration: true,
  },
  dni: {
    label: "Foto DNI (Frente y Dorso)",
    enabled: true,
    has_expiration: false,
  },
  autorizacion_menores: {
    label: "Autorización Menores",
    enabled: false,
    has_expiration: false,
  },
  ficha_liga: {
    label: "Ficha de Inscripción / Liga",
    enabled: false,
    has_expiration: false,
  },
};

export const DEFAULT_SEMAPHORE_RULES: SemaphoreRulesConfig = {
  red: {
    min_overdue_obligations: 1,
    critical_docs_expired_or_missing: ["apto_medico"],
    suspended_triggers_red: true,
    inactive_triggers_red: true,
  },
  yellow: {
    warn_docs_expiring_soon: ["apto_medico"],
    warn_docs_missing: ["dni"],
    pending_obligation_triggers_yellow: false,
  },
};

export function parseRequiredDocumentsConfig(
  raw: Json | null | undefined
): RequiredDocumentsConfig {
  const result: RequiredDocumentsConfig = {
    apto_medico: { ...DEFAULT_REQUIRED_DOCUMENTS_CONFIG.apto_medico },
    dni: { ...DEFAULT_REQUIRED_DOCUMENTS_CONFIG.dni },
    autorizacion_menores: {
      ...DEFAULT_REQUIRED_DOCUMENTS_CONFIG.autorizacion_menores,
    },
    ficha_liga: { ...DEFAULT_REQUIRED_DOCUMENTS_CONFIG.ficha_liga },
  };

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return result;
  }

  for (const [key, value] of Object.entries(raw)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const record = value as Record<string, unknown>;
      const fallback = result[key] ?? {
        label: key,
        enabled: false,
        has_expiration: false,
      };
      const enabledValue =
        typeof record.enabled === "boolean"
          ? record.enabled
          : typeof record.required === "boolean"
            ? record.required
            : fallback.enabled;

      result[key] = {
        label:
          typeof record.label === "string" && record.label.trim().length > 0
            ? record.label
            : fallback.label,
        enabled: enabledValue,
        has_expiration:
          typeof record.has_expiration === "boolean"
            ? record.has_expiration
            : fallback.has_expiration,
      };
    }
  }

  return result;
}

export function parseSemaphoreRules(
  raw: Json | null | undefined
): SemaphoreRulesConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return structuredClone(DEFAULT_SEMAPHORE_RULES);
  }

  const obj = raw as Record<string, unknown>;
  const redObj =
    obj.red && typeof obj.red === "object" && !Array.isArray(obj.red)
      ? (obj.red as Record<string, unknown>)
      : {};
  const yellowObj =
    obj.yellow && typeof obj.yellow === "object" && !Array.isArray(obj.yellow)
      ? (obj.yellow as Record<string, unknown>)
      : {};

  return {
    red: {
      min_overdue_obligations:
        typeof redObj.min_overdue_obligations === "number" &&
        redObj.min_overdue_obligations >= 1
          ? Math.floor(redObj.min_overdue_obligations)
          : DEFAULT_SEMAPHORE_RULES.red.min_overdue_obligations,
      critical_docs_expired_or_missing: Array.isArray(
        redObj.critical_docs_expired_or_missing
      )
        ? redObj.critical_docs_expired_or_missing.filter(
            (item): item is string => typeof item === "string"
          )
        : [...DEFAULT_SEMAPHORE_RULES.red.critical_docs_expired_or_missing],
      suspended_triggers_red:
        typeof redObj.suspended_triggers_red === "boolean"
          ? redObj.suspended_triggers_red
          : DEFAULT_SEMAPHORE_RULES.red.suspended_triggers_red,
      inactive_triggers_red:
        typeof redObj.inactive_triggers_red === "boolean"
          ? redObj.inactive_triggers_red
          : DEFAULT_SEMAPHORE_RULES.red.inactive_triggers_red,
    },
    yellow: {
      warn_docs_expiring_soon: Array.isArray(yellowObj.warn_docs_expiring_soon)
        ? yellowObj.warn_docs_expiring_soon.filter(
            (item): item is string => typeof item === "string"
          )
        : [...DEFAULT_SEMAPHORE_RULES.yellow.warn_docs_expiring_soon],
      warn_docs_missing: Array.isArray(yellowObj.warn_docs_missing)
        ? yellowObj.warn_docs_missing.filter(
            (item): item is string => typeof item === "string"
          )
        : [...DEFAULT_SEMAPHORE_RULES.yellow.warn_docs_missing],
      pending_obligation_triggers_yellow:
        typeof yellowObj.pending_obligation_triggers_yellow === "boolean"
          ? yellowObj.pending_obligation_triggers_yellow
          : DEFAULT_SEMAPHORE_RULES.yellow.pending_obligation_triggers_yellow,
    },
  };
}

export const CLUB_ROLE_LABELS: Record<ClubUserRole, string> = {
  admin: "Administrador",
  treasurer: "Tesorero",
  secretary: "Secretario",
  delegate: "Delegado",
};

export const CLUB_PLAN_LABELS: Record<ClubPlanType, string> = {
  founder_3pct: "Club Fundador · Corte 3%",
  semilla: "Plan Semilla",
  club: "Plan Club",
  pro: "Plan Pro",
  institucional: "Plan Institucional",
};

/**
 * Genera un código interno único en snake_case sin tildes ni espacios
 * a partir del nombre visible de un documento.
 */
export function generateDocumentKey(
  label: string,
  existingKeys: string[]
): string {
  const base = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  const cleanBase = base.length > 0 ? base.slice(0, 48) : "documento";
  const used = new Set(existingKeys);

  if (!used.has(cleanBase)) {
    return cleanBase;
  }

  let suffix = 2;
  while (used.has(`${cleanBase}_${suffix}`)) {
    suffix += 1;
  }
  return `${cleanBase}_${suffix}`;
}
