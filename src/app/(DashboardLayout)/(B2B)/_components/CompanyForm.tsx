"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Grid,
  MenuItem,
  FormControlLabel,
  Checkbox,
  Typography,
  Alert,
  Stack,
} from "@mui/material";
import toast from "react-hot-toast";
import { useFormik } from "formik";
import * as yup from "yup";
import {
  listCompanyStatusesCallable,
  listCompanyRatesCallable,
  type CompanyStatusOption,
} from "@/utils/functions";
import CustomTextField from "@/app/(DashboardLayout)/components/forms/theme-elements/CustomTextField";
import {
  B2BCompany,
  BillingCadenceDocument,
  BillingPeriodId,
  PaymentCondition,
  CompanyStatus,
} from "@/types/b2b";
import {
  getBillingCadences,
} from "@/services/b2b/companyService";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatCadenceLabel } from "@/utils/cadenceUtils";

interface CompanyFormProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: Omit<B2BCompany, "id" | "createdAt" | "updatedAt"> & { minimumBookingLeadMinutes?: number }) => Promise<void>;
  initialData?: B2BCompany | null;
  /**
   * País resuelto por la pantalla que abre el formulario. Al editar, el país de
   * la empresa (`initialData.countryId`) manda; al crear, este es el país de la
   * ruta en la que la empresa nace.
   */
  countryId?: string;
}

const COMPANY_STATUS_LABELS_EN: Record<string, string> = {
  active: "Active",
  suspended: "Suspended",
  inactive: "Inactive",
};

export const CompanyForm: React.FC<CompanyFormProps> = ({
  open,
  onClose,
  onSubmit,
  initialData,
  countryId,
}) => {
  const { isEn, t } = useLanguage();
  const isEditing = Boolean(initialData);
  // El país NO es una constante del formulario: al editar es el de la empresa
  // (el que resolvió la pantalla) y al crear, el que declara el operador. Un
  // país fijo acá guardaba una empresa de otro país en una ruta incorrecta.
  const formCountryId = (initialData?.countryId || countryId || "").toLowerCase();

  const validationSchema = useMemo(
    () =>
      yup.object({
        tradeName: yup
          .string()
          .required(t("El nombre comercial es obligatorio", "Trade name is required")),
        legalName: yup
          .string()
          .required(t("La razón social es obligatoria", "Legal name is required")),
        nit: yup
          .string()
          .matches(
            /^\d{4}-\d{6}-\d{3}-\d{1}$/,
            t(
              "Formato de NIT inválido (ej: 0614-010190-101-1)",
              "Invalid NIT format (e.g. 0614-010190-101-1)"
            )
          )
          .required(t("El NIT es obligatorio", "NIT is required")),
        nrc: yup
          .string()
          .matches(
            /^\d{1,8}-\d{1}$/,
            t("Formato de NRC inválido (ej: 123456-7)", "Invalid NRC format (e.g. 123456-7)")
          )
          .required(t("El NRC es obligatorio", "NRC is required")),
        contactName: yup
          .string()
          .required(
            t("El contacto autorizado es obligatorio", "Authorized contact is required")
          ),
        phone: yup.string().required(t("El teléfono es obligatorio", "Phone is required")),
        whatsapp: yup
          .string()
          .required(t("El WhatsApp es obligatorio", "WhatsApp is required")),
        email: yup
          .string()
          .email(t("Ingresa un correo electrónico válido", "Enter a valid email address"))
          .required(t("El correo es obligatorio", "Email is required")),
        address: yup
          .string()
          .required(t("La dirección es obligatoria", "Address is required")),
        paymentCondition: yup
          .string()
          .oneOf(["cash", "transfer", "card", "credit_15", "credit_30", "credit15", "credit30"])
          .required(t("Selecciona la condición de pago", "Select payment terms")),
        billingPeriod: yup
          .string()
          .oneOf(
            ["daily", "weekly", "semi-monthly", "monthly"],
            t(
              "El período catorcenal ('biweekly') está retirado. Selecciona Diario, Semanal, Quincenal (15 y último día) o Mensual.",
              "The biweekly period ('biweekly') is retired. Select Daily, Weekly, Semi-monthly (15th and last day) or Monthly."
            )
          )
          .required(t("Selecciona la cadencia de facturación", "Select billing cadence")),
        // La pertenencia la decide el maestro: acá sólo se exige que haya uno.
        status: yup
          .string()
          .required(t("Selecciona el estado de la cuenta", "Select account status")),
      }),
    [t]
  );
  const [cadences, setCadences] = useState<BillingCadenceDocument[]>([]);
  // El vocabulario del estado sale del maestro `companyStatuses` (CF-97). Antes
  // estaba escrito acá y ofrecía `inactive`, que el backend descartaba callado.
  const [statuses, setStatuses] = useState<CompanyStatusOption[]>([]);
  // La matriz de tarifas sale del CATÁLOGO, no de una lista fija: una categoría
  // nueva con `b2bSuitable: true` aparece sola, con su tarifa editable por empresa.
  const [rateRows, setRateRows] = useState<
    { categoryId: string; categoryName: string; fareRate: number; hasNegotiatedRate: boolean }[]
  >([]);
  const [rateInputs, setRateInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      getBillingCadences().then((list) => setCadences(list));
      listCompanyStatusesCallable()
        .then((res) => setStatuses(res.data?.statuses ?? []))
        .catch(() => setStatuses([]));
    }
  }, [open]);

  useEffect(() => {
    if (!open || !initialData?.id) {
      setRateRows([]);
      setRateInputs({});
      return;
    }
    listCompanyRatesCallable({
      companyId: initialData.id,
      countryId: formCountryId,
    })
      .then((res) => {
        const rows = res.data?.rates ?? [];
        setRateRows(rows);
        // Solo lo NEGOCIADO se precarga: lo que viene del país queda vacío, y el
        // placeholder muestra la tarifa que rige hoy.
        const inputs: Record<string, string> = {};
        for (const row of rows) {
          if (row.hasNegotiatedRate) inputs[row.categoryId] = String(row.fareRate);
        }
        setRateInputs(inputs);
      })
      .catch(() => {
        setRateRows([]);
        setRateInputs({});
      });
  }, [open, initialData?.id, formCountryId]);

  const normalizePaymentCondition = (raw?: string): PaymentCondition => {
    if (raw === "credit_15" || raw === "credit15") return "credit15";
    if (raw === "credit_30" || raw === "credit30") return "credit30";
    if (raw === "cash" || raw === "transfer" || raw === "card") return raw;
    return "credit30";
  };

  const formik = useFormik({
    initialValues: {
      tradeName: initialData?.tradeName || "",
      legalName: initialData?.legalName || "",
      nit: initialData?.nit || "",
      nrc: initialData?.nrc || "",
      contactName: initialData?.contactName || "",
      phone: initialData?.phone || "",
      whatsapp: initialData?.whatsapp || "",
      email: initialData?.email || "",
      address: initialData?.address || "",
      paymentCondition: normalizePaymentCondition(initialData?.paymentCondition),
      billingPeriod: (
        initialData?.billingPeriod === "biweekly"
          ? "semi-monthly"
          : initialData?.billingPeriod || "monthly"
      ) as BillingPeriodId,
      minimumBookingLeadMinutes: initialData?.minimumBookingLeadMinutes ?? 180,
      creditLimit: initialData?.creditLimit ?? null,
      requiresInvoice: initialData?.requiresInvoice ?? true,
      requiresCCF: initialData?.requiresCCF ?? false,
      balance: initialData?.balance || 0,
      status: initialData?.status || ("active" as CompanyStatus),
      countryId: formCountryId,
    },
    enableReinitialize: true,
    validationSchema,
    onSubmit: async (values, { setSubmitting }) => {
      try {
        // Las tarifas por categoría viajan como `fareRates`; el campo global está
        // deprecado y `updateCompany` no lo acepta.
        const fareRates: Record<string, number> = {};
        for (const [categoryId, raw] of Object.entries(rateInputs)) {
          const value = Number(raw);
          if (raw.trim() !== "" && Number.isFinite(value) && value > 0) {
            fareRates[categoryId] = value;
          }
        }
        await onSubmit({ ...values, fareRates } as typeof values);
        formik.resetForm();
        onClose();
      } catch (err) {
        console.error("Error submitting company:", err);
      } finally {
        setSubmitting(false);
      }
    },
  });

  const retiredBiweekly = cadences.find((c) => c.id === "biweekly");

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <Typography variant="h5" fontWeight={600}>
          {isEditing
            ? t("Editar Empresa B2B", "Edit B2B Company")
            : t("Nueva Empresa B2B", "New B2B Company")}
        </Typography>
      </DialogTitle>
      <form onSubmit={formik.handleSubmit}>
        <DialogContent dividers>
          <Grid container spacing={2}>
            {/* Información General */}
            <Grid size={{ xs: 12 }}>
              <Typography variant="subtitle2" color="primary" fontWeight={600}>
                {t("Identificación Corporativa", "Corporate Identification")}
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">
                {t("Nombre Comercial *", "Trade Name *")}
              </Typography>
              <CustomTextField
                fullWidth
                name="tradeName"
                placeholder={t("Ej. Distribuidora Central", "E.g. Central Distribution")}
                value={formik.values.tradeName}
                onChange={formik.handleChange}
                error={formik.touched.tradeName && Boolean(formik.errors.tradeName)}
                helperText={formik.touched.tradeName && formik.errors.tradeName}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">
                {t("Razón Social *", "Legal Name *")}
              </Typography>
              <CustomTextField
                fullWidth
                name="legalName"
                placeholder={t(
                  "Ej. Distribuidora Central S.A. de C.V.",
                  "E.g. Central Distribution Inc."
                )}
                value={formik.values.legalName}
                onChange={formik.handleChange}
                error={formik.touched.legalName && Boolean(formik.errors.legalName)}
                helperText={formik.touched.legalName && formik.errors.legalName}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">
                {t("NIT (El Salvador) *", "NIT (El Salvador) *")}
              </Typography>
              <CustomTextField
                fullWidth
                name="nit"
                placeholder="0614-010190-101-1"
                value={formik.values.nit}
                onChange={formik.handleChange}
                error={formik.touched.nit && Boolean(formik.errors.nit)}
                helperText={formik.touched.nit && formik.errors.nit}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">
                {t("NRC (Registro Contribuyente) *", "NRC (Taxpayer Registry) *")}
              </Typography>
              <CustomTextField
                fullWidth
                name="nrc"
                placeholder="123456-7"
                value={formik.values.nrc}
                onChange={formik.handleChange}
                error={formik.touched.nrc && Boolean(formik.errors.nrc)}
                helperText={formik.touched.nrc && formik.errors.nrc}
              />
            </Grid>

            {/* Contacto */}
            <Grid size={{ xs: 12 }} sx={{ mt: 1 }}>
              <Typography variant="subtitle2" color="primary" fontWeight={600}>
                {t("Contacto Autorizado", "Authorized Contact")}
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">
                {t("Nombre del Contacto *", "Contact Name *")}
              </Typography>
              <CustomTextField
                fullWidth
                name="contactName"
                placeholder={t("Ej. Juan Pérez", "E.g. John Doe")}
                value={formik.values.contactName}
                onChange={formik.handleChange}
                error={formik.touched.contactName && Boolean(formik.errors.contactName)}
                helperText={formik.touched.contactName && formik.errors.contactName}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">
                {t("Correo Electrónico *", "Email Address *")}
              </Typography>
              <CustomTextField
                fullWidth
                name="email"
                placeholder={t("corporativo@empresa.com", "corporate@company.com")}
                value={formik.values.email}
                onChange={formik.handleChange}
                error={formik.touched.email && Boolean(formik.errors.email)}
                helperText={formik.touched.email && formik.errors.email}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">{t("Teléfono *", "Phone *")}</Typography>
              <CustomTextField
                fullWidth
                name="phone"
                placeholder="+503 2222-0000"
                value={formik.values.phone}
                onChange={formik.handleChange}
                error={formik.touched.phone && Boolean(formik.errors.phone)}
                helperText={formik.touched.phone && formik.errors.phone}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">
                {t("WhatsApp Operativo *", "Operational WhatsApp *")}
              </Typography>
              <CustomTextField
                fullWidth
                name="whatsapp"
                placeholder="+503 7777-0000"
                value={formik.values.whatsapp}
                onChange={formik.handleChange}
                error={formik.touched.whatsapp && Boolean(formik.errors.whatsapp)}
                helperText={formik.touched.whatsapp && formik.errors.whatsapp}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <Typography variant="caption">
                {t("Dirección Fiscal / Operativa *", "Tax / Operational Address *")}
              </Typography>
              <CustomTextField
                fullWidth
                multiline
                rows={2}
                name="address"
                placeholder={t(
                  "Colonia Escalón, Calle El Mirador, San Salvador",
                  "Colonia Escalón, Calle El Mirador, San Salvador"
                )}
                value={formik.values.address}
                onChange={formik.handleChange}
                error={formik.touched.address && Boolean(formik.errors.address)}
                helperText={formik.touched.address && formik.errors.address}
              />
            </Grid>

            {/* Condiciones Comerciales */}
            <Grid size={{ xs: 12 }} sx={{ mt: 1 }}>
              <Typography variant="subtitle2" color="primary" fontWeight={600}>
                {t("Condiciones Comerciales y Fiscales", "Commercial & Tax Terms")}
              </Typography>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography variant="caption">
                {t("Condición de Pago *", "Payment Terms *")}
              </Typography>
              <CustomTextField
                select
                fullWidth
                name="paymentCondition"
                value={formik.values.paymentCondition}
                onChange={formik.handleChange}
              >
                <MenuItem value="cash">
                  {t("Efectivo contra entrega", "Cash on delivery")}
                </MenuItem>
                <MenuItem value="transfer">
                  {t("Transferencia Bancaria", "Bank Transfer")}
                </MenuItem>
                <MenuItem value="card">
                  {t("Tarjeta de Crédito / Débito", "Credit / Debit Card")}
                </MenuItem>
                <MenuItem value="credit_15">{t("Crédito 15 Días", "Net 15 Days")}</MenuItem>
                <MenuItem value="credit_30">{t("Crédito 30 Días", "Net 30 Days")}</MenuItem>
              </CustomTextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography variant="caption">
                {t(
                  "Cadencia de Corte / Facturación (`billingPeriod`) *",
                  "Billing Cutoff / Cadence (`billingPeriod`) *"
                )}
              </Typography>
              <CustomTextField
                select
                fullWidth
                name="billingPeriod"
                value={formik.values.billingPeriod}
                onChange={formik.handleChange}
                error={
                  formik.touched.billingPeriod &&
                  Boolean(formik.errors.billingPeriod)
                }
                helperText={
                  (formik.touched.billingPeriod && formik.errors.billingPeriod) ||
                  (isEditing
                    ? t(
                        "Centros sin cadencia propia programan el cambio al cierre de su ventana actual (D10).",
                        "Cost centers without their own cadence schedule the change for the end of their current window (D10)."
                      )
                    : undefined)
                }
              >
                {cadences.map((cadence) => (
                  <MenuItem
                    key={cadence.id}
                    value={cadence.id}
                    disabled={!cadence.active || !cadence.selectable}
                  >
                    {isEn ? formatCadenceLabel(cadence.id, true) : cadence.label}
                  </MenuItem>
                ))}
              </CustomTextField>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <Typography variant="caption">
                {t("Estado de la Cuenta *", "Account Status *")}
              </Typography>
              <CustomTextField
                select
                fullWidth
                name="status"
                value={formik.values.status}
                onChange={formik.handleChange}
              >
                {statuses.length === 0 ? (
                  <MenuItem value="" disabled>
                    {t("Cargando estados…", "Loading statuses…")}
                  </MenuItem>
                ) : (
                  statuses.map((option) => (
                    <MenuItem key={option.status} value={option.status}>
                      {isEn
                        ? COMPANY_STATUS_LABELS_EN[option.status] || option.label
                        : option.label}
                    </MenuItem>
                  ))
                )}
              </CustomTextField>
            </Grid>
            {!isEditing && (
              <Grid size={{ xs: 12 }}>
                <Alert severity="info">
                  {t(
                    "La empresa se crea con la tarifa del país en todas las categorías. Las tarifas negociadas se cargan editándola, con el catálogo completo.",
                    "The company is created with the country default rate across all categories. Negotiated rates can be set when editing, using the full catalog."
                  )}
                </Alert>
              </Grid>
            )}
            {isEditing && (
              <Grid size={{ xs: 12 }}>
                <Typography variant="subtitle2" color="primary" fontWeight={600}>
                  {t("Tarifas por Categoría (USD / km)", "Rates by Category (USD / km)")}
                </Typography>
                <Typography variant="caption" color="textSecondary" display="block" mb={1}>
                  {t(
                    "Vacío = tarifa del país. El catálogo se arma solo: una categoría habilitada para B2B aparece acá con su tarifa editable.",
                    "Blank = country rate. The catalog updates automatically: any B2B-enabled category appears here with its editable rate."
                  )}
                </Typography>
                {rateRows.length === 0 ? (
                  <Typography variant="body2" color="textSecondary">
                    {t("Cargando categorías…", "Loading categories…")}
                  </Typography>
                ) : (
                  <Grid container spacing={2}>
                    {rateRows.map((row) => (
                      <Grid size={{ xs: 12, sm: 6 }} key={row.categoryId}>
                        <Typography variant="caption">{row.categoryName}</Typography>
                        <CustomTextField
                          fullWidth
                          type="number"
                          inputProps={{ step: "0.01", min: "0" }}
                          value={rateInputs[row.categoryId] ?? ""}
                          placeholder={row.fareRate.toFixed(2)}
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                            setRateInputs((current) => ({
                              ...current,
                              [row.categoryId]: e.target.value,
                            }))
                          }
                          helperText={
                            row.hasNegotiatedRate
                              ? t(
                                  "Tarifa negociada de esta empresa",
                                  "Negotiated rate for this company"
                                )
                              : isEn
                              ? `Country rate applies: $${row.fareRate.toFixed(2)}`
                              : `Rige la del país: $${row.fareRate.toFixed(2)}`
                          }
                        />
                      </Grid>
                    ))}
                  </Grid>
                )}
              </Grid>
            )}
            {!isEditing ? (
              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography variant="caption">
                  {t(
                    "Límite del Centro de Costo ($ USD) — Vacío = SIN LÍMITE",
                    "Cost Center Limit ($ USD) — Blank = UNLIMITED"
                  )}
                </Typography>
                <CustomTextField
                  fullWidth
                  type="number"
                  inputProps={{ step: "10", min: "1" }}
                  name="creditLimit"
                  placeholder={t(
                    "Vacío = SIN LÍMITE (ej. 1200)",
                    "Blank = UNLIMITED (e.g. 1200)"
                  )}
                  value={
                    formik.values.creditLimit === null ||
                    formik.values.creditLimit === undefined
                      ? ""
                      : formik.values.creditLimit
                  }
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    const val = e.target.value;
                    formik.setFieldValue(
                      "creditLimit",
                      val.trim() === "" ? null : Number(val)
                    );
                  }}
                  helperText={t(
                    "Define el límite inicial del centro de costo de la empresa",
                    "Sets the initial limit for the company's cost center"
                  )}
                />
              </Grid>
            ) : (
              <Grid size={{ xs: 12, sm: 6 }}>
                <Alert severity="info" sx={{ py: 0.75, mt: 1 }}>
                  <Typography variant="caption">
                    {isEn ? (
                      <>
                        The budget limit (`budgetLimit`) is edited directly from the company&apos;s{" "}
                        <strong>Cost Centers</strong> section.
                      </>
                    ) : (
                      <>
                        El límite presupuestario (`budgetLimit`) se modifica directamente desde la sección de{" "}
                        <strong>Centros de Costo</strong> de la empresa.
                      </>
                    )}
                  </Typography>
                </Alert>
              </Grid>
            )}
            {retiredBiweekly?.constraint && (
              <Grid size={{ xs: 12 }}>
                <Alert severity="info" sx={{ py: 0.5 }}>
                  <Typography variant="caption">
                    <strong>
                      {t("Nota fiscal (`billingCadences`):", "Billing note (`billingCadences`):")}
                    </strong>{" "}
                    {retiredBiweekly.constraint}
                  </Typography>
                </Alert>
              </Grid>
            )}
            <Grid size={{ xs: 12, sm: 6 }}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formik.values.requiresInvoice}
                    onChange={(e) =>
                      formik.setFieldValue("requiresInvoice", e.target.checked)
                    }
                  />
                }
                label={t(
                  "Requiere Factura Consumidor Final",
                  "Requires Consumer Invoice"
                )}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formik.values.requiresCCF}
                    onChange={(e) =>
                      formik.setFieldValue("requiresCCF", e.target.checked)
                    }
                  />
                }
                label={t(
                  "Requiere Comprobante de Crédito Fiscal (CCF)",
                  "Requires Tax Credit Receipt (CCF)"
                )}
              />
            </Grid>

            {/* Parámetros Operativos B2B (G13, G14) */}
            {/* La anticipación SÓLO se edita en el alta: `updateCompany` no acepta el
                campo (vive en `updateCompanyCapabilities`), así que mostrarlo al
                editar era un campo que no guardaba nada. */}
            {!isEditing && (
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">
                {t(
                  "Anticipación Mínima de Reserva (minutos) *",
                  "Minimum Booking Lead Time (minutes) *"
                )}
              </Typography>
              <CustomTextField
                fullWidth
                type="number"
                name="minimumBookingLeadMinutes"
                value={formik.values.minimumBookingLeadMinutes}
                onChange={formik.handleChange}
                error={
                  formik.touched.minimumBookingLeadMinutes &&
                  Boolean(formik.errors.minimumBookingLeadMinutes)
                }
                helperText={
                  (formik.touched.minimumBookingLeadMinutes &&
                    formik.errors.minimumBookingLeadMinutes) ||
                  t(
                    "Mínimo 180 min (3 horas) requerido por backend para reservas B2B",
                    "Minimum 180 min (3 hours) required by backend for B2B bookings"
                  )
                }
              />
            </Grid>
            )}
            <Grid size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption">
                {t("País de Operación Fiscal (G14)", "Fiscal Operating Country (G14)")}
              </Typography>
              <CustomTextField
                fullWidth
                disabled
                value={formCountryId ? formCountryId.toUpperCase() : ""}
                helperText={
                  formCountryId
                    ? t(
                        "País de la empresa: lecturas y escrituras van a la ruta de ese país",
                        "Company country: reads and writes target this country's path"
                      )
                    : t(
                        "Sin país declarado: la cuenta no declara países donde operar",
                        "No country declared: account has no operating countries"
                      )
                }
              />
            </Grid>

            {/* Activación Segura de Acceso — Portal B2B (D-22 / G12 / G22) */}
            <Grid size={{ xs: 12 }} sx={{ mt: 1 }}>
              <Alert severity="info" sx={{ py: 1 }}>
                <Typography variant="body2" fontWeight={600}>
                  {t(
                    "Activación de Cuenta sin Contraseña Temporal (D-22 / CF-43)",
                    "Account Activation Without Temporary Password (D-22 / CF-43)"
                  )}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {isEn ? (
                    <>
                      The company administrator (
                      <strong>{formik.values.email || "corporate email"}</strong>) will
                      automatically receive an official email with their secure single-use
                      activation link to set their permanent password at{" "}
                      <code>/establecer-clave</code>.
                    </>
                  ) : (
                    <>
                      El usuario administrador de la empresa (
                      <strong>{formik.values.email || "correo corporativo"}</strong>) recibirá
                      automáticamente un correo oficial con su enlace de activación seguro de un
                      solo uso para establecer su contraseña definitiva en{" "}
                      <code>/establecer-clave</code>.
                    </>
                  )}
                </Typography>
              </Alert>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} color="inherit">
            {t("Cancelar", "Cancel")}
          </Button>
          <Button
            type="submit"
            variant="contained"
            color="primary"
            disabled={formik.isSubmitting}
          >
            {isEditing
              ? t("Guardar Cambios", "Save Changes")
              : t("Crear Empresa", "Create Company")}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

export default CompanyForm;

