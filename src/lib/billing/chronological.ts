import type { ObligationKind, ObligationStatus } from "@/types/database";

export interface ChronologicalObligation {
  id: string;
  fee_concept_id: string | null;
  concept_name: string;
  kind: ObligationKind;
  period_year: number | null;
  period_month: number | null;
  due_date: string;
  base_amount: number;
  surcharge_amount: number;
  total_amount: number;
  status: ObligationStatus;
  created_at?: string;
}

export interface ChronologicalValidationResult {
  valid: boolean;
  errorMessage?: string;
  selectableIds: string[];
  lockedReasons: Record<string, string>;
}

const MONTH_NAMES_SHORT = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export function formatObligationPeriod(
  ob: Pick<
    ChronologicalObligation,
    "period_year" | "period_month" | "due_date" | "kind"
  >
): string {
  if (ob.period_month && ob.period_year) {
    const monthName =
      MONTH_NAMES_SHORT[(ob.period_month - 1) % 12] ?? String(ob.period_month);
    return `${monthName} ${ob.period_year}`;
  }
  if (ob.period_year) {
    return String(ob.period_year);
  }
  if (ob.due_date) {
    const [y, m] = ob.due_date.split("-");
    const monthIdx = Number(m) - 1;
    if (!Number.isNaN(monthIdx) && monthIdx >= 0 && monthIdx < 12) {
      return `${MONTH_NAMES_SHORT[monthIdx]} ${y}`;
    }
    return ob.due_date;
  }
  return ob.kind === "one_time" ? "Pago único" : "Período actual";
}

function getRecurrentGroupKey(ob: ChronologicalObligation): string {
  return ob.fee_concept_id
    ? `concept:${ob.fee_concept_id}`
    : `name:${ob.concept_name.trim().toLowerCase()}`;
}

function compareObligationsAsc(
  a: ChronologicalObligation,
  b: ChronologicalObligation
): number {
  if (a.due_date !== b.due_date) {
    return a.due_date.localeCompare(b.due_date);
  }
  const yearDiff = (a.period_year ?? 0) - (b.period_year ?? 0);
  if (yearDiff !== 0) return yearDiff;
  const monthDiff = (a.period_month ?? 0) - (b.period_month ?? 0);
  if (monthDiff !== 0) return monthDiff;
  const createdDiff = (a.created_at ?? "").localeCompare(b.created_at ?? "");
  if (createdDiff !== 0) return createdDiff;
  return a.id.localeCompare(b.id);
}

/**
 * Valida la regla cronológica estricta (HU-06, CB-02):
 * - En obligaciones `recurrent`, cada concepto mantiene su propio orden
 *   cronológico independiente (`due_date ASC`). No se puede seleccionar ni
 *   abonar una cuota posterior si hay una anterior impaga sin seleccionar.
 * - Las obligaciones `one_time` son de selección libre e independiente.
 */
export function validateChronologicalSelection(
  unpaidObligations: ChronologicalObligation[],
  selectedObligationIds: string[]
): ChronologicalValidationResult {
  const unpaidEligible = unpaidObligations.filter(
    (o) => o.status === "pending" || o.status === "overdue"
  );
  const selectedSet = new Set(selectedObligationIds);
  const selectableIds: string[] = [];
  const lockedReasons: Record<string, string> = {};

  let valid = true;
  let errorMessage: string | undefined;

  // 1. Pagos únicos: siempre seleccionables libremente
  for (const ob of unpaidEligible) {
    if (ob.kind === "one_time") {
      selectableIds.push(ob.id);
    }
  }

  // 2. Cuotas recurrentes: agrupar por concepto y validar orden estricto
  const groups = new Map<string, ChronologicalObligation[]>();
  for (const ob of unpaidEligible) {
    if (ob.kind !== "recurrent") continue;
    const key = getRecurrentGroupKey(ob);
    const list = groups.get(key) ?? [];
    list.push(ob);
    groups.set(key, list);
  }

  for (const list of groups.values()) {
    list.sort(compareObligationsAsc);

    let firstUnselected: ChronologicalObligation | null = null;

    for (const ob of list) {
      const isSelected = selectedSet.has(ob.id);

      if (!firstUnselected) {
        // Esta cuota es seleccionable (todas las anteriores están seleccionadas)
        selectableIds.push(ob.id);
        if (!isSelected) {
          firstUnselected = ob;
        }
      } else {
        // Existe una cuota más antigua sin seleccionar en este mismo concepto
        const periodLabel = formatObligationPeriod(firstUnselected);
        const lockMsg = `Para mantener el orden de tu cuenta, primero debés abonar la cuota más antigua (${periodLabel}).`;
        lockedReasons[ob.id] = lockMsg;

        if (isSelected) {
          valid = false;
          if (!errorMessage) {
            errorMessage = lockMsg;
          }
        }
      }
    }
  }

  return {
    valid,
    errorMessage,
    selectableIds,
    lockedReasons,
  };
}

/**
 * Helper UI: al destildar una cuota recurrente, destilda automáticamente las
 * cuotas posteriores del mismo concepto para mantener siempre un estado válido.
 */
export function toggleObligationWithChronologicalCascade(
  unpaidObligations: ChronologicalObligation[],
  currentSelectedIds: string[],
  targetId: string
): string[] {
  const selectedSet = new Set(currentSelectedIds);
  const target = unpaidObligations.find((o) => o.id === targetId);
  if (!target) return currentSelectedIds;

  if (!selectedSet.has(targetId)) {
    // Tildar: validar que esté habilitada
    const check = validateChronologicalSelection(
      unpaidObligations,
      currentSelectedIds
    );
    if (!check.selectableIds.includes(targetId)) {
      return currentSelectedIds;
    }
    selectedSet.add(targetId);
    return Array.from(selectedSet);
  }

  // Destildar
  selectedSet.delete(targetId);

  if (target.kind === "recurrent") {
    const groupKey = getRecurrentGroupKey(target);
    const sameGroup = unpaidObligations
      .filter(
        (o) =>
          o.kind === "recurrent" &&
          (o.status === "pending" || o.status === "overdue") &&
          getRecurrentGroupKey(o) === groupKey
      )
      .sort(compareObligationsAsc);

    const idx = sameGroup.findIndex((o) => o.id === targetId);
    if (idx >= 0) {
      for (let i = idx + 1; i < sameGroup.length; i++) {
        selectedSet.delete(sameGroup[i].id);
      }
    }
  }

  return Array.from(selectedSet);
}
