"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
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
  Tooltip,
  Typography,
} from "@mui/material";
import {
  IconAlertTriangle,
  IconCopy,
  IconDownload,
  IconFileInvoice,
  IconLink,
  IconRefresh,
} from "@tabler/icons-react";
import toast from "react-hot-toast";
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import DashboardCard from "@/app/(DashboardLayout)/components/shared/DashboardCard";
import { B2BCompany } from "@/types/b2b";
import {
  getOperatingCountriesFromClaims,
  subscribeToB2BCompaniesByCountries,
} from "@/services/b2b";
import {
  B2BInvoicePaymentStatus,
  listCompanyInvoicesForPlatformCallable,
  PlatformB2BInvoiceRow,
  PlatformDebtSummary,
} from "@/utils/functions";
import { formatFriendlyError } from "@/utils/friendlyError";
import {
  exportRowsToCsv,
  formatEpochDate,
  formatMoney,
} from "@/utils/settlementUtils";

const STATUS_CHIP_PROPS: Record<
  B2BInvoicePaymentStatus,
  { label: string; color: "warning" | "error" | "info" | "success" | "default" }
> = {
  pending: { label: "Pendiente", color: "warning" },
  overdue: { label: "Vencida", color: "error" },
  partially_paid: { label: "Pago parcial", color: "info" },
  paid: { label: "Pagada", color: "success" },
  anulled: { label: "Anulada", color: "default" },
};

function FacturacionContent() {
  const searchParams = useSearchParams();
  const initialCompanyId = searchParams.get("companyId") || "";

  const [companies, setCompanies] = useState<B2BCompany[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>(initialCompanyId);
  const [loadingCompanies, setLoadingCompanies] = useState(true);
  const [scopeNotice, setScopeNotice] = useState<string | null>(null);

  const [invoices, setInvoices] = useState<PlatformB2BInvoiceRow[]>([]);
  const [outstanding, setOutstanding] = useState<PlatformDebtSummary | null>(null);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "open" | "overdue" | "paid" | "anulled"
  >("all");

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    getOperatingCountriesFromClaims()
      .then((operatingCountries) => {
        if (cancelled) return;
        if (operatingCountries.length === 0) {
          setScopeNotice(
            "Tu cuenta no declara países de operación (countryIds). Solicita a un Super Administrador asignarlos."
          );
          setLoadingCompanies(false);
          return;
        }

        unsubscribe = subscribeToB2BCompaniesByCountries(
          operatingCountries,
          (list) => {
            setCompanies(list);
            setLoadingCompanies(false);
            setSelectedCompanyId((prev) => {
              if (prev) return prev;
              return list[0]?.id || "";
            });
          },
          (err) => {
            setLoadingCompanies(false);
            toast.error(formatFriendlyError(err, "Error cargando empresas B2B."));
          }
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadingCompanies(false);
          toast.error(formatFriendlyError(err, "Error resolviendo alcance por país."));
        }
      });

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const loadCompanyInvoices = useCallback(async (companyId: string) => {
    if (!companyId) {
      setInvoices([]);
      setOutstanding(null);
      return;
    }
    setLoadingInvoices(true);
    setInvoicesError(null);
    setOutstanding(null);
    try {
      const res = await listCompanyInvoicesForPlatformCallable({
        companyId,
        limit: 100,
      });
      setInvoices(res.data.invoices || []);
      setOutstanding(res.data.outstanding);
    } catch (err: any) {
      const msg = formatFriendlyError(
        err,
        "No pudimos consultar las facturas de la empresa."
      );
      setInvoicesError(msg);
      setInvoices([]);
      setOutstanding(null);
    } finally {
      setLoadingInvoices(false);
    }
  }, []);

  useEffect(() => {
    if (selectedCompanyId) {
      void loadCompanyInvoices(selectedCompanyId);
    }
  }, [selectedCompanyId, loadCompanyInvoices]);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === selectedCompanyId),
    [companies, selectedCompanyId]
  );

  const invoiceCounts = useMemo(() => {
    const open = invoices.filter(
      (i) => i.status === "pending" || i.status === "overdue" || i.status === "partially_paid"
    ).length;
    const overdue = invoices.filter((i) => i.status === "overdue").length;
    const paid = invoices.filter((i) => i.status === "paid").length;
    const anulled = invoices.filter((i) => i.status === "anulled").length;
    return { all: invoices.length, open, overdue, paid, anulled };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    if (statusFilter === "all") return invoices;
    if (statusFilter === "open") {
      return invoices.filter(
        (i) => i.status === "pending" || i.status === "overdue" || i.status === "partially_paid"
      );
    }
    return invoices.filter((i) => i.status === statusFilter);
  }, [invoices, statusFilter]);

  const handleCopyRef = async (ref: string) => {
    try {
      await navigator.clipboard.writeText(ref);
      toast.success(`Referencia ${ref} copiada.`);
    } catch {
      toast.error("No pudimos copiar al portapapeles.");
    }
  };

  const handleExportCsv = () => {
    if (invoices.length === 0) return;
    const companySlug = (selectedCompany?.tradeName || selectedCompanyId || "empresa")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .toLowerCase();
    exportRowsToCsv(
      `facturas_${companySlug}.csv`,
      [
        "Referencia",
        "Centro de Costo",
        "Inicio Periodo",
        "Fin Periodo",
        "Emision",
        "Vencimiento",
        "Moneda",
        "Total",
        "Pagado",
        "Saldo",
        "Estado Documento",
        "Estado Pago",
        "Link Vivo",
      ],
      invoices.map((inv) => {
        const saldo = Math.max(0, Number(inv.total || 0) - Number(inv.paidAmount || 0));
        return [
          inv.reference,
          inv.costCentreName,
          formatEpochDate(inv.periodStart),
          formatEpochDate(inv.periodEnd),
          formatEpochDate(inv.issuedAtMs),
          formatEpochDate(inv.dueAtMs),
          inv.currency,
          inv.total.toFixed(2),
          inv.paidAmount.toFixed(2),
          saldo.toFixed(2),
          inv.state,
          STATUS_CHIP_PROPS[inv.status]?.label || inv.status,
          inv.hasLiveLink ? "Sí" : "No",
        ];
      })
    );
    toast.success("CSV de facturas descargado.");
  };

  const currency = outstanding?.currency || "USD";
  const decimals = outstanding?.currencyDecimals ?? 2;

  return (
    <PageContainer
      title="Facturación y Deuda B2B"
      description="Consulta de facturas por centro de costo y deuda acumulada por empresa (CF-105.10)"
    >
      <Stack spacing={3}>
        {/* Header & Selector */}
        <DashboardCard
          title="Facturación y Deuda por Empresa"
          subtitle="Una factura por centro de costo y período cerrado. Pagar salda deuda; el techo se reinicia al cierre."
          action={
            <Stack direction="row" spacing={1}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<IconDownload size={16} />}
                disabled={invoices.length === 0}
                onClick={handleExportCsv}
              >
                Exportar CSV
              </Button>
              <Button
                variant="contained"
                size="small"
                startIcon={<IconRefresh size={16} />}
                disabled={!selectedCompanyId || loadingInvoices}
                onClick={() => void loadCompanyInvoices(selectedCompanyId)}
              >
                Actualizar
              </Button>
            </Stack>
          }
        >
          <Stack spacing={2}>
            {scopeNotice && <Alert severity="warning">{scopeNotice}</Alert>}

            <Grid container spacing={2} alignItems="center">
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth size="small" disabled={loadingCompanies}>
                  <InputLabel id="facturacion-company-select">
                    Empresa Corporativa B2B
                  </InputLabel>
                  <Select
                    labelId="facturacion-company-select"
                    label="Empresa Corporativa B2B"
                    value={selectedCompanyId}
                    onChange={(e) => setSelectedCompanyId(e.target.value)}
                  >
                    {companies.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.tradeName} ({c.countryId?.toUpperCase() || "SV"}) — {c.id}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                {selectedCompany && (
                  <Typography variant="body2" color="text.secondary">
                    Razón social: <strong>{selectedCompany.legalName}</strong> · Condición:{" "}
                    <strong>{selectedCompany.paymentCondition}</strong>
                  </Typography>
                )}
              </Grid>
            </Grid>
          </Stack>
        </DashboardCard>

        {/* KPIs Outstanding (Skeleton mientras carga, NUNCA 0) */}
        {selectedCompanyId && (
          <Grid container spacing={2}>
            {loadingInvoices || (!outstanding && !invoicesError)
              ? [0, 1, 2, 3].map((i) => (
                  <Grid key={i} size={{ xs: 12, sm: 6, md: 3 }}>
                    <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
                      <CardContent>
                        <Skeleton variant="text" width="60%" />
                        <Skeleton variant="text" width="45%" height={36} />
                        <Skeleton variant="text" width="70%" />
                      </CardContent>
                    </Card>
                  </Grid>
                ))
              : outstanding && (
                  <>
                    <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                      <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
                        <CardContent>
                          <Typography variant="caption" color="text.secondary" fontWeight={700}>
                            DEUDA TOTAL PENDIENTE
                          </Typography>
                          <Typography variant="h4" fontWeight={700} sx={{ my: 0.5 }}>
                            {formatMoney(outstanding.total, currency, decimals)}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Descuenta abonos aprobados
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>

                    <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                      <Card
                        elevation={0}
                        sx={{
                          border: "1px solid",
                          borderColor:
                            outstanding.overdueTotal > 0 ? "error.main" : "divider",
                          bgcolor:
                            outstanding.overdueTotal > 0 ? "error.light" : "background.paper",
                        }}
                      >
                        <CardContent>
                          <Typography variant="caption" color="text.secondary" fontWeight={700}>
                            SALDO VENCIDO
                          </Typography>
                          <Typography
                            variant="h4"
                            fontWeight={700}
                            color={
                              outstanding.overdueTotal > 0 ? "error.main" : "success.main"
                            }
                            sx={{ my: 0.5 }}
                          >
                            {formatMoney(outstanding.overdueTotal, currency, decimals)}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {outstanding.overdueCount}{" "}
                            {outstanding.overdueCount === 1
                              ? "factura vencida"
                              : "facturas vencidas"}
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>

                    <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                      <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
                        <CardContent>
                          <Typography variant="caption" color="text.secondary" fontWeight={700}>
                            PENDIENTE EN PLAZO
                          </Typography>
                          <Typography
                            variant="h4"
                            fontWeight={700}
                            color="primary.main"
                            sx={{ my: 0.5 }}
                          >
                            {formatMoney(outstanding.pendingTotal, currency, decimals)}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {outstanding.pendingCount}{" "}
                            {outstanding.pendingCount === 1
                              ? "factura vigente"
                              : "facturas vigentes"}
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>

                    <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                      <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
                        <CardContent>
                          <Typography variant="caption" color="text.secondary" fontWeight={700}>
                            FACTURAS LISTADAS
                          </Typography>
                          <Typography variant="h4" fontWeight={700} sx={{ my: 0.5 }}>
                            {outstanding.invoiceCount}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Sobre las filas devueltas
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>
                  </>
                )}
          </Grid>
        )}

        {/* Tabla de facturas */}
        <DashboardCard title="Detalle de Facturas Emitidas">
          {invoicesError ? (
            <Alert severity="error" icon={<IconAlertTriangle size={20} />}>
              {invoicesError}
            </Alert>
          ) : !selectedCompanyId ? (
            <Typography variant="body2" color="text.secondary">
              Selecciona una empresa para consultar sus facturas y deuda.
            </Typography>
          ) : loadingInvoices ? (
            <Stack spacing={1}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} variant="rectangular" height={44} />
              ))}
            </Stack>
          ) : invoices.length === 0 ? (
            <Box textAlign="center" py={5}>
              <IconFileInvoice size={40} color="#94A3B8" />
              <Typography variant="subtitle1" fontWeight={600} sx={{ mt: 1 }}>
                Esta empresa no registra facturas emitidas
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Las facturas nacen automáticamente al cerrar cada período por centro de costo.
              </Typography>
            </Box>
          ) : (
            <Stack spacing={2}>
              {invoices.length >= 100 && (
                <Alert severity="info">
                  Se muestran las 100 facturas más recientes y priorizadas (límite actual de
                  consulta D12).
                </Alert>
              )}

              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {(
                  [
                    { key: "all", label: `Todas (${invoiceCounts.all})` },
                    { key: "open", label: `Por pagar (${invoiceCounts.open})` },
                    { key: "overdue", label: `Vencidas (${invoiceCounts.overdue})` },
                    { key: "paid", label: `Pagadas (${invoiceCounts.paid})` },
                    { key: "anulled", label: `Anuladas (${invoiceCounts.anulled})` },
                  ] as const
                ).map((tab) => (
                  <Chip
                    key={tab.key}
                    label={tab.label}
                    clickable
                    color={statusFilter === tab.key ? "primary" : "default"}
                    variant={statusFilter === tab.key ? "filled" : "outlined"}
                    onClick={() => setStatusFilter(tab.key)}
                  />
                ))}
              </Stack>

              {filteredInvoices.length === 0 ? (
                <Box textAlign="center" py={4}>
                  <Typography variant="body2" color="text.secondary">
                    No hay facturas en el estado seleccionado.
                  </Typography>
                </Box>
              ) : (
                <TableContainer component={Paper} variant="outlined">
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ bgcolor: "grey.50" }}>
                        <TableCell>Referencia</TableCell>
                        <TableCell>Centro de Costo</TableCell>
                        <TableCell>Período</TableCell>
                        <TableCell>Vencimiento</TableCell>
                        <TableCell align="right">Total</TableCell>
                        <TableCell align="right">Pagado</TableCell>
                        <TableCell align="right">Saldo</TableCell>
                        <TableCell>Estado</TableCell>
                        <TableCell align="center">Link n1co</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredInvoices.map((inv) => {
                        const saldo = Math.max(
                          0,
                          Number(inv.total || 0) - Number(inv.paidAmount || 0)
                        );
                        const chip = STATUS_CHIP_PROPS[inv.status] || STATUS_CHIP_PROPS.pending;
                        return (
                          <TableRow key={inv.reference} hover>
                            <TableCell>
                              <Stack direction="row" spacing={0.5} alignItems="center">
                                <Typography variant="body2" fontFamily="monospace" fontWeight={600}>
                                  {inv.reference}
                                </Typography>
                                <Tooltip title="Copiar referencia">
                                  <Button
                                    size="small"
                                    sx={{ minWidth: 28, p: 0.5 }}
                                    onClick={() => void handleCopyRef(inv.reference)}
                                  >
                                    <IconCopy size={14} />
                                  </Button>
                                </Tooltip>
                              </Stack>
                            </TableCell>
                            <TableCell>{inv.costCentreName}</TableCell>
                            <TableCell>
                              {formatEpochDate(inv.periodStart)} – {formatEpochDate(inv.periodEnd)}
                            </TableCell>
                            <TableCell>{formatEpochDate(inv.dueAtMs)}</TableCell>
                            <TableCell align="right">
                              {formatMoney(inv.total, inv.currency)}
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2" color="success.main" fontWeight={600}>
                                {formatMoney(inv.paidAmount, inv.currency)}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2" fontWeight={700}>
                                {formatMoney(saldo, inv.currency)}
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
                            <TableCell align="center">
                              {inv.hasLiveLink ? (
                                <Chip
                                  icon={<IconLink size={13} />}
                                  label="Activo"
                                  size="small"
                                  color="info"
                                  variant="outlined"
                                />
                              ) : (
                                <Typography variant="caption" color="text.secondary">
                                  —
                                </Typography>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Stack>
          )}
        </DashboardCard>
      </Stack>
    </PageContainer>
  );
}

export default function FacturacionPage() {
  return (
    <Suspense
      fallback={
        <PageContainer title="Facturación B2B" description="Cargando...">
          <Skeleton variant="rectangular" height={240} />
        </PageContainer>
      }
    >
      <FacturacionContent />
    </Suspense>
  );
}
