"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import {
  IconChevronLeft,
  IconChevronRight,
  IconCurrencyDollar,
  IconDownload,
  IconHistory,
  IconRefresh,
} from "@tabler/icons-react";
import { doc, getDoc, getFirestore } from "firebase/firestore";
import toast from "react-hot-toast";
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import DashboardCard from "@/app/(DashboardLayout)/components/shared/DashboardCard";
import { firebaseApp } from "@/utils/firebase";
import { queryScopedCollection } from "@/utils/adminCheck";
import {
  DriverSettlementHistoryResponse,
  listDriverSettlementHistoryCallable,
  listWeeklyDriverSettlementsCallable,
  recordDriverSettlementPaymentCallable,
  WeeklyDriverSettlementRow,
} from "@/utils/functions";
import { formatFriendlyError } from "@/utils/friendlyError";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  exportRowsToCsv,
  formatEpochDateTime,
  formatMoney,
  formatUtcWeekRange,
  shiftWeekUtcMs,
  toMondayUtcMs,
  validateSettlementPaymentInput,
} from "@/utils/settlementUtils";

const SETTLEMENT_STATUS_CHIP: Record<
  WeeklyDriverSettlementRow["status"],
  { labelEs: string; labelEn: string; color: "warning" | "info" | "success" }
> = {
  pending: { labelEs: "Pendiente", labelEn: "Pending", color: "warning" },
  partially_paid: { labelEs: "Pago parcial", labelEn: "Partial payment", color: "info" },
  paid: { labelEs: "Pagada", labelEn: "Paid", color: "success" },
};

export default function LiquidacionesPage() {
  const { isEn, t } = useLanguage();
  const [weekStartMs, setWeekStartMs] = useState<number>(() => toMondayUtcMs());
  const [settlements, setSettlements] = useState<WeeklyDriverSettlementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Diccionario opcional de nombres de conductores
  const [driverNames, setDriverNames] = useState<Record<string, string>>({});

  // Modal Registrar Pago
  const [payTarget, setPayTarget] = useState<WeeklyDriverSettlementRow | null>(null);
  const [payMethod, setPayMethod] = useState<"cash" | "transfer">("transfer");
  const [payAmount, setPayAmount] = useState("");
  const [payReference, setPayReference] = useState("");
  const [confirmPayStep, setConfirmPayStep] = useState(false);
  const [submittingPay, setSubmittingPay] = useState(false);

  // Modal Historial de Conductor
  const [historyDriverId, setHistoryDriverId] = useState<string | null>(null);
  const [historyData, setHistoryData] =
    useState<DriverSettlementHistoryResponse | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    let active = true;
    const loadDriverDirectory = async () => {
      try {
        const db = getFirestore(firebaseApp);
        const docs = await queryScopedCollection("drivers", []);
        const entries = await Promise.all(
          docs.slice(0, 100).map(async (d: any) => {
            const directName = [d.firstName, d.lastName].filter(Boolean).join(" ").trim();
            if (directName) return [d.id, directName] as const;
            if (d.name) return [d.id, String(d.name)] as const;
            if (d.userId) {
              try {
                const uSnap = await getDoc(doc(db, "users", d.userId));
                if (uSnap.exists()) {
                  const u = uSnap.data();
                  const uName =
                    [u.firstName, u.lastName].filter(Boolean).join(" ").trim() ||
                    u.displayName ||
                    u.email;
                  if (uName) return [d.id, String(uName)] as const;
                }
              } catch {
                // fallback a driverId
              }
            }
            return [d.id, d.id] as const;
          })
        );
        if (active) {
          setDriverNames(Object.fromEntries(entries));
        }
      } catch {
        // Directorio opcional; la tabla muestra driverId si falla
      }
    };
    void loadDriverDirectory();
    return () => {
      active = false;
    };
  }, []);

  const loadWeek = useCallback(async (mondayMs: number) => {
    setLoading(true);
    setLoadError(null);
    try {
      const normalized = toMondayUtcMs(mondayMs);
      const res = await listWeeklyDriverSettlementsCallable({
        weekStartMs: normalized,
        limit: 100,
      });
      setSettlements(res.data.settlements || []);
    } catch (err: any) {
      setLoadError(
        formatFriendlyError(
          err,
          t(
            "No pudimos cargar las liquidaciones de la semana seleccionada.",
            "Could not load settlements for the selected week."
          ),
          isEn
        )
      );
      setSettlements([]);
    } finally {
      setLoading(false);
    }
  }, [isEn, t]);

  useEffect(() => {
    void loadWeek(weekStartMs);
  }, [weekStartMs, loadWeek]);

  const openPayModal = (row: WeeklyDriverSettlementRow) => {
    setPayTarget(row);
    setPayMethod("transfer");
    setPayAmount(row.remaining.toFixed(row.currencyDecimals ?? 2));
    setPayReference("");
    setConfirmPayStep(false);
  };

  const handleSubmitPayment = async () => {
    if (!payTarget || submittingPay) return;
    const validationErr = validateSettlementPaymentInput(
      {
        method: payMethod,
        amount: Number(payAmount),
        reference: payReference,
      },
      payTarget.remaining,
      isEn
    );
    if (validationErr) {
      toast.error(validationErr);
      return;
    }

    if (!confirmPayStep) {
      setConfirmPayStep(true);
      return;
    }

    setSubmittingPay(true);
    try {
      const res = await recordDriverSettlementPaymentCallable({
        settlementId: payTarget.settlementId,
        method: payMethod,
        amount: Math.round(Number(payAmount) * 100) / 100,
        reference: payReference.trim(),
      });

      if (res.data.outcome === "unchanged") {
        toast(
          t(
            "Esta referencia ya estaba registrada previamente (idempotente).",
            "This reference was already recorded previously (idempotent)."
          )
        );
      } else {
        toast.success(
          isEn
            ? `Disbursement recorded (${res.data.settlementId} → ${res.data.status}).`
            : `Dispersión registrada (${res.data.settlementId} → ${res.data.status}).`
        );
      }
      setPayTarget(null);
      await loadWeek(weekStartMs);
    } catch (err: any) {
      setConfirmPayStep(false);
      toast.error(
        formatFriendlyError(
          err,
          t("No pudimos registrar el pago al conductor.", "Could not record the driver payment."),
          isEn
        )
      );
      if (String(err?.code || "").includes("failed-precondition")) {
        await loadWeek(weekStartMs);
      }
    } finally {
      setSubmittingPay(false);
    }
  };

  const openHistoryModal = async (driverId: string) => {
    setHistoryDriverId(driverId);
    setHistoryData(null);
    setLoadingHistory(true);
    try {
      const res = await listDriverSettlementHistoryCallable({
        driverId,
        limit: 52,
      });
      setHistoryData(res.data);
    } catch (err: any) {
      toast.error(
        formatFriendlyError(
          err,
          t("No pudimos consultar el historial del conductor.", "Could not load the driver's history."),
          isEn
        )
      );
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleExportCsv = () => {
    if (settlements.length === 0) return;
    exportRowsToCsv(
      isEn
        ? `driver_settlements_${new Date(weekStartMs).toISOString().slice(0, 10)}.csv`
        : `liquidaciones_conductores_${new Date(weekStartMs).toISOString().slice(0, 10)}.csv`,
      isEn
        ? [
            "Settlement ID",
            "Driver ID",
            "Driver",
            "Country",
            "Trips",
            "Gross",
            "Lilo Commission (30%)",
            "Driver Net (70%)",
            "Paid",
            "Remaining",
            "Status",
          ]
        : [
            "Settlement ID",
            "Driver ID",
            "Conductor",
            "País",
            "Viajes",
            "Bruto",
            "Comisión Lilo (30%)",
            "Neto Conductor (70%)",
            "Pagado",
            "Pendiente",
            "Estado",
          ],
      settlements.map((s) => {
        const chip = SETTLEMENT_STATUS_CHIP[s.status];
        return [
          s.settlementId,
          s.driverId,
          driverNames[s.driverId] || s.driverId,
          s.countryId || t("N/D", "N/A"),
          s.tripCount,
          s.gross.toFixed(2),
          s.commission.toFixed(2),
          s.net.toFixed(2),
          s.paidAmount.toFixed(2),
          s.remaining.toFixed(2),
          chip ? (isEn ? chip.labelEn : chip.labelEs) : s.status,
        ];
      })
    );
    toast.success(t("CSV de liquidaciones exportado.", "Settlements CSV exported."));
  };

  const currentMonday = toMondayUtcMs();

  return (
    <PageContainer
      title={t("Liquidación Semanal de Conductores (70/30)", "Weekly Driver Settlements (70/30)")}
      description={t(
        "Control de balance semanal y registro manual de dispersiones en efectivo o transferencia (CF-105.8 / CF-105.10)",
        "Weekly balance tracking and manual recording of cash or bank transfer disbursements (CF-105.8 / CF-105.10)"
      )}
    >
      <Stack spacing={3}>
        <DashboardCard
          title={t("Liquidación Semanal (Lunes 00:00 UTC)", "Weekly Settlement (Monday 00:00 UTC)")}
          subtitle={t(
            "Ordenado por mayor saldo pendiente. Reparto congelado por viaje (70% Conductor / 30% Lilo).",
            "Sorted by highest remaining balance. Split frozen per trip (70% Driver / 30% Lilo)."
          )}
          action={
            <Stack direction="row" spacing={1}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<IconDownload size={16} />}
                disabled={settlements.length === 0}
                onClick={handleExportCsv}
              >
                {t("Exportar CSV", "Export CSV")}
              </Button>
              <Button
                variant="contained"
                size="small"
                startIcon={<IconRefresh size={16} />}
                disabled={loading}
                onClick={() => void loadWeek(weekStartMs)}
              >
                {t("Actualizar", "Refresh")}
              </Button>
            </Stack>
          }
        >
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            alignItems={{ xs: "stretch", sm: "center" }}
            justifyContent="space-between"
            sx={{ mb: 2 }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <Button
                size="small"
                variant="outlined"
                startIcon={<IconChevronLeft size={16} />}
                onClick={() => setWeekStartMs((w) => shiftWeekUtcMs(w, -1))}
              >
                {t("Semana anterior", "Previous week")}
              </Button>
              <Chip
                label={formatUtcWeekRange(weekStartMs, isEn)}
                color="primary"
                variant="outlined"
                sx={{ fontWeight: 700 }}
              />
              <Button
                size="small"
                variant="outlined"
                endIcon={<IconChevronRight size={16} />}
                disabled={weekStartMs >= currentMonday}
                onClick={() => setWeekStartMs((w) => shiftWeekUtcMs(w, 1))}
              >
                {t("Siguiente", "Next")}
              </Button>
              {weekStartMs !== currentMonday && (
                <Button
                  size="small"
                  onClick={() => setWeekStartMs(currentMonday)}
                >
                  {t("Ir a semana actual", "Go to current week")}
                </Button>
              )}
            </Stack>

            <Typography variant="caption" color="text.secondary">
              {t("Timestamp UTC enviado:", "UTC timestamp sent:")} <code>{weekStartMs}</code>
            </Typography>
          </Stack>

          {loadError ? (
            <Alert severity="error">{loadError}</Alert>
          ) : loading ? (
            <Stack spacing={1}>
              {[0, 1, 2].map((idx) => (
                <Skeleton key={idx} variant="rectangular" height={48} />
              ))}
            </Stack>
          ) : settlements.length === 0 ? (
            <Box textAlign="center" py={6}>
              <IconCurrencyDollar size={40} color="#94A3B8" />
              <Typography variant="subtitle1" fontWeight={600} sx={{ mt: 1 }}>
                {t("Sin viajes liquidables para esta semana", "No settleable trips for this week")}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t(
                  "No se encontraron viajes completados con saldo en tus países durante",
                  "No completed trips with balances were found in your countries during"
                )}{" "}
                {formatUtcWeekRange(weekStartMs, isEn)}.
              </Typography>
            </Box>
          ) : (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: "grey.50" }}>
                    <TableCell>{t("Conductor", "Driver")}</TableCell>
                    <TableCell>{t("País", "Country")}</TableCell>
                    <TableCell align="center">{t("Viajes", "Trips")}</TableCell>
                    <TableCell align="right">{t("Bruto", "Gross")}</TableCell>
                    <TableCell align="right">{t("Comisión (30%)", "Commission (30%)")}</TableCell>
                    <TableCell align="right">{t("Neto (70%)", "Net (70%)")}</TableCell>
                    <TableCell align="right">{t("Pagado", "Paid")}</TableCell>
                    <TableCell align="right">{t("Falta por Pagar", "Remaining")}</TableCell>
                    <TableCell>{t("Estado", "Status")}</TableCell>
                    <TableCell align="right">{t("Acciones", "Actions")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {settlements.map((row) => {
                    const chip = SETTLEMENT_STATUS_CHIP[row.status];
                    const name = driverNames[row.driverId];
                    return (
                      <TableRow key={row.settlementId} hover>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>
                            {name && name !== row.driverId ? name : row.driverId}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            fontFamily="monospace"
                          >
                            {row.driverId}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={row.countryId ? row.countryId.toUpperCase() : t("N/D", "N/A")}
                            size="small"
                            variant="outlined"
                          />
                        </TableCell>
                        <TableCell align="center">{row.tripCount}</TableCell>
                        <TableCell align="right">
                          {formatMoney(row.gross, row.currency, row.currencyDecimals)}
                        </TableCell>
                        <TableCell align="right">
                          {formatMoney(
                            row.commission,
                            row.currency,
                            row.currencyDecimals
                          )}
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="body2" fontWeight={600}>
                            {formatMoney(row.net, row.currency, row.currencyDecimals)}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography variant="body2" color="success.main" fontWeight={600}>
                            {formatMoney(
                              row.paidAmount,
                              row.currency,
                              row.currencyDecimals
                            )}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Typography
                            variant="body2"
                            fontWeight={700}
                            color={row.remaining > 0 ? "error.main" : "text.primary"}
                          >
                            {formatMoney(
                              row.remaining,
                              row.currency,
                              row.currencyDecimals
                            )}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={isEn ? chip.labelEn : chip.labelEs}
                            color={chip.color}
                            size="small"
                            variant="outlined"
                          />
                        </TableCell>
                        <TableCell align="right">
                          <Stack direction="row" spacing={1} justifyContent="flex-end">
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<IconHistory size={14} />}
                              onClick={() => void openHistoryModal(row.driverId)}
                            >
                              {t("Historial", "History")}
                            </Button>
                            {row.remaining > 0 && (
                              <Button
                                size="small"
                                variant="contained"
                                startIcon={<IconCurrencyDollar size={14} />}
                                onClick={() => openPayModal(row)}
                              >
                                {t("Registrar Pago", "Record Payment")}
                              </Button>
                            )}
                          </Stack>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DashboardCard>
      </Stack>

      {/* Dialog Registrar Dispersión Manual */}
      <Dialog
        open={Boolean(payTarget)}
        onClose={() => !submittingPay && setPayTarget(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{t("Registrar Pago a Conductor", "Record Driver Payment")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info">
              {t("Liquidación:", "Settlement:")} <strong>{payTarget?.settlementId}</strong> ·{" "}
              {t("Pendiente:", "Remaining:")}{" "}
              <strong>
                {payTarget
                  ? formatMoney(
                      payTarget.remaining,
                      payTarget.currency,
                      payTarget.currencyDecimals
                    )
                  : ""}
              </strong>
              .{" "}
              {t(
                "Pago manual en efectivo o transferencia (el servidor sella fecha y autor).",
                "Manual payment via cash or bank transfer (server stamps date and operator)."
              )}
            </Alert>

            <FormControl fullWidth size="small">
              <InputLabel id="pay-method-label">
                {t("Método de Dispersión *", "Disbursement Method *")}
              </InputLabel>
              <Select
                labelId="pay-method-label"
                label={t("Método de Dispersión *", "Disbursement Method *")}
                value={payMethod}
                disabled={submittingPay}
                onChange={(e) => {
                  setPayMethod(e.target.value as "cash" | "transfer");
                  setConfirmPayStep(false);
                }}
              >
                <MenuItem value="transfer">
                  {t("Transferencia Bancaria", "Bank Transfer")}
                </MenuItem>
                <MenuItem value="cash">{t("Efectivo en Caja", "Cash")}</MenuItem>
              </Select>
            </FormControl>

            <TextField
              fullWidth
              size="small"
              type="number"
              label={
                isEn
                  ? `Amount to pay (${payTarget?.currency || "USD"}) *`
                  : `Monto a pagar (${payTarget?.currency || "USD"}) *`
              }
              inputProps={{ step: "0.01", min: "0.01", max: payTarget?.remaining }}
              value={payAmount}
              disabled={submittingPay}
              onChange={(e) => {
                setPayAmount(e.target.value);
                setConfirmPayStep(false);
              }}
            />

            <TextField
              fullWidth
              size="small"
              label={t(
                "Referencia del Pago (obligatoria, sin '/') *",
                "Payment Reference (required, no '/') *"
              )}
              placeholder={
                payMethod === "transfer"
                  ? t("Ej. ACH-99213", "E.g. ACH-99213")
                  : t("Ej. CAJA-8891", "E.g. CASH-8891")
              }
              value={payReference}
              disabled={submittingPay}
              onChange={(e) => {
                setPayReference(e.target.value);
                setConfirmPayStep(false);
              }}
              helperText={t(
                "Obligatoria en efectivo y transferencia. No puede contener barra '/'.",
                "Required for both cash and transfer. Cannot contain '/'."
              )}
            />

            {confirmPayStep && payTarget && (
              <Alert severity="warning">
                {isEn ? (
                  <>
                    <strong>Confirm before recording:</strong>{" "}
                    <strong>{formatMoney(Number(payAmount), payTarget.currency)}</strong>{" "}
                    will be disbursed via{" "}
                    <strong>{payMethod === "cash" ? "Cash" : "Bank Transfer"}</strong>{" "}
                    with reference <strong>{payReference.trim()}</strong>.
                  </>
                ) : (
                  <>
                    <strong>Confirma antes de registrar:</strong> se abonará{" "}
                    <strong>{formatMoney(Number(payAmount), payTarget.currency)}</strong>{" "}
                    vía <strong>{payMethod === "cash" ? "Efectivo" : "Transferencia"}</strong>{" "}
                    con referencia <strong>{payReference.trim()}</strong>.
                  </>
                )}
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={submittingPay}
            onClick={() =>
              confirmPayStep ? setConfirmPayStep(false) : setPayTarget(null)
            }
          >
            {confirmPayStep ? t("Editar", "Edit") : t("Cancelar", "Cancel")}
          </Button>
          <Button
            variant="contained"
            color={confirmPayStep ? "success" : "primary"}
            disabled={submittingPay}
            onClick={() => void handleSubmitPayment()}
          >
            {submittingPay
              ? t("Registrando...", "Recording...")
              : confirmPayStep
              ? t("Confirmar Registro", "Confirm & Record")
              : t("Revisar y Registrar", "Review & Record")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog Historial Continuo de Conductor (CF-105.10) */}
      <Dialog
        open={Boolean(historyDriverId)}
        onClose={() => setHistoryDriverId(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          {t("Historial de Pagos del Conductor", "Driver Payment History")}{" "}
          {historyDriverId && (
            <Typography component="span" variant="body2" color="text.secondary">
              ({driverNames[historyDriverId] || historyDriverId})
            </Typography>
          )}
        </DialogTitle>
        <DialogContent>
          {loadingHistory ? (
            <Stack spacing={1} sx={{ py: 2 }}>
              <Skeleton variant="rectangular" height={60} />
              <Skeleton variant="rectangular" height={120} />
            </Stack>
          ) : !historyData ? (
            <DialogContentText>
              {t(
                "No fue posible cargar el historial del conductor.",
                "Could not load driver payment history."
              )}
            </DialogContentText>
          ) : (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
                    <CardContent>
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>
                        {t("NETO CONGELADO (LISTADO)", "FROZEN NET (LISTED)")}
                      </Typography>
                      <Typography variant="h5" fontWeight={700}>
                        {formatMoney(
                          historyData.totals.net,
                          historyData.totals.currency,
                          historyData.totals.currencyDecimals
                        )}
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
                    <CardContent>
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>
                        {t("TOTAL PAGADO (LISTADO)", "TOTAL PAID (LISTED)")}
                      </Typography>
                      <Typography variant="h5" fontWeight={700} color="success.main">
                        {formatMoney(
                          historyData.totals.paidAmount,
                          historyData.totals.currency,
                          historyData.totals.currencyDecimals
                        )}
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>

              <Typography variant="caption" color="text.secondary">
                {t(
                  "Nota: Los totales anteriores se calculan únicamente sobre las semanas listadas que ya registran al menos una dispersión.",
                  "Note: The totals above are calculated only over the listed weeks that already have at least one recorded disbursement."
                )}
              </Typography>

              <Divider />

              {historyData.settlements.length === 0 ? (
                <Typography variant="body2" color="text.secondary" align="center" py={3}>
                  {t(
                    "Este conductor aún no tiene semanas con pagos registrados.",
                    "This driver has no weeks with recorded payments yet."
                  )}
                </Typography>
              ) : (
                historyData.settlements.map((s) => {
                  const sChip = SETTLEMENT_STATUS_CHIP[s.status];
                  return (
                    <Paper key={s.settlementId} variant="outlined" sx={{ p: 2 }}>
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                        sx={{ mb: 1 }}
                      >
                        <Box>
                          <Typography variant="body2" fontWeight={700} fontFamily="monospace">
                            {s.settlementId}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {formatUtcWeekRange(s.periodStart, isEn)}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="body2" fontWeight={700}>
                            {formatMoney(
                              s.paidAmount,
                              historyData.totals.currency,
                              historyData.totals.currencyDecimals
                            )}{" "}
                            /{" "}
                            {formatMoney(
                              s.net,
                              historyData.totals.currency,
                              historyData.totals.currencyDecimals
                            )}
                          </Typography>
                          <Chip
                            label={sChip ? (isEn ? sChip.labelEn : sChip.labelEs) : s.status}
                            color={sChip?.color || "default"}
                            size="small"
                            variant="outlined"
                          />
                        </Stack>
                      </Stack>

                      <Stack spacing={0.5}>
                        {s.disbursements.map((d, idx) => (
                          <Typography key={idx} variant="caption" color="text.secondary">
                            • {formatEpochDateTime(d.paidAtMs, isEn)} —{" "}
                            <strong>
                              {d.method === "cash"
                                ? t("Efectivo", "Cash")
                                : t("Transferencia", "Bank Transfer")}
                            </strong>{" "}
                            · <strong>{formatMoney(d.amount, historyData.totals.currency)}</strong>{" "}
                            · Ref: <code>{d.reference}</code> ({t("Operador:", "Operator:")}{" "}
                            {d.paidBy})
                          </Typography>
                        ))}
                      </Stack>
                    </Paper>
                  );
                })
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHistoryDriverId(null)}>{t("Cerrar", "Close")}</Button>
        </DialogActions>
      </Dialog>
    </PageContainer>
  );
}
