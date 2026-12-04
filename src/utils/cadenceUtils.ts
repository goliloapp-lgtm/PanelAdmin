export const CADENCE_LABELS: Record<string, string> = {
  daily: "Diaria",
  weekly: "Semanal",
  "semi-monthly": "Quincenal",
  monthly: "Mensual",
  biweekly: "Catorcenal (retirada)",
};

export interface PendingBudgetPeriodLike {
  budgetPeriod: string;
  effectiveFromMs: number;
}

export function formatCadenceLabel(cadence?: string | null): string {
  if (!cadence) return "Heredada de empresa";
  return CADENCE_LABELS[cadence] || cadence;
}

/**
 * Formatea el aviso de cambio programado de cadencia (D10 S6):
 * ejemplo -> "Cambia a Semanal el 1 dic 2026".
 */
export function formatPendingCadenceLabel(
  pending?: PendingBudgetPeriodLike | null
): string | null {
  if (
    !pending ||
    typeof pending.budgetPeriod !== "string" ||
    !Number.isFinite(pending.effectiveFromMs)
  ) {
    return null;
  }
  const cadenceLabel = formatCadenceLabel(pending.budgetPeriod);
  const dateLabel = new Intl.DateTimeFormat("es-SV", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(pending.effectiveFromMs));
  return `Cambia a ${cadenceLabel} el ${dateLabel}`;
}
