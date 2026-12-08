"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Paper,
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
  IconCheck,
  IconDownload,
  IconExternalLink,
  IconRefresh,
  IconWallet,
  IconX,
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
  approveBankTransferPaymentCallable,
  listPendingBankTransfersCallable,
  PendingBankTransferRow,
  rejectBankTransferPaymentCallable,
} from "@/utils/functions";
import { formatFriendlyError } from "@/utils/friendlyError";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  exportRowsToCsv,
  formatEpochDateTime,
  formatMoney,
  isUsableReceiptUrl,
} from "@/utils/settlementUtils";

export default function TransferenciasPage() {
  const { isEn, t } = useLanguage();
  const [payments, setPayments] = useState<PendingBankTransferRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [companies, setCompanies] = useState<B2BCompany[]>([]);

  // Diálogo de aprobación
  const [approveTarget, setApproveTarget] = useState<PendingBankTransferRow | null>(null);
  const [submittingDecision, setSubmittingDecision] = useState(false);

  // Diálogo de rechazo
  const [rejectTarget, setRejectTarget] = useState<PendingBankTransferRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    getOperatingCountriesFromClaims()
      .then((countries) => {
        if (cancelled || countries.length === 0) return;
        unsubscribe = subscribeToB2BCompaniesByCountries(countries, (list) => {
          setCompanies(list);
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const companyNameMap = useMemo(() => {
    const dict: Record<string, string> = {};
    companies.forEach((c) => {
      dict[c.id] = c.tradeName;
    });
    return dict;
  }, [companies]);

  const loadPendingTransfers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await listPendingBankTransfersCallable({ limit: 100 });
      setPayments(res.data.payments || []);
    } catch (err: any) {
      const msg = formatFriendlyError(
        err,
        t(
          "No pudimos consultar la bandeja de transferencias pendientes.",
          "Could not load the pending bank transfers queue."
        ),
        isEn
      );
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [isEn, t]);

  useEffect(() => {
    void loadPendingTransfers();
  }, [loadPendingTransfers]);

  const handleConfirmApprove = async () => {
    if (!approveTarget || submittingDecision) return;
    setSubmittingDecision(true);
    try {
      const res = await approveBankTransferPaymentCallable({
        paymentId: approveTarget.paymentId,
      });
      toast.success(
        isEn
          ? `Transfer approved (${res.data.invoiceReference} → ${res.data.invoiceStatus}).`
          : `Transferencia aprobada (${res.data.invoiceReference} → ${res.data.invoiceStatus}).`
      );
      setApproveTarget(null);
      await loadPendingTransfers();
    } catch (err: any) {
      toast.error(
        formatFriendlyError(
          err,
          t("No pudimos aprobar la transferencia.", "Could not approve the bank transfer."),
          isEn
        )
      );
      if (String(err?.code || "").includes("failed-precondition")) {
        setApproveTarget(null);
        await loadPendingTransfers();
      }
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget || !rejectReason.trim() || submittingDecision) return;
    setSubmittingDecision(true);
    try {
      const res = await rejectBankTransferPaymentCallable({
        paymentId: rejectTarget.paymentId,
        reason: rejectReason.trim(),
      });
      const noticeSuffix =
        res.data.notice === "queued"
          ? t(
              " Aviso por correo encolado para la empresa.",
              " Email notification queued for the company."
            )
          : res.data.notice
          ? isEn
            ? ` (Rejection saved; email status: ${res.data.notice}).`
            : ` (El rechazo quedó guardado; estado de correo: ${res.data.notice}).`
          : "";
      toast.success(
        (isEn
          ? `Transfer rejected for ${res.data.invoiceReference}.`
          : `Transferencia rechazada para ${res.data.invoiceReference}.`) +
          noticeSuffix
      );
      setRejectTarget(null);
      setRejectReason("");
      await loadPendingTransfers();
    } catch (err: any) {
      toast.error(
        formatFriendlyError(
          err,
          t("No pudimos rechazar la transferencia.", "Could not reject the bank transfer."),
          isEn
        )
      );
      if (String(err?.code || "").includes("failed-precondition")) {
        setRejectTarget(null);
        setRejectReason("");
        await loadPendingTransfers();
      }
    } finally {
      setSubmittingDecision(false);
    }
  };

  const handleExportCsv = () => {
    if (payments.length === 0) return;
    exportRowsToCsv(
      isEn ? "pending_b2b_transfers.csv" : "transferencias_pendientes_b2b.csv",
      isEn
        ? [
            "Payment ID",
            "Reported Date",
            "Company ID",
            "Company Name",
            "Country",
            "Invoice",
            "Declared Ref",
            "Amount USD",
            "Receipt",
          ]
        : [
            "ID Pago",
            "Fecha Reporte",
            "Empresa ID",
            "Empresa Nombre",
            "País",
            "Factura",
            "Ref Declarada",
            "Monto USD",
            "Comprobante",
          ],
      payments.map((p) => [
        p.paymentId,
        formatEpochDateTime(p.reportedAtMs, isEn),
        p.companyId,
        companyNameMap[p.companyId] || p.companyId,
        p.countryId,
        p.invoiceReference,
        p.declaredReference,
        p.amount.toFixed(2),
        isUsableReceiptUrl(p.receiptUrl) ? p.receiptUrl : t("Sin comprobante", "No receipt"),
      ])
    );
    toast.success(t("CSV de transferencias exportado.", "Transfers CSV exported."));
  };

  return (
    <PageContainer
      title={t("Conciliación de Transferencias B2B", "B2B Bank Transfer Reconciliation")}
      description={t(
        "Bandeja de pagos por transferencia pendientes de aprobación (CF-105.9)",
        "Queue of bank transfer payments pending approval (CF-105.9)"
      )}
    >
      <DashboardCard
        title={t(
          "Transferencias Bancarias Pendientes de Validación",
          "Bank Transfers Pending Validation"
        )}
        subtitle={t(
          "Cola ordenada por orden de llegada (más antigua primero). Aprobar salda la factura; rechazar mantiene la deuda y avisa a la empresa.",
          "Queue ordered by arrival (oldest first). Approving settles the invoice; rejecting keeps the balance due and notifies the company."
        )}
        action={
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              size="small"
              startIcon={<IconDownload size={16} />}
              disabled={payments.length === 0}
              onClick={handleExportCsv}
            >
              {t("Exportar CSV", "Export CSV")}
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<IconRefresh size={16} />}
              disabled={loading}
              onClick={() => void loadPendingTransfers()}
            >
              {t("Actualizar", "Refresh")}
            </Button>
          </Stack>
        }
      >
        {loadError ? (
          <Alert severity="error">{loadError}</Alert>
        ) : loading ? (
          <Stack spacing={1}>
            {[0, 1, 2].map((idx) => (
              <Skeleton key={idx} variant="rectangular" height={48} />
            ))}
          </Stack>
        ) : payments.length === 0 ? (
          <Box textAlign="center" py={6}>
            <IconWallet size={40} color="#94A3B8" />
            <Typography variant="subtitle1" fontWeight={600} sx={{ mt: 1 }}>
              {t(
                "No hay transferencias pendientes por revisar",
                "No pending transfers to review"
              )}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t(
                "Todas las declaraciones de transferencia en tus países de operación han sido atendidas.",
                "All bank transfer declarations in your operating countries have been processed."
              )}
            </Typography>
          </Box>
        ) : (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: "grey.50" }}>
                  <TableCell>{t("Reportado el", "Reported On")}</TableCell>
                  <TableCell>{t("Empresa", "Company")}</TableCell>
                  <TableCell>{t("País", "Country")}</TableCell>
                  <TableCell>{t("Factura", "Invoice")}</TableCell>
                  <TableCell>{t("Ref. Declarada", "Declared Ref.")}</TableCell>
                  <TableCell align="right">{t("Importe", "Amount")}</TableCell>
                  <TableCell>{t("Comprobante", "Receipt")}</TableCell>
                  <TableCell align="right">{t("Decisión", "Decision")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {payments.map((pay) => {
                  const usableReceipt = isUsableReceiptUrl(pay.receiptUrl);
                  return (
                    <TableRow key={pay.paymentId} hover>
                      <TableCell>{formatEpochDateTime(pay.reportedAtMs, isEn)}</TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {companyNameMap[pay.companyId] || pay.companyId}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" fontFamily="monospace">
                          {pay.companyId}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={pay.countryId.toUpperCase()}
                          size="small"
                          variant="outlined"
                        />
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/Facturacion?companyId=${pay.companyId}`}
                          style={{ fontFamily: "monospace", fontWeight: 600 }}
                        >
                          {pay.invoiceReference}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontFamily="monospace">
                          {pay.declaredReference}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={700}>
                          {formatMoney(pay.amount, "USD")}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        {usableReceipt ? (
                          <Button
                            size="small"
                            variant="outlined"
                            endIcon={<IconExternalLink size={14} />}
                            href={pay.receiptUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {t("Ver comprobante", "View receipt")}
                          </Button>
                        ) : (
                          <Chip label={t("Sin comprobante", "No receipt")} size="small" />
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={1} justifyContent="flex-end">
                          <Button
                            size="small"
                            variant="contained"
                            color="success"
                            startIcon={<IconCheck size={14} />}
                            onClick={() => setApproveTarget(pay)}
                          >
                            {t("Aprobar", "Approve")}
                          </Button>
                          <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            startIcon={<IconX size={14} />}
                            onClick={() => {
                              setRejectReason("");
                              setRejectTarget(pay);
                            }}
                          >
                            {t("Rechazar", "Reject")}
                          </Button>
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

      {/* Dialog Aprobar */}
      <Dialog
        open={Boolean(approveTarget)}
        onClose={() => !submittingDecision && setApproveTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {t("Confirmar Aprobación de Transferencia", "Confirm Bank Transfer Approval")}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {isEn ? (
              <>
                Confirm that the bank credited{" "}
                <strong>
                  {approveTarget ? formatMoney(approveTarget.amount, "USD") : ""}
                </strong>{" "}
                with reference{" "}
                <strong>{approveTarget?.declaredReference}</strong> to settle invoice{" "}
                <strong>{approveTarget?.invoiceReference}</strong>?
              </>
            ) : (
              <>
                ¿Confirmas que el banco acreditó{" "}
                <strong>
                  {approveTarget ? formatMoney(approveTarget.amount, "USD") : ""}
                </strong>{" "}
                con referencia{" "}
                <strong>{approveTarget?.declaredReference}</strong> para saldar la factura{" "}
                <strong>{approveTarget?.invoiceReference}</strong>?
              </>
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={submittingDecision}
            onClick={() => setApproveTarget(null)}
          >
            {t("Cancelar", "Cancel")}
          </Button>
          <Button
            variant="contained"
            color="success"
            disabled={submittingDecision}
            onClick={() => void handleConfirmApprove()}
          >
            {submittingDecision
              ? t("Aprobando...", "Approving...")
              : t("Aprobar y Saldar Factura", "Approve & Settle Invoice")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog Rechazar */}
      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => !submittingDecision && setRejectTarget(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {t("Rechazar Transferencia Declarada", "Reject Declared Transfer")}
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            {isEn ? (
              <>
                Invoice <strong>{rejectTarget?.invoiceReference}</strong> will remain
                unpaid and a notice will be sent to the company stating the rejection reason.
              </>
            ) : (
              <>
                La factura <strong>{rejectTarget?.invoiceReference}</strong> permanecerá
                impaga y se enviará un aviso a la empresa indicando el motivo del rechazo.
              </>
            )}
          </DialogContentText>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={2}
            label={t("Motivo del rechazo *", "Rejection reason *")}
            placeholder={t(
              "Ej. El comprobante no coincide con el importe o referencia bancaria inexistente",
              "E.g. Receipt does not match amount or bank reference does not exist"
            )}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button
            disabled={submittingDecision}
            onClick={() => setRejectTarget(null)}
          >
            {t("Cancelar", "Cancel")}
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={submittingDecision || !rejectReason.trim()}
            onClick={() => void handleConfirmReject()}
          >
            {submittingDecision
              ? t("Rechazando...", "Rejecting...")
              : t("Confirmar Rechazo", "Confirm Rejection")}
          </Button>
        </DialogActions>
      </Dialog>
    </PageContainer>
  );
}
