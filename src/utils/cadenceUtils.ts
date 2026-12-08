export const CADENCE_LABELS: Record<string, string> = {
  daily: "Diaria",
  weekly: "Semanal",
  "semi-monthly": "Quincenal",
  monthly: "Mensual",
  biweekly: "Catorcenal (retirada)",
};

export const CADENCE_LABELS_EN: Record<string, string> = {
  daily: "Daily",
  weekly: "Weekly",
  "semi-monthly": "Semi-monthly",
  monthly: "Monthly",
  biweekly: "Biweekly (deprecated)",
};

export interface PendingBudgetPeriodLike {
  budgetPeriod: string;
  effectiveFromMs: number;
}

export function formatCadenceLabel(cadence?: string | null, isEn = false): string {
  if (!cadence) return isEn ? "Inherited from company" : "Heredada de empresa";
  if (isEn) return CADENCE_LABELS_EN[cadence] || cadence;
  return CADENCE_LABELS[cadence] || cadence;
}

/**
 * Formatea el aviso de cambio programado de cadencia (D10 S6):
 * ejemplo -> "Cambia a Semanal el 1 dic 2026".
 */
export function formatPendingCadenceLabel(
  pending?: PendingBudgetPeriodLike | null,
  isEn = false
): string | null {
  if (
    !pending ||
    typeof pending.budgetPeriod !== "string" ||
    !Number.isFinite(pending.effectiveFromMs)
  ) {
    return null;
  }
  const cadenceLabel = formatCadenceLabel(pending.budgetPeriod, isEn);
  const dateLabel = new Intl.DateTimeFormat(isEn ? "en-US" : "es-SV", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(pending.effectiveFromMs));
  return isEn
    ? `Switches to ${cadenceLabel} on ${dateLabel}`
    : `Cambia a ${cadenceLabel} el ${dateLabel}`;
}
