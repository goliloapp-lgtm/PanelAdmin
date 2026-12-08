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
import { useLanguage } from "@/contexts/LanguageContext";
import {
  exportRowsToCsv,
  formatEpochDate,
  formatMoney,
} from "@/utils/settlementUtils";

const PAYMENT_CONDITION_LABELS: Record<string, { es: string; en: string }> = {
  cash: { es: "Efectivo", en: "Cash" },
  transfer: { es: "Transferencia Bancaria", en: "Bank Transfer" },
  card: { es: "Tarjeta", en: "Card" },
  credit_15: { es: "Crédito 15 días", en: "Net 15 days" },
  credit15: { es: "Crédito 15 días", en: "Net 15 days" },
  credit_30: { es: "Crédito 30 días", en: "Net 30 days" },
  credit30: { es: "Crédito 30 días", en: "Net 30 days" },
};

const STATUS_CHIP_PROPS: Record<
  B2BInvoicePaymentStatus,
  { labelEs: string; labelEn: string; color: "warning" | "error" | "info" | "success" | "default" }
> = {
  pending: { labelEs: "Pendiente", labelEn: "Pending", color: "warning" },
  overdue: { labelEs: "Vencida", labelEn: "Overdue", color: "error" },
  partially_paid: { labelEs: "Pago parcial", labelEn: "Partial payment", color: "info" },
  paid: { labelEs: "Pagada", labelEn: "Paid", color: "success" },
  anulled: { labelEs: "Anulada", labelEn: "Voided", color: "default" },
};

function FacturacionContent() {
  const { isEn, t } = useLanguage();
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
            t(
              "Tu cuenta no declara países de operación (countryIds). Solicita a un Super Administrador asignarlos.",
              "Your account does not declare operating countries (countryIds). Ask a Super Admin to assign them."
            )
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
            toast.error(
              formatFriendlyError(
                err,
                t("Error cargando empresas B2B.", "Error loading B2B companies."),
                isEn
              )
            );
          }
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadingCompanies(false);
          toast.error(
            formatFriendlyError(
              err,
              t("Error resolviendo alcance por país.", "Error resolving country scope."),
              isEn
            )
          );
        }
      });

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [isEn, t]);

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
        t(
          "No pudimos consultar las facturas de la empresa.",
          "Could not load the company's invoices."
        ),
        isEn
      );
      setInvoicesError(msg);
      setInvoices([]);
      setOutstanding(null);
    } finally {
      setLoadingInvoices(false);
    }
  }, [isEn, t]);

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
      toast.success(isEn ? `Reference ${ref} copied.` : `Referencia ${ref} copiada.`);
    } catch {
      toast.error(t("No pudimos copiar al portapapeles.", "Could not copy to clipboard."));
    }
  };

  const handleExportCsv = () => {
    if (invoices.length === 0) return;
    const companySlug = (selectedCompany?.tradeName || selectedCompanyId || (isEn ? "company" : "empresa"))
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .toLowerCase();
    exportRowsToCsv(
      isEn ? `invoices_${companySlug}.csv` : `facturas_${companySlug}.csv`,
      isEn
        ? [
            "Reference",
            "Cost Center",
            "Period Start",
            "Period End",
            "Issued",
            "Due Date",
            "Currency",
            "Total",
            "Paid",
            "Balance",
            "Document State",
            "Payment Status",
            "Live Link",
          ]
        : [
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
        const chip = STATUS_CHIP_PROPS[inv.status];
        return [
          inv.reference,
          inv.costCentreName,
          formatEpochDate(inv.periodStart, isEn),
          formatEpochDate(inv.periodEnd, isEn),
          formatEpochDate(inv.issuedAtMs, isEn),
          formatEpochDate(inv.dueAtMs, isEn),
          inv.currency,
          inv.total.toFixed(2),
          inv.paidAmount.toFixed(2),
          saldo.toFixed(2),
          inv.state,
          chip ? (isEn ? chip.labelEn : chip.labelEs) : inv.status,
          inv.hasLiveLink ? t("Sí", "Yes") : t("No", "No"),
        ];
      })
    );
    toast.success(t("CSV de facturas descargado.", "Invoices CSV downloaded."));
  };

  const currency = outstanding?.currency || "USD";
  const decimals = outstanding?.currencyDecimals ?? 2;
  const paymentCondInfo = selectedCompany
    ? PAYMENT_CONDITION_LABELS[selectedCompany.paymentCondition]
    : undefined;
  const paymentConditionLabel = selectedCompany
    ? paymentCondInfo
      ? isEn
        ? paymentCondInfo.en
        : paymentCondInfo.es
      : selectedCompany.paymentCondition
    : "";

  return (
    <PageContainer
      title={t("Facturación y Deuda B2B", "B2B Billing & Debt")}
      description={t(
        "Consulta de facturas por centro de costo y deuda acumulada por empresa (CF-105.10)",
        "Invoice lookup by cost center and accumulated debt per company (CF-105.10)"
      )}
    >
      <Stack spacing={3}>
        {/* Header & Selector */}
        <DashboardCard
          title={t("Facturación y Deuda por Empresa", "Billing & Debt by Company")}
          subtitle={t(
            "Una factura por centro de costo y período cerrado. Pagar salda deuda; el techo se reinicia al cierre.",
            "One invoice per cost center and closed period. Paying settles debt; the cap resets at period close."
          )}
          action={
            <Stack direction="row" spacing={1}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<IconDownload size={16} />}
                disabled={invoices.length === 0}
                onClick={handleExportCsv}
              >
                {t("Exportar CSV", "Export CSV")}
              </Button>
              <Button
                variant="contained"
                size="small"
                startIcon={<IconRefresh size={16} />}
                disabled={!selectedCompanyId || loadingInvoices}
                onClick={() => void loadCompanyInvoices(selectedCompanyId)}
              >
                {t("Actualizar", "Refresh")}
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
                    {t("Empresa Corporativa B2B", "B2B Corporate Company")}
                  </InputLabel>
                  <Select
                    labelId="facturacion-company-select"
                    label={t("Empresa Corporativa B2B", "B2B Corporate Company")}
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
                    {t("Razón social:", "Legal name:")}{" "}
                    <strong>{selectedCompany.legalName}</strong> ·{" "}
                    {t("Condición:", "Payment terms:")}{" "}
                    <strong>{paymentConditionLabel}</strong>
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
                            {t("DEUDA TOTAL PENDIENTE", "TOTAL OUTSTANDING DEBT")}
                          </Typography>
                          <Typography variant="h4" fontWeight={700} sx={{ my: 0.5 }}>
                            {formatMoney(outstanding.total, currency, decimals)}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {t("Descuenta abonos aprobados", "Net of approved payments")}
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
                            {t("SALDO VENCIDO", "OVERDUE BALANCE")}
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
                              ? t("factura vencida", "overdue invoice")
                              : t("facturas vencidas", "overdue invoices")}
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>

                    <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                      <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
                        <CardContent>
                          <Typography variant="caption" color="text.secondary" fontWeight={700}>
                            {t("PENDIENTE EN PLAZO", "CURRENT PENDING")}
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
                              ? t("factura vigente", "current invoice")
                              : t("facturas vigentes", "current invoices")}
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>

                    <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                      <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
                        <CardContent>
                          <Typography variant="caption" color="text.secondary" fontWeight={700}>
                            {t("FACTURAS LISTADAS", "LISTED INVOICES")}
                          </Typography>
                          <Typography variant="h4" fontWeight={700} sx={{ my: 0.5 }}>
                            {outstanding.invoiceCount}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {t("Sobre las filas devueltas", "Based on returned rows")}
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>
                  </>
                )}
          </Grid>
        )}

        {/* Tabla de facturas */}
        <DashboardCard title={t("Detalle de Facturas Emitidas", "Issued Invoices Details")}>
          {invoicesError ? (
            <Alert severity="error" icon={<IconAlertTriangle size={20} />}>
              {invoicesError}
            </Alert>
          ) : !selectedCompanyId ? (
            <Typography variant="body2" color="text.secondary">
              {t(
                "Selecciona una empresa para consultar sus facturas y deuda.",
                "Select a company to view its invoices and debt."
              )}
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
                {t(
                  "Esta empresa no registra facturas emitidas",
                  "This company has no issued invoices"
                )}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t(
                  "Las facturas nacen automáticamente al cerrar cada período por centro de costo.",
                  "Invoices are automatically generated when each cost center period closes."
                )}
              </Typography>
            </Box>
          ) : (
            <Stack spacing={2}>
              {invoices.length >= 100 && (
                <Alert severity="info">
                  {t(
                    "Se muestran las 100 facturas más recientes y priorizadas (límite actual de consulta D12).",
                    "Showing the 100 most recent prioritized invoices (current D12 query limit)."
                  )}
                </Alert>
              )}

              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {(
                  [
                    { key: "all", label: isEn ? `All (${invoiceCounts.all})` : `Todas (${invoiceCounts.all})` },
                    { key: "open", label: isEn ? `Unpaid (${invoiceCounts.open})` : `Por pagar (${invoiceCounts.open})` },
                    { key: "overdue", label: isEn ? `Overdue (${invoiceCounts.overdue})` : `Vencidas (${invoiceCounts.overdue})` },
                    { key: "paid", label: isEn ? `Paid (${invoiceCounts.paid})` : `Pagadas (${invoiceCounts.paid})` },
                    { key: "anulled", label: isEn ? `Voided (${invoiceCounts.anulled})` : `Anuladas (${invoiceCounts.anulled})` },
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
                    {t(
                      "No hay facturas en el estado seleccionado.",
                      "No invoices in the selected status."
                    )}
                  </Typography>
                </Box>
              ) : (
                <TableContainer component={Paper} variant="outlined">
                  <Table size="small">
                    <TableHead>
                      <TableRow sx={{ bgcolor: "grey.50" }}>
                        <TableCell>{t("Referencia", "Reference")}</TableCell>
                        <TableCell>{t("Centro de Costo", "Cost Center")}</TableCell>
                        <TableCell>{t("Período", "Period")}</TableCell>
                        <TableCell>{t("Vencimiento", "Due Date")}</TableCell>
                        <TableCell align="right">{t("Total", "Total")}</TableCell>
                        <TableCell align="right">{t("Pagado", "Paid")}</TableCell>
                        <TableCell align="right">{t("Saldo", "Balance")}</TableCell>
                        <TableCell>{t("Estado", "Status")}</TableCell>
                        <TableCell align="center">{t("Link n1co", "n1co Link")}</TableCell>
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
                                <Tooltip title={t("Copiar referencia", "Copy reference")}>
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
                              {formatEpochDate(inv.periodStart, isEn)} – {formatEpochDate(inv.periodEnd, isEn)}
                            </TableCell>
                            <TableCell>{formatEpochDate(inv.dueAtMs, isEn)}</TableCell>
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
                                label={isEn ? chip.labelEn : chip.labelEs}
                                color={chip.color}
                                size="small"
                                variant="outlined"
                              />
                            </TableCell>
                            <TableCell align="center">
                              {inv.hasLiveLink ? (
                                <Chip
                                  icon={<IconLink size={13} />}
                                  label={t("Activo", "Active")}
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

function FacturacionFallback() {
  const { t } = useLanguage();
  return (
    <PageContainer
      title={t("Facturación B2B", "B2B Billing")}
      description={t("Cargando...", "Loading...")}
    >
      <Skeleton variant="rectangular" height={240} />
    </PageContainer>
  );
}

export default function FacturacionPage() {
  return (
    <Suspense fallback={<FacturacionFallback />}>
      <FacturacionContent />
    </Suspense>
  );
}
