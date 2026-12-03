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
  { label: string; color: "warning" | "info" | "success" }
> = {
  pending: { label: "Pendiente", color: "warning" },
  partially_paid: { label: "Pago parcial", color: "info" },
  paid: { label: "Pagada", color: "success" },
};

export default function LiquidacionesPage() {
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
          "No pudimos cargar las liquidaciones de la semana seleccionada."
        )
      );
      setSettlements([]);
    } finally {
      setLoading(false);
    }
  }, []);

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
      payTarget.remaining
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
        toast("Esta referencia ya estaba registrada previamente (idempotente).");
      } else {
        toast.success(
          `Dispersión registrada (${res.data.settlementId} → ${res.data.status}).`
        );
      }
      setPayTarget(null);
      await loadWeek(weekStartMs);
    } catch (err: any) {
      setConfirmPayStep(false);
      toast.error(
        formatFriendlyError(err, "No pudimos registrar el pago al conductor.")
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
        formatFriendlyError(err, "No pudimos consultar el historial del conductor.")
      );
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleExportCsv = () => {
    if (settlements.length === 0) return;
    exportRowsToCsv(
      `liquidaciones_conductores_${new Date(weekStartMs).toISOString().slice(0, 10)}.csv`,
      [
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
      settlements.map((s) => [
        s.settlementId,
        s.driverId,
        driverNames[s.driverId] || s.driverId,
        s.countryId || "N/D",
        s.tripCount,
        s.gross.toFixed(2),
        s.commission.toFixed(2),
        s.net.toFixed(2),
        s.paidAmount.toFixed(2),
        s.remaining.toFixed(2),
        SETTLEMENT_STATUS_CHIP[s.status]?.label || s.status,
      ])
    );
    toast.success("CSV de liquidaciones exportado.");
  };

  const currentMonday = toMondayUtcMs();

  return (
    <PageContainer
      title="Liquidación Semanal de Conductores (70/30)"
      description="Control de balance semanal y registro manual de dispersiones en efectivo o transferencia (CF-105.8 / CF-105.10)"
    >
      <Stack spacing={3}>
        <DashboardCard
          title="Liquidación Semanal (Lunes 00:00 UTC)"
          subtitle="Ordenado por mayor saldo pendiente. Reparto congelado por viaje (70% Conductor / 30% Lilo)."
          action={
            <Stack direction="row" spacing={1}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<IconDownload size={16} />}
                disabled={settlements.length === 0}
                onClick={handleExportCsv}
              >
                Exportar CSV
              </Button>
              <Button
                variant="contained"
                size="small"
                startIcon={<IconRefresh size={16} />}
                disabled={loading}
                onClick={() => void loadWeek(weekStartMs)}
              >
                Actualizar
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
                Semana anterior
              </Button>
              <Chip
                label={formatUtcWeekRange(weekStartMs)}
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
                Siguiente
              </Button>
              {weekStartMs !== currentMonday && (
                <Button
                  size="small"
                  onClick={() => setWeekStartMs(currentMonday)}
                >
                  Ir a semana actual
                </Button>
              )}
            </Stack>

            <Typography variant="caption" color="text.secondary">
              Timestamp UTC enviado: <code>{weekStartMs}</code>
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
                Sin viajes liquidables para esta semana
              </Typography>
              <Typography variant="body2" color="text.secondary">
                No se encontraron viajes completados con saldo en tus países durante{" "}
                {formatUtcWeekRange(weekStartMs)}.
              </Typography>
            </Box>
          ) : (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: "grey.50" }}>
                    <TableCell>Conductor</TableCell>
                    <TableCell>País</TableCell>
                    <TableCell align="center">Viajes</TableCell>
                    <TableCell align="right">Bruto</TableCell>
                    <TableCell align="right">Comisión (30%)</TableCell>
                    <TableCell align="right">Neto (70%)</TableCell>
                    <TableCell align="right">Pagado</TableCell>
                    <TableCell align="right">Falta por Pagar</TableCell>
                    <TableCell>Estado</TableCell>
                    <TableCell align="right">Acciones</TableCell>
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
                            label={row.countryId ? row.countryId.toUpperCase() : "N/D"}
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
                            label={chip.label}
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
                              Historial
                            </Button>
                            {row.remaining > 0 && (
                              <Button
                                size="small"
                                variant="contained"
                                startIcon={<IconCurrencyDollar size={14} />}
                                onClick={() => openPayModal(row)}
                              >
                                Registrar Pago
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
        <DialogTitle>Registrar Pago a Conductor</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info">
              Liquidación: <strong>{payTarget?.settlementId}</strong> · Pendiente:{" "}
              <strong>
                {payTarget
                  ? formatMoney(
                      payTarget.remaining,
                      payTarget.currency,
                      payTarget.currencyDecimals
                    )
                  : ""}
              </strong>
              . Pago manual en efectivo o transferencia (el servidor sella fecha y autor).
            </Alert>

            <FormControl fullWidth size="small">
              <InputLabel id="pay-method-label">Método de Dispersión *</InputLabel>
              <Select
                labelId="pay-method-label"
                label="Método de Dispersión *"
                value={payMethod}
                disabled={submittingPay}
                onChange={(e) => {
                  setPayMethod(e.target.value as "cash" | "transfer");
                  setConfirmPayStep(false);
                }}
              >
                <MenuItem value="transfer">Transferencia Bancaria</MenuItem>
                <MenuItem value="cash">Efectivo en Caja</MenuItem>
              </Select>
            </FormControl>

            <TextField
              fullWidth
              size="small"
              type="number"
              label={`Monto a pagar (${payTarget?.currency || "USD"}) *`}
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
              label="Referencia del Pago (obligatoria, sin '/') *"
              placeholder={
                payMethod === "transfer" ? "Ej. ACH-99213" : "Ej. CAJA-8891"
              }
              value={payReference}
              disabled={submittingPay}
              onChange={(e) => {
                setPayReference(e.target.value);
                setConfirmPayStep(false);
              }}
              helperText="Obligatoria en efectivo y transferencia. No puede contener barra '/'."
            />

            {confirmPayStep && payTarget && (
              <Alert severity="warning">
                <strong>Confirma antes de registrar:</strong> se abonará{" "}
                <strong>
                  {formatMoney(Number(payAmount), payTarget.currency)}
                </strong>{" "}
                vía <strong>{payMethod === "cash" ? "Efectivo" : "Transferencia"}</strong>{" "}
                con referencia <strong>{payReference.trim()}</strong>.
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
            {confirmPayStep ? "Editar" : "Cancelar"}
          </Button>
          <Button
            variant="contained"
            color={confirmPayStep ? "success" : "primary"}
            disabled={submittingPay}
            onClick={() => void handleSubmitPayment()}
          >
            {submittingPay
              ? "Registrando..."
              : confirmPayStep
              ? "Confirmar Registro"
              : "Revisar y Registrar"}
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
          Historial de Pagos del Conductor{" "}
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
              No fue posible cargar el historial del conductor.
            </DialogContentText>
          ) : (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
                    <CardContent>
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>
                        NETO CONGELADO (LISTADO)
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
                        TOTAL PAGADO (LISTADO)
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
                Nota: Los totales anteriores se calculan únicamente sobre las semanas
                listadas que ya registran al menos una dispersión.
              </Typography>

              <Divider />

              {historyData.settlements.length === 0 ? (
                <Typography variant="body2" color="text.secondary" align="center" py={3}>
                  Este conductor aún no tiene semanas con pagos registrados.
                </Typography>
              ) : (
                historyData.settlements.map((s) => (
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
                          {formatUtcWeekRange(s.periodStart)}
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
                          label={SETTLEMENT_STATUS_CHIP[s.status]?.label || s.status}
                          color={SETTLEMENT_STATUS_CHIP[s.status]?.color || "default"}
                          size="small"
                          variant="outlined"
                        />
                      </Stack>
                    </Stack>

                    <Stack spacing={0.5}>
                      {s.disbursements.map((d, idx) => (
                        <Typography key={idx} variant="caption" color="text.secondary">
                          • {formatEpochDateTime(d.paidAtMs)} —{" "}
                          <strong>{d.method === "cash" ? "Efectivo" : "Transferencia"}</strong>{" "}
                          · <strong>{formatMoney(d.amount, historyData.totals.currency)}</strong>{" "}
                          · Ref: <code>{d.reference}</code> (Operador: {d.paidBy})
                        </Typography>
                      ))}
                    </Stack>
                  </Paper>
                ))
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHistoryDriverId(null)}>Cerrar</Button>
        </DialogActions>
      </Dialog>
    </PageContainer>
  );
}
