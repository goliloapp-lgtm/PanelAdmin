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
import {
  exportRowsToCsv,
  formatEpochDateTime,
  formatMoney,
  isUsableReceiptUrl,
} from "@/utils/settlementUtils";

export default function TransferenciasPage() {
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
        "No pudimos consultar la bandeja de transferencias pendientes."
      );
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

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
        `Transferencia aprobada (${res.data.invoiceReference} → ${res.data.invoiceStatus}).`
      );
      setApproveTarget(null);
      await loadPendingTransfers();
    } catch (err: any) {
      toast.error(
        formatFriendlyError(err, "No pudimos aprobar la transferencia.")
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
          ? " Aviso por correo encolado para la empresa."
          : res.data.notice
          ? ` (El rechazo quedó guardado; estado de correo: ${res.data.notice}).`
          : "";
      toast.success(
        `Transferencia rechazada para ${res.data.invoiceReference}.${noticeSuffix}`
      );
      setRejectTarget(null);
      setRejectReason("");
      await loadPendingTransfers();
    } catch (err: any) {
      toast.error(
        formatFriendlyError(err, "No pudimos rechazar la transferencia.")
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
      "transferencias_pendientes_b2b.csv",
      [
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
        formatEpochDateTime(p.reportedAtMs),
        p.companyId,
        companyNameMap[p.companyId] || p.companyId,
        p.countryId,
        p.invoiceReference,
        p.declaredReference,
        p.amount.toFixed(2),
        isUsableReceiptUrl(p.receiptUrl) ? p.receiptUrl : "Sin comprobante",
      ])
    );
    toast.success("CSV de transferencias exportado.");
  };

  return (
    <PageContainer
      title="Conciliación de Transferencias B2B"
      description="Bandeja de pagos por transferencia pendientes de aprobación (CF-105.9)"
    >
      <DashboardCard
        title="Transferencias Bancarias Pendientes de Validación"
        subtitle="Cola ordenada por orden de llegada (más antigua primero). Aprobar salda la factura; rechazar mantiene la deuda y avisa a la empresa."
        action={
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              size="small"
              startIcon={<IconDownload size={16} />}
              disabled={payments.length === 0}
              onClick={handleExportCsv}
            >
              Exportar CSV
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<IconRefresh size={16} />}
              disabled={loading}
              onClick={() => void loadPendingTransfers()}
            >
              Actualizar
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
              No hay transferencias pendientes por revisar
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Todas las declaraciones de transferencia en tus países de operación han
              sido atendidas.
            </Typography>
          </Box>
        ) : (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: "grey.50" }}>
                  <TableCell>Reportado el</TableCell>
                  <TableCell>Empresa</TableCell>
                  <TableCell>País</TableCell>
                  <TableCell>Factura</TableCell>
                  <TableCell>Ref. Declarada</TableCell>
                  <TableCell align="right">Importe</TableCell>
                  <TableCell>Comprobante</TableCell>
                  <TableCell align="right">Decisión</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {payments.map((pay) => {
                  const usableReceipt = isUsableReceiptUrl(pay.receiptUrl);
                  return (
                    <TableRow key={pay.paymentId} hover>
                      <TableCell>{formatEpochDateTime(pay.reportedAtMs)}</TableCell>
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
                            Ver comprobante
                          </Button>
                        ) : (
                          <Chip label="Sin comprobante" size="small" />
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
                            Aprobar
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
                            Rechazar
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
        <DialogTitle>Confirmar Aprobación de Transferencia</DialogTitle>
        <DialogContent>
          <DialogContentText>
            ¿Confirmas que el banco acreditó{" "}
            <strong>
              {approveTarget ? formatMoney(approveTarget.amount, "USD") : ""}
            </strong>{" "}
            con referencia{" "}
            <strong>{approveTarget?.declaredReference}</strong> para saldar la factura{" "}
            <strong>{approveTarget?.invoiceReference}</strong>?
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={submittingDecision}
            onClick={() => setApproveTarget(null)}
          >
            Cancelar
          </Button>
          <Button
            variant="contained"
            color="success"
            disabled={submittingDecision}
            onClick={() => void handleConfirmApprove()}
          >
            {submittingDecision ? "Aprobando..." : "Aprobar y Saldar Factura"}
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
        <DialogTitle>Rechazar Transferencia Declarada</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            La factura <strong>{rejectTarget?.invoiceReference}</strong> permanecerá
            impaga y se enviará un aviso a la empresa indicando el motivo del rechazo.
          </DialogContentText>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={2}
            label="Motivo del rechazo *"
            placeholder="Ej. El comprobante no coincide con el importe o referencia bancaria inexistente"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button
            disabled={submittingDecision}
            onClick={() => setRejectTarget(null)}
          >
            Cancelar
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={submittingDecision || !rejectReason.trim()}
            onClick={() => void handleConfirmReject()}
          >
            {submittingDecision ? "Rechazando..." : "Confirmar Rechazo"}
          </Button>
        </DialogActions>
      </Dialog>
    </PageContainer>
  );
}
