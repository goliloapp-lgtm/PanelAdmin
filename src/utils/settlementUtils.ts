export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Devuelve el instante exacto del lunes `00:00:00.000` UTC de la semana que contiene
 * a `dateInput` (CF-105.8). Cualquier otro instante es rechazado por el servidor con
 * `invalid-argument` para evitar solapamientos entre ventanas.
 */
export function toMondayUtcMs(dateInput: Date | number = Date.now()): number {
  const date = typeof dateInput === "number" ? new Date(dateInput) : dateInput;
  const day = date.getUTCDay(); // 0 = Domingo .. 6 = Sábado
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + diffToMonday,
    0,
    0,
    0,
    0
  );
}

/**
 * Desplaza un `weekStartMs` en semanas exactas garantizando que siga en lunes 00:00 UTC.
 */
export function shiftWeekUtcMs(weekStartMs: number, deltaWeeks: number): number {
  return toMondayUtcMs(weekStartMs) + deltaWeeks * WEEK_MS;
}

/**
 * Formatea una ventana semanal UTC de lunes a domingo (inclusive).
 */
export function formatUtcWeekRange(weekStartMs: number, isEn = false): string {
  const start = new Date(weekStartMs);
  const end = new Date(weekStartMs + 6 * 24 * 60 * 60 * 1000);
  const fmt = new Intl.DateTimeFormat(isEn ? "en-US" : "es-SV", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${fmt.format(start)} – ${fmt.format(end)} (UTC)`;
}

export interface SettlementPaymentValidationInput {
  method: "cash" | "transfer";
  amount: number;
  reference: string;
}

/**
 * Valida la entrada de `recordDriverSettlementPayment` antes de llamar al backend (CF-105.8):
 * - `method`: `"cash"` | `"transfer"`
 * - `amount`: finito, > 0 y <= `remaining`
 * - `reference`: obligatorio en ambos métodos y sin barra `/`
 */
export function validateSettlementPaymentInput(
  input: SettlementPaymentValidationInput,
  remaining: number,
  isEn = false
): string | null {
  if (input.method !== "cash" && input.method !== "transfer") {
    return isEn
      ? "Select a valid payment method (cash or bank transfer)."
      : "Selecciona un método de pago válido (efectivo o transferencia).";
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return isEn ? "Amount must be greater than 0." : "El monto debe ser mayor a 0.";
  }
  if (input.amount > remaining + 0.001) {
    return isEn
      ? `Amount (${input.amount.toFixed(2)}) exceeds remaining balance (${remaining.toFixed(2)}).`
      : `El monto (${input.amount.toFixed(2)}) supera el saldo pendiente (${remaining.toFixed(2)}).`;
  }
  const ref = (input.reference || "").trim();
  if (!ref) {
    return isEn
      ? "Payment or cash receipt reference is required."
      : "La referencia del comprobante o caja es obligatoria.";
  }
  if (ref.includes("/")) {
    return isEn
      ? "Reference cannot contain the '/' character."
      : "La referencia no puede contener el carácter '/'.";
  }
  return null;
}

/**
 * Valida si un `receiptUrl` es abrible en navegador. Rechaza el literal `"sin-comprobante"`.
 */
export function isUsableReceiptUrl(url?: string | null): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed === "sin-comprobante") return false;
  return /^https:\/\/.+/i.test(trimmed);
}

export function formatMoney(
  amount: number,
  currency: string | null = "USD",
  decimals: number | null = 2
): string {
  const safeDecimals =
    typeof decimals === "number" && decimals >= 0 && decimals <= 4 ? decimals : 2;
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const code = currency || "USD";
  const prefix = code === "USD" ? "$" : `${code} `;
  return `${prefix}${safeAmount.toFixed(safeDecimals)}`;
}

export function formatEpochDate(ms?: number | null, isEn = false): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "—";
  return new Intl.DateTimeFormat(isEn ? "en-US" : "es-SV", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
}

export function formatEpochDateTime(ms?: number | null, isEn = false): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "—";
  return new Intl.DateTimeFormat(isEn ? "en-US" : "es-SV", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

function escapeCsvCell(cell: string | number | null | undefined): string {
  const raw = cell === null || cell === undefined ? "" : String(cell);
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/**
 * Genera y descarga un archivo CSV con BOM UTF-8 compatible con Excel en Windows/macOS.
 */
export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): void {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
