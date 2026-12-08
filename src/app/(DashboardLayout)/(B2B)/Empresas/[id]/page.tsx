"use client";

import React, { useState, useEffect } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  Grid,
  IconButton,
  Stack,
  Typography,
  Tooltip,
} from "@mui/material";
import {
  IconArrowLeft,
  IconEdit,
  IconPhone,
  IconBrandWhatsapp,
  IconMail,
  IconMapPin,
  IconReceiptTax,
  IconBuilding,
} from "@tabler/icons-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import { B2BCompany } from "@/types/b2b";
import {
  getB2BCompanyById,
  getOperatingCountriesFromClaims,
  updateB2BCompany,
} from "@/services/b2b";
import StatusBadge from "../../_components/StatusBadge";
import CompanyBalanceCard from "../../_components/CompanyBalanceCard";
import CostCenterManager from "../../_components/CostCenterManager";
import CompanyForm from "../../_components/CompanyForm";
import toast from "react-hot-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatFriendlyError } from "@/utils/friendlyError";

export default function EmpresaDetailPage() {
  const { isEn, t } = useLanguage();
  const params = useParams();
  const companyId = params?.id as string;

  const [company, setCompany] = useState<B2BCompany | null>(null);
  // País del path del que se leyó la empresa. Manda en TODA lectura y escritura
  // de esta pantalla: la empresa puede vivir en cualquiera de los países donde
  // opera la cuenta, no en un país fijo, y el servicio no adivina el país.
  const [companyCountry, setCompanyCountry] = useState<string>("");
  // Empresa que no está en ninguno de los países del operador (o cuenta sin
  // países declarados): se explica el caso en pantalla, sin caer a un país fijo.
  const [scopeMessage, setScopeMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [openEditModal, setOpenEditModal] = useState(false);

  const fetchCompany = async () => {
    try {
      setLoading(true);
      // Los países salen del MISMO resolvedor que usa el listado: el claim
      // `countryIds` (y el catálogo completo si la cuenta es superAdmin sin
      // países). Son los que evalúa `isInCountry()` en firestore.rules.
      const operatingCountries = await getOperatingCountriesFromClaims();

      if (operatingCountries.length === 0) {
        setCompany(null);
        setCompanyCountry("");
        setScopeMessage(
          t(
            "Tu cuenta no declara países donde operar. Pide a un administrador que asigne tu país para ver las empresas.",
            "Your account does not declare operating countries. Ask an administrator to assign your country to view companies."
          )
        );
        return;
      }

      // Se prueba `countries/{cc}/b2bCompanies/{id}` en el orden del claim y el
      // primer hit gana. Ese país es el que después viaja a las escrituras.
      let resolvedCompany: B2BCompany | null = null;
      let resolvedCountry = "";
      for (const countryCode of operatingCountries) {
        const data = await getB2BCompanyById(companyId, countryCode);
        if (data) {
          resolvedCompany = data;
          resolvedCountry = countryCode;
          break;
        }
      }

      if (!resolvedCompany) {
        setCompany(null);
        setCompanyCountry("");
        const countriesLabel = operatingCountries
          .map((countryCode) => countryCode.toUpperCase())
          .join(", ");
        setScopeMessage(
          isEn
            ? `Company ${companyId} does not exist or is not in your operating countries (${countriesLabel}).`
            : `La empresa ${companyId} no existe o no está en los países donde operás (${countriesLabel}).`
        );
        return;
      }

      setScopeMessage(null);
      setCompany(resolvedCompany);
      setCompanyCountry(resolvedCountry);
    } catch (err) {
      console.error("Error fetching company:", err);
      setCompany(null);
      setCompanyCountry("");
      setScopeMessage(
        t(
          "No pudimos cargar los datos de la empresa.",
          "Could not load company details."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (companyId) {
      fetchCompany();
    }
  }, [companyId, isEn]);

  const handleUpdate = async (
    data: Omit<B2BCompany, "id" | "createdAt" | "updatedAt">
  ) => {
    // Sin país resuelto no se escribe: el servicio usaría el default y esta
    // pantalla nunca escribe en una ruta que no leyó.
    if (!companyCountry) {
      toast.error(
        t(
          "No se pudo determinar el país de la empresa.",
          "Could not determine the company's country."
        )
      );
      throw new Error("country-not-resolved");
    }
    try {
      // El país resuelto viaja en la escritura: los datos del formulario no
      // deciden sobre qué ruta se escribe.
      await updateB2BCompany(companyId, data, companyCountry);
      toast.success(t("Empresa actualizada", "Company updated"));
      fetchCompany();
    } catch (err) {
      toast.error(
        formatFriendlyError(
          err,
          t("Error al actualizar empresa", "Error updating company"),
          isEn
        )
      );
      throw err;
    }
  };

  if (loading) {
    return (
      <Box sx={{ p: 4, display: "flex", justifyContent: "center" }}>
        <CircularProgress />
      </Box>
    );
  }

  // La empresa no está en ningún país donde la cuenta opera: se dice, en vez de
  // mostrar un perfil vacío o de rebotar al listado sin explicación.
  if (scopeMessage) {
    return (
      <PageContainer
        title={t(
          "Empresa no disponible | Detalle Empresa B2B",
          "Company Unavailable | B2B Company Details"
        )}
        description={t(
          "Perfil corporativo, datos fiscales y centros de costo",
          "Corporate profile, tax details, and cost centers"
        )}
      >
        <Alert severity="warning" sx={{ mb: 3 }}>
          {scopeMessage}
        </Alert>
        <Button
          component={Link}
          href="/Empresas"
          startIcon={<IconArrowLeft size={18} />}
          color="inherit"
        >
          {t("Volver a Empresas", "Back to Companies")}
        </Button>
      </PageContainer>
    );
  }

  if (!company || !companyCountry) return null;

  return (
    <PageContainer
      title={
        isEn
          ? `${company.tradeName} | B2B Company Details`
          : `${company.tradeName} | Detalle Empresa B2B`
      }
      description={t(
        "Perfil corporativo, datos fiscales y centros de costo",
        "Corporate profile, tax details, and cost centers"
      )}
    >
      {/* Botón Volver y Header */}
      <Box sx={{ mb: 3 }}>
        <Button
          component={Link}
          href="/Empresas"
          startIcon={<IconArrowLeft size={18} />}
          sx={{ mb: 2 }}
          color="inherit"
        >
          {t("Volver a Empresas", "Back to Companies")}
        </Button>

        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "flex-start", sm: "center" }}
          spacing={2}
        >
          <Box>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Typography variant="h3" fontWeight={700}>
                {company.tradeName}
              </Typography>
              <StatusBadge status={company.status} type="company" />
            </Stack>
            <Typography variant="subtitle1" color="text.secondary" sx={{ mt: 0.5 }}>
              {company.legalName}
            </Typography>
          </Box>

          <Button
            variant="outlined"
            startIcon={<IconEdit size={18} />}
            onClick={() => setOpenEditModal(true)}
          >
            {t("Editar Empresa", "Edit Company")}
          </Button>
        </Stack>
      </Box>

      {/* Contenido Principal */}
      <Grid container spacing={3}>
        {/* Columna Izquierda: Información Fiscal y Centros de Costo */}
        <Grid size={{ xs: 12, md: 7 }}>
          <Stack spacing={3}>
            {/* Card Datos Fiscales y Contacto */}
            <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
              <CardContent>
                <Typography variant="h6" fontWeight={600} sx={{ mb: 2 }}>
                  {t("Información Fiscal y Contacto", "Tax & Contact Information")}
                </Typography>

                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography variant="caption" color="text.secondary">
                      {t("NIT El Salvador", "El Salvador NIT")}
                    </Typography>
                    <Typography variant="body1" fontWeight={600}>
                      {company.nit}
                    </Typography>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography variant="caption" color="text.secondary">
                      {t("NRC (Registro Contribuyente)", "NRC (Taxpayer Registry)")}
                    </Typography>
                    <Typography variant="body1" fontWeight={600}>
                      {company.nrc}
                    </Typography>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Divider sx={{ my: 1 }} />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography variant="caption" color="text.secondary">
                      {t("Contacto Autorizado", "Authorized Contact")}
                    </Typography>
                    <Typography variant="body1" fontWeight={500}>
                      {company.contactName}
                    </Typography>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography variant="caption" color="text.secondary">
                      {t("Correo Electrónico", "Email Address")}
                    </Typography>
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <IconMail size={16} color="#64748B" />
                      <Typography variant="body2">{company.email}</Typography>
                    </Stack>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography variant="caption" color="text.secondary">
                      {t("Teléfono", "Phone")}
                    </Typography>
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <IconPhone size={16} color="#64748B" />
                      <Typography variant="body2">{company.phone}</Typography>
                    </Stack>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography variant="caption" color="text.secondary">
                      {t("WhatsApp Operativo", "Operational WhatsApp")}
                    </Typography>
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <IconBrandWhatsapp size={16} color="#22C55E" />
                      <Typography variant="body2">{company.whatsapp}</Typography>
                    </Stack>
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <Typography variant="caption" color="text.secondary">
                      {t("Dirección Fiscal / Operativa", "Tax / Operational Address")}
                    </Typography>
                    <Stack direction="row" spacing={0.5} alignItems="flex-start" sx={{ mt: 0.5 }}>
                      <IconMapPin size={16} color="#64748B" style={{ marginTop: 2 }} />
                      <Typography variant="body2">{company.address}</Typography>
                    </Stack>
                  </Grid>
                </Grid>
              </CardContent>
            </Card>

            {/* Módulo de Centros de Costo */}
            <CostCenterManager
              companyId={company.id}
              countryCode={companyCountry}
            />
          </Stack>
        </Grid>

        {/* Columna Derecha: Estado de Cuenta y Acciones */}
        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={3}>
            {/* Card Saldo y Balance */}
            <CompanyBalanceCard company={company} />

            {/* Acciones Rápidas */}
            <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
              <CardContent>
                <Typography variant="h6" fontWeight={600} sx={{ mb: 1.5 }}>
                  {t("Operaciones Rápidas", "Quick Actions")}
                </Typography>
                <Stack spacing={1.5}>
                  <Button
                    variant="contained"
                    fullWidth
                    component={Link}
                    href={`/Solicitudes/nueva?companyId=${company.id}`}
                  >
                    {t("Nueva Solicitud para esta Empresa", "New Request for This Company")}
                  </Button>
                  <Button
                    variant="outlined"
                    fullWidth
                    component={Link}
                    href={`/Facturacion?companyId=${company.id}`}
                  >
                    {t("Ver Facturas de la Empresa", "View Company Invoices")}
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          </Stack>
        </Grid>
      </Grid>

      {/* Modal Editar */}
      <CompanyForm
        open={openEditModal}
        onClose={() => setOpenEditModal(false)}
        onSubmit={handleUpdate}
        initialData={company}
        countryId={companyCountry}
      />
    </PageContainer>
  );
}
