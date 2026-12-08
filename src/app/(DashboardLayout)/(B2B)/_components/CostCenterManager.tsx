"use client";

import React, { useState, useEffect } from "react";
import {
  Card,
  CardContent,
  Typography,
  Stack,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Grid,
  LinearProgress,
  Chip,
  Box,
  Switch,
  FormControlLabel,
  Alert,
  Divider,
  MenuItem,
} from "@mui/material";
import {
  IconPlus,
  IconBuildingCommunity,
  IconEdit,
  IconHistory,
} from "@tabler/icons-react";
import CustomTextField from "@/app/(DashboardLayout)/components/forms/theme-elements/CustomTextField";
import { BillingCadenceDocument, CostCenter, LimitRequest } from "@/types/b2b";
import {
  getBillingCadences,
  getCostCenters,
  createCostCenter,
  updateCostCenter,
  getLimitRequests,
  recordLimitRequestAudit,
} from "@/services/b2b";
import toast from "react-hot-toast";
import { formatFriendlyError } from "@/utils/friendlyError";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  formatCadenceLabel,
  formatPendingCadenceLabel,
} from "@/utils/cadenceUtils";

interface CostCenterManagerProps {
  companyId: string;
  /**
   * País de la empresa, resuelto por la pantalla de detalle. Obligatorio: sin
   * él `getCostCenters`, `createCostCenter` y `updateCostCenter` completan
   * "sv" y leen y escriben los centros de costo de otra empresa.
   */
  countryCode: string;
}

export const CostCenterManager: React.FC<CostCenterManagerProps> = ({
  companyId,
  countryCode,
}) => {
  const { isEn, t } = useLanguage();
  const [costCenters, setCostCenters] = useState<CostCenter[]>([]);
  const [limitRequests, setLimitRequests] = useState<LimitRequest[]>([]);
  const [loading, setLoading] = useState(true);

  // Create / Edit Modal
  const [openModal, setOpenModal] = useState(false);
  const [editingCenter, setEditingCenter] = useState<CostCenter | null>(null);
  const [name, setName] = useState("");
  const [department, setDepartment] = useState("");
  const [isUnlimited, setIsUnlimited] = useState(false);
  const [budgetLimitInput, setBudgetLimitInput] = useState<string>("2500");
  const [budgetPeriodInput, setBudgetPeriodInput] = useState<string>("");
  const [cadences, setCadences] = useState<BillingCadenceDocument[]>([]);
  const [changeReason, setChangeReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchCostCentersAndAudit = async () => {
    try {
      setLoading(true);
      const [centersData, auditData, cadencesData] = await Promise.all([
        getCostCenters(companyId, countryCode),
        getLimitRequests(companyId, countryCode),
        getBillingCadences(),
      ]);
      setCostCenters(centersData);
      setLimitRequests(auditData);
      if (cadencesData.length > 0) {
        setCadences(cadencesData.filter((c) => c.selectable !== false && c.active !== false));
      }
    } catch (err) {
      console.error("Error fetching cost centers:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (companyId) {
      fetchCostCentersAndAudit();
    }
  }, [companyId, countryCode]);

  const handleOpenCreate = () => {
    setEditingCenter(null);
    setName("");
    setDepartment("");
    setIsUnlimited(false);
    setBudgetLimitInput("2500");
    setBudgetPeriodInput("");
    setChangeReason("");
    setOpenModal(true);
  };

  const handleOpenEdit = (cc: CostCenter) => {
    setEditingCenter(cc);
    setName(cc.name);
    setDepartment(cc.name);
    const unlimited = cc.budgetLimit === null || cc.budgetLimit === undefined;
    setIsUnlimited(unlimited);
    setBudgetLimitInput(unlimited ? "" : String(cc.budgetLimit));
    setBudgetPeriodInput(cc.budgetPeriod || "");
    setChangeReason(
      t(
        "Ajuste directo de techo corporativo (CF-81)",
        "Direct corporate cap adjustment (CF-81)"
      )
    );
    setOpenModal(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error(
        t(
          "Por favor ingresa el nombre del centro de costo.",
          "Please enter the cost center name."
        )
      );
      return;
    }

    // CF-23 / CF-81: null = SIN LÍMITE; cuando lleva valor debe ser entero positivo (> 0).
    let parsedLimit: number | null = null;
    if (!isUnlimited) {
      const numeric = Number(budgetLimitInput);
      if (!Number.isFinite(numeric) || !Number.isInteger(numeric) || numeric <= 0) {
        toast.error(
          t(
            "Ingresa un límite entero mayor a $0 USD o activa 'Sin límite'.",
            "Enter a whole number limit greater than $0 USD or enable 'Unlimited'."
          )
        );
        return;
      }
      parsedLimit = numeric;
    }

    try {
      setSubmitting(true);
      if (editingCenter) {
        const currentPeriod = editingCenter.budgetPeriod || "";
        const nextPeriod = budgetPeriodInput.trim();
        const periodChanged = nextPeriod.length > 0 && nextPeriod !== currentPeriod;
        await updateCostCenter(
          companyId,
          editingCenter.id,
          {
            name: name.trim(),
            budgetLimit: parsedLimit,
            ...(periodChanged ? { budgetPeriod: nextPeriod } : {}),
            // El motivo viaja en los DATOS: antes iba como cuarto argumento, que
            // `updateCostCenter` interpreta como país, y el callable escribía en
            // `countries/ajuste directo…/`.
            reason: changeReason.trim() || t("Ajuste directo de techo corporativo (CF-81)", "Direct corporate cap adjustment (CF-81)"),
          },
          countryCode
        );
        toast.success(
          periodChanged && editingCenter.budgetWindowStart
            ? t(
                "Techo actualizado. El cambio de cadencia aplicará al cerrar la ventana actual (D10).",
                "Cap updated. The cadence change will apply when the current window closes (D10)."
              )
            : t(
                "Límite de presupuesto actualizado correctamente.",
                "Budget limit updated successfully."
              )
        );
      } else {
        await createCostCenter(
          companyId,
          {
            name: name.trim(),
            department: name.trim(),
            budgetLimit: parsedLimit,
            spent: 0,
            reserved: 0,
            status: "active",
          },
          countryCode
        );
        toast.success(
          t("Centro de costo creado con éxito.", "Cost center created successfully.")
        );
      }
      setOpenModal(false);
      fetchCostCentersAndAudit();
    } catch (err: any) {
      toast.error(
        formatFriendlyError(
          err,
          t("No se pudo guardar el centro de costo.", "Could not save cost center."),
          isEn
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
      <CardContent>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ mb: 1.5 }}
        >
          <Stack direction="row" alignItems="center" spacing={1}>
            <IconBuildingCommunity size={22} color="#1976D2" />
            <Box>
              <Typography variant="h6" fontWeight={600}>
                {t(
                  "Techo Único de Consumo Corporativo & Centros de Costo (CF-23)",
                  "Corporate Spending Cap & Cost Centers (CF-23)"
                )}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t(
                  "`budgetLimit: null` = Sin límite · `spent` (completados) + `reserved` (en curso) se reinician automáticamente al cambiar de ventana de facturación.",
                  "`budgetLimit: null` = Unlimited · `spent` (completed) + `reserved` (in progress) reset automatically when the billing window rolls over."
                )}
              </Typography>
            </Box>
          </Stack>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconPlus size={16} />}
            onClick={handleOpenCreate}
          >
            {t("Nuevo Techo / Centro", "New Cap / Center")}
          </Button>
        </Stack>

        {loading ? (
          <LinearProgress sx={{ my: 2 }} />
        ) : costCenters.length === 0 ? (
          <Box sx={{ p: 3, textAlign: "center", bgcolor: "grey.50", borderRadius: 2 }}>
            <Typography variant="body2" color="text.secondary">
              {t(
                "No hay centros de costo registrados para esta empresa.",
                "No cost centers registered for this company."
              )}
            </Typography>
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t("Nombre / Centro", "Name / Center")}</TableCell>
                  <TableCell>{t("Cadencia", "Cadence")}</TableCell>
                  <TableCell align="right">{t("Techo del Ciclo", "Cycle Cap")}</TableCell>
                  <TableCell align="right">
                    {t("Gastado + Reservado", "Spent + Reserved")}
                  </TableCell>
                  <TableCell align="right">{t("Disponible", "Available")}</TableCell>
                  <TableCell align="center">{t("Estado", "Status")}</TableCell>
                  <TableCell align="right">{t("Ajustar Techo", "Adjust Cap")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {costCenters.map((cc) => {
                  const isNoLimit =
                    cc.budgetLimit === null || cc.budgetLimit === undefined;
                  const spent = Number(cc.spent || 0);
                  const reserved = Number(cc.reserved || 0);
                  const committed = spent + reserved;
                  const available = isNoLimit
                    ? null
                    : Number(cc.budgetLimit) - committed;
                  const percent =
                    !isNoLimit && Number(cc.budgetLimit) > 0
                      ? Math.min(
                          100,
                          Math.round((committed / Number(cc.budgetLimit)) * 100)
                        )
                      : !isNoLimit && Number(cc.budgetLimit) === 0
                        ? 100
                        : 0;

                  const isActive =
                    cc.active !== false &&
                    cc.status !== "inactive";
                  const pendingLabel = formatPendingCadenceLabel(
                    cc.budgetPeriodPending,
                    isEn
                  );

                  return (
                    <TableRow key={cc.id}>
                      <TableCell sx={{ fontWeight: 500 }}>{cc.name}</TableCell>
                      <TableCell>
                        <Stack spacing={0.5} alignItems="flex-start">
                          <Typography variant="body2">
                            {formatCadenceLabel(
                              cc.budgetWindowPeriod || cc.budgetPeriod,
                              isEn
                            )}
                          </Typography>
                          {pendingLabel && (
                            <Chip
                              label={pendingLabel}
                              size="small"
                              color="warning"
                              variant="outlined"
                            />
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell align="right">
                        {isNoLimit ? (
                          <Chip
                            label={t("SIN LÍMITE", "UNLIMITED")}
                            size="small"
                            color="info"
                            variant="outlined"
                            sx={{ fontWeight: 700 }}
                          />
                        ) : (
                          <Typography variant="body2" fontWeight={700}>
                            ${Number(cc.budgetLimit).toFixed(2)} USD
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={600}>
                          {isEn
                            ? `$${spent.toFixed(2)} spent · $${reserved.toFixed(2)} reserved`
                            : `$${spent.toFixed(2)} gastado · $${reserved.toFixed(2)} reservado`}
                          {!isNoLimit ? ` (${percent}%)` : ""}
                        </Typography>
                        {!isNoLimit && (
                          <LinearProgress
                            variant="determinate"
                            value={percent}
                            color={percent > 85 ? "error" : "primary"}
                            sx={{ height: 6, borderRadius: 3, mt: 0.5 }}
                          />
                        )}
                      </TableCell>
                      <TableCell align="right">
                        {isNoLimit || available === null ? (
                          <Typography variant="body2" fontWeight={700} color="info.main">
                            {t("SIN LÍMITE", "UNLIMITED")}
                          </Typography>
                        ) : (
                          <Typography
                            variant="body2"
                            fontWeight={700}
                            color={available <= 0 ? "error.main" : "success.main"}
                          >
                            ${available.toFixed(2)} USD
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          label={isActive ? t("Activo", "Active") : t("Inactivo", "Inactive")}
                          size="small"
                          color={isActive ? "success" : "default"}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          variant="text"
                          startIcon={<IconEdit size={15} />}
                          onClick={() => handleOpenEdit(cc)}
                        >
                          {t("Editar techo", "Edit cap")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {/* Historial de Auditoría `costCentreHistory` (D-41 / CF-81) */}
        {limitRequests.length > 0 && (
          <Box sx={{ mt: 3 }}>
            <Divider sx={{ mb: 1.5 }} />
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
              <IconHistory size={18} color="#64748b" />
              <Typography variant="subtitle2" fontWeight={600} color="text.secondary">
                {t(
                  "Historial de Cambios de Techo (`costCentreHistory`)",
                  "Cap Change History (`costCentreHistory`)"
                )}
              </Typography>
            </Stack>
            <Stack spacing={1}>
              {limitRequests.slice(0, 5).map((req) => (
                <Alert
                  key={req.id}
                  severity="info"
                  icon={false}
                  sx={{ py: 0.25, px: 1.5, bgcolor: "#f8fafc" }}
                >
                  <Typography variant="caption">
                    <strong>{req.costCenterName || req.costCenterId}:</strong>{" "}
                    {req.previousLimit === null || req.previousLimit === undefined
                      ? t("SIN LÍMITE", "UNLIMITED")
                      : `$${Number(req.previousLimit).toFixed(2)}`}{" "}
                    →{" "}
                    <strong>
                      {req.requestedLimit === null || req.requestedLimit === undefined
                        ? t("SIN LÍMITE", "UNLIMITED")
                        : `$${Number(req.requestedLimit).toFixed(2)} USD`}
                    </strong>{" "}
                    ({req.reason}) · {t("por", "by")} {req.requestedByName || "Admin"}
                  </Typography>
                </Alert>
              ))}
            </Stack>
          </Box>
        )}
      </CardContent>

      {/* Modal Crear / Editar Techo de Consumo (CF-81 / D-41) */}
      <Dialog
        open={openModal}
        onClose={() => setOpenModal(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {editingCenter
            ? t(
                "Ajustar Techo de Consumo en Caliente (CF-81)",
                "Adjust Spending Cap Live (CF-81)"
              )
            : t("Nuevo Centro de Costo / Techo", "New Cost Center / Cap")}
        </DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12 }}>
              <Typography variant="caption">
                {t("Nombre del Techo / Centro *", "Cap / Center Name *")}
              </Typography>
              <CustomTextField
                fullWidth
                placeholder={t("Ej. Operaciones Generales", "E.g. General Operations")}
                value={name}
                onChange={(e: any) => setName(e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <FormControlLabel
                control={
                  <Switch
                    checked={isUnlimited}
                    onChange={(e) => setIsUnlimited(e.target.checked)}
                    color="primary"
                  />
                }
                label={t(
                  "Sin límite de consumo (budgetLimit = null)",
                  "No spending limit (budgetLimit = null)"
                )}
              />
            </Grid>
            {!isUnlimited && (
              <Grid size={{ xs: 12 }}>
                <Typography variant="caption">
                  {t(
                    "Límite de Gasto por Ciclo ($ USD, entero mayor a 0) *",
                    "Cycle Spending Limit ($ USD, integer > 0) *"
                  )}
                </Typography>
                <CustomTextField
                  fullWidth
                  type="number"
                  inputProps={{ min: 1, step: 1 }}
                  placeholder="2500"
                  value={budgetLimitInput}
                  onChange={(e: any) => setBudgetLimitInput(e.target.value)}
                />
              </Grid>
            )}
            {editingCenter && (
              <>
                <Grid size={{ xs: 12 }}>
                  <Typography variant="caption">
                    {t("Cadencia de Facturación (D10)", "Billing Cadence (D10)")}
                  </Typography>
                  <CustomTextField
                    select
                    fullWidth
                    value={budgetPeriodInput}
                    onChange={(e: any) => setBudgetPeriodInput(e.target.value)}
                    helperText={
                      editingCenter.budgetWindowStart
                        ? t(
                            "Centro con ventana abierta: el cambio aplicará al cierre del ciclo en curso (D10).",
                            "Center has an open window: change will apply when the current cycle closes (D10)."
                          )
                        : t(
                            "Sin ventana abierta: la cadencia cambia de inmediato.",
                            "No open window: cadence changes immediately."
                          )
                    }
                  >
                    <MenuItem value="">
                      {isEn
                        ? `Keep current (${formatCadenceLabel(editingCenter.budgetPeriod, true)})`
                        : `Mantener actual (${formatCadenceLabel(editingCenter.budgetPeriod, false)})`}
                    </MenuItem>
                    {(cadences.length > 0
                      ? cadences
                      : [
                          { id: "daily", label: "Diaria" },
                          { id: "weekly", label: "Semanal" },
                          { id: "semi-monthly", label: "Quincenal" },
                          { id: "monthly", label: "Mensual" },
                        ]
                    ).map((cad: any) => (
                      <MenuItem key={cad.id} value={cad.id}>
                        {isEn
                          ? formatCadenceLabel(cad.id, true)
                          : cad.label || formatCadenceLabel(cad.id, false)}
                      </MenuItem>
                    ))}
                  </CustomTextField>
                  {formatPendingCadenceLabel(editingCenter.budgetPeriodPending, isEn) && (
                    <Alert severity="warning" sx={{ mt: 1, py: 0.25 }}>
                      <Typography variant="caption">
                        {t("Cambio programado actual:", "Current scheduled change:")}{" "}
                        <strong>
                          {formatPendingCadenceLabel(
                            editingCenter.budgetPeriodPending,
                            isEn
                          )}
                        </strong>
                      </Typography>
                    </Alert>
                  )}
                </Grid>

                <Grid size={{ xs: 12 }}>
                  <Typography variant="caption">
                    {t(
                      "Motivo de Ajuste (Historial `costCentreHistory`)",
                      "Adjustment Reason (`costCentreHistory` History)"
                    )}
                  </Typography>
                  <CustomTextField
                    fullWidth
                    placeholder={t(
                      "Ej. Ampliación de techo para cierre de mes",
                      "E.g. Cap increase for month-end closing"
                    )}
                    value={changeReason}
                    onChange={(e: any) => setChangeReason(e.target.value)}
                  />
                </Grid>
              </>
            )}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenModal(false)}>
            {t("Cancelar", "Cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={submitting}
          >
            {editingCenter ? t("Aplicar Techo", "Apply Cap") : t("Guardar", "Save")}
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
};

export default CostCenterManager;

