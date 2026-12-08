"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Typography,
  Button,
  Stack,
  Grid,
  Card,
  CardContent,
  TextField,
  MenuItem,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  LinearProgress,
  CircularProgress,
  Divider,
} from "@mui/material";
import {
  IconPlus,
  IconCar,
  IconCheck,
  IconCurrencyDollar,
  IconRoad,
  IconBuildingSkyscraper,
  IconClock,
  IconArrowRight,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import DashboardCard from "@/app/(DashboardLayout)/components/shared/DashboardCard";
import StatusBadge from "../_components/StatusBadge";
import { B2BCompany, B2BServiceRequest, B2BVehicle } from "@/types/b2b";
import {
  subscribeToB2BCompanies,
  subscribeToB2BRequests,
  subscribeToB2BVehicles,
} from "@/services/b2b";
import {
  listPlatformScheduledTripsCallable,
  listPlatformTripsCallable,
} from "@/utils/functions";
import { useLanguage } from "@/contexts/LanguageContext";

const ACTIVE_STATUSES = [
  "requested",
  "seeking_driver",
  "confirmed",
  "assigned",
  "enRoute",
  "driverArrived",
  "inService",
  "arrived",
];

/**
 * CF-99 — el conteo de pasajeros lo publica la reserva desde el backend. Un documento
 * que no lo trae deja el hueco marcado con `NaN` —«no hay número»— en lugar de
 * deducirlo del rótulo de la categoría. `Number.isFinite` separa un conteo real de
 * la ausencia.
 */
const UNKNOWN_PASSENGERS = Number.NaN;

/** Colores de las barras del gráfico de categorías, en orden de demanda. */
const CATEGORY_CHART_COLORS = [
  "primary",
  "secondary",
  "warning",
  "success",
  "info",
] as const;

const B2BDashboardPage = () => {
  const router = useRouter();
  const { isEn, t } = useLanguage();
  const [requests, setRequests] = useState<B2BServiceRequest[]>([]);
  const [companies, setCompanies] = useState<B2BCompany[]>([]);
  const [vehicles, setVehicles] = useState<B2BVehicle[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("all");
  const [periodFilter, setPeriodFilter] = useState<"week" | "month" | "all">(
    "month"
  );

  useEffect(() => {
    const unsubReqs = subscribeToB2BRequests(
      (data) => {
        setRequests(data);
        setLoading(false);
      },
      undefined,
      () => setLoading(false)
    );

    const unsubComps = subscribeToB2BCompanies((data) => setCompanies(data));
    const unsubVehs = subscribeToB2BVehicles((data) => setVehicles(data));

    Promise.allSettled([
      listPlatformScheduledTripsCallable({ countryId: "sv", limit: 50 }),
      listPlatformTripsCallable({ countryId: "sv", limit: 50 }),
    ]).then(([schedRes, tripsRes]) => {
      const additional: B2BServiceRequest[] = [];
      if (schedRes.status === "fulfilled" && schedRes.value.data?.scheduledTrips) {
        for (const st of schedRes.value.data.scheduledTrips) {
          additional.push({
            id: st.scheduledTripId,
            folio: `RES-${st.scheduledTripId.slice(0, 8).toUpperCase()}`,
            scheduledTripId: st.scheduledTripId,
            companyId: st.companyId || "general",
            status: (st.status === "dispatched"
              ? "inService"
              : st.status === "completed"
              ? "completed"
              : st.status === "cancelled"
              ? "cancelled"
              : "assigned") as any,
            // S4: la categoría es el id del catálogo tal como lo guardó el alta.
            // Colapsar un id desconocido a `suv` inventaba la categoría pedida.
            vehicleCategory: st.categoryId as B2BVehicle["category"],
            passengersCount: st.passengerCount ?? UNKNOWN_PASSENGERS,
            origin: {
              address: st.originAddress || "San Salvador",
              lat: 13.6929,
              lng: -89.2182,
            },
            destination: {
              address: st.destinationAddress || "Santa Tecla",
              lat: 13.6769,
              lng: -89.2797,
            },
            scheduledAt: st.scheduledPickupAt,
            farePrice: st.totalAmount || 0,
            costEstimate: st.totalAmount || 0,
            createdAt: st.scheduledPickupAt,
          } as unknown as B2BServiceRequest);
        }
      }
      if (additional.length > 0) {
        setRequests((prev) => {
          const existingIds = new Set(
            prev.map((p) => p.id || p.tripId || (p as any).scheduledTripId)
          );
          const toAdd = additional.filter((a) => !existingIds.has(a.id));
          return [...prev, ...toAdd];
        });
      }
    });

    return () => {
      unsubReqs();
      unsubComps();
      unsubVehs();
    };
  }, []);

  const filteredRequests = useMemo(() => {
    const now = Date.now();
    const cutoffMs =
      periodFilter === "week"
        ? 7 * 24 * 60 * 60 * 1000
        : periodFilter === "month"
        ? 30 * 24 * 60 * 60 * 1000
        : Infinity;

    return requests.filter((req) => {
      if (selectedCompanyId !== "all" && req.companyId !== selectedCompanyId) {
        return false;
      }
      if (cutoffMs !== Infinity) {
        const ts =
          (req.createdAt as any)?.toMillis?.() ||
          ((req.createdAt as any)?.seconds
            ? (req.createdAt as any).seconds * 1000
            : Date.parse(String(req.scheduledAt || "")) || now);
        if (now - ts > cutoffMs) return false;
      }
      return true;
    });
  }, [requests, selectedCompanyId, periodFilter]);

  const metrics = useMemo(() => {
    const inProgress = filteredRequests.filter((r) =>
      ACTIVE_STATUSES.includes(r.status)
    ).length;

    const completedList = filteredRequests.filter(
      (r) => r.status === "completed" || r.status === "invoiced"
    );

    const billableList = filteredRequests.filter(
      (r) => r.status !== "cancelled" && r.status !== "rejected"
    );

    const totalSpend = billableList.reduce(
      (acc, r) =>
        acc +
        Number(r.finalAmount ?? r.tariffApplied?.calculatedAmount ?? 0),
      0
    );

    const totalKm = billableList.reduce(
      (acc, r) => acc + Number(r.estimatedDistanceKm || 0),
      0
    );

    // S4: la demanda se cuenta por el id REAL de la categoría. Antes eran tres
    // cubetas fijas: una reserva `van` no aparecía en ninguna y un id desconocido se
    // contaba como `suv`.
    const byCategory: Record<string, number> = {};
    for (const r of filteredRequests) {
      const categoryId =
        typeof r.vehicleCategory === "string" && r.vehicleCategory.trim() !== ""
          ? r.vehicleCategory.trim()
          : "s/d";
      byCategory[categoryId] = (byCategory[categoryId] || 0) + 1;
    }

    // Agrupación por Centro de Costo
    const costCenterMap = new Map<
      string,
      { name: string; companyName: string; count: number; amount: number }
    >();
    billableList.forEach((r) => {
      const key = `${r.companyId}_${r.costCenterName || "General"}`;
      const prev = costCenterMap.get(key) || {
        name: r.costCenterName || t("General", "General"),
        companyName: r.companyName || t("Empresa B2B", "B2B Company"),
        count: 0,
        amount: 0,
      };
      prev.count += 1;
      prev.amount += Number(
        r.finalAmount ?? r.tariffApplied?.calculatedAmount ?? 0
      );
      costCenterMap.set(key, prev);
    });

    return {
      inProgress,
      completed: completedList.length,
      totalSpend,
      totalKm: Number(totalKm.toFixed(1)),
      byCategory,
      costCenters: Array.from(costCenterMap.values()).sort(
        (a, b) => b.amount - a.amount
      ),
    };
  }, [filteredRequests, t]);

  const totalRequestsCount = Math.max(1, filteredRequests.length);

  return (
    <PageContainer
      title={t(
        "Dashboard B2B El Salvador | Lilo Corporativo",
        "B2B Dashboard El Salvador | Lilo Corporate"
      )}
      description={t(
        "Indicadores en tiempo real, gasto acumulado, gráficas por categoría y centro de costo e historial centralizado",
        "Real-time indicators, cumulative spend, charts by category and cost center, and centralized history"
      )}
    >
      <Box>
        <Stack
          direction={{ xs: "column", md: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "flex-start", md: "center" }}
          spacing={2}
          mb={3}
        >
          <Box>
            <Typography variant="h4" fontWeight={700}>
              {t("Dashboard Corporativo B2B (H2.3)", "B2B Corporate Dashboard (H2.3)")}
            </Typography>
            <Typography variant="body2" color="textSecondary">
              {t(
                "Monitoreo ejecutivo en tiempo real de traslados, consumo presupuestario y operación en El Salvador",
                "Real-time executive monitoring of trips, budget consumption, and operations in El Salvador"
              )}
            </Typography>
          </Box>

          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
            <TextField
              select
              size="small"
              label={t("Empresa Corporativa", "Corporate Company")}
              value={selectedCompanyId}
              onChange={(e) => setSelectedCompanyId(e.target.value)}
              sx={{ minWidth: 220 }}
            >
              <MenuItem value="all">
                {t("Todas las Empresas SV", "All SV Companies")}
              </MenuItem>
              {companies.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.tradeName || c.legalName}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label={t("Periodo", "Period")}
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value as any)}
              sx={{ minWidth: 150 }}
            >
              <MenuItem value="week">{t("Últimos 7 días", "Last 7 days")}</MenuItem>
              <MenuItem value="month">{t("Últimos 30 días", "Last 30 days")}</MenuItem>
              <MenuItem value="all">{t("Histórico Total", "All Time")}</MenuItem>
            </TextField>

            <Button
              variant="contained"
              startIcon={<IconPlus size={18} />}
              onClick={() => router.push("/Solicitudes/nueva")}
            >
              {t("Nueva Solicitud B2B", "New B2B Request")}
            </Button>
          </Stack>
        </Stack>

        {/* Tarjetas KPI en Tiempo Real */}
        <Grid container spacing={2.5} mb={3}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Card
              elevation={0}
              sx={{
                border: "1px solid",
                borderColor: "divider",
                bgcolor: "#f8fafc",
              }}
            >
              <CardContent>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                >
                  <Box>
                    <Typography
                      variant="caption"
                      color="textSecondary"
                      fontWeight={700}
                    >
                      {t("SOLICITUDES EN CURSO", "ACTIVE REQUESTS")}
                    </Typography>
                    <Typography
                      variant="h3"
                      fontWeight={800}
                      color="warning.main"
                    >
                      {metrics.inProgress}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {t("Activas o en ruta ahora", "Active or en route now")}
                    </Typography>
                  </Box>
                  <IconClock size={36} color="#f59e0b" />
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
              <CardContent>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                >
                  <Box>
                    <Typography
                      variant="caption"
                      color="textSecondary"
                      fontWeight={700}
                    >
                      {t("SERVICIOS COMPLETADOS", "COMPLETED SERVICES")}
                    </Typography>
                    <Typography
                      variant="h3"
                      fontWeight={800}
                      color="success.main"
                    >
                      {metrics.completed}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {isEn
                        ? `Of ${filteredRequests.length} total requests`
                        : `De ${filteredRequests.length} solicitudes totales`}
                    </Typography>
                  </Box>
                  <IconCheck size={36} color="#16a34a" />
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
              <CardContent>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                >
                  <Box>
                    <Typography
                      variant="caption"
                      color="textSecondary"
                      fontWeight={700}
                    >
                      {t("GASTO ACUMULADO (USD)", "CUMULATIVE SPEND (USD)")}
                    </Typography>
                    <Typography
                      variant="h3"
                      fontWeight={800}
                      color="primary.main"
                    >
                      ${metrics.totalSpend.toFixed(2)}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {t("Tarifa oficial B2B SV", "Official B2B SV tariff")}
                    </Typography>
                  </Box>
                  <IconCurrencyDollar size={36} color="#2563eb" />
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider" }}>
              <CardContent>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                >
                  <Box>
                    <Typography
                      variant="caption"
                      color="textSecondary"
                      fontWeight={700}
                    >
                      {t("KILÓMETROS RECORRIDOS", "KILOMETERS TRAVELED")}
                    </Typography>
                    <Typography variant="h3" fontWeight={800}>
                      {metrics.totalKm} km
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {vehicles.filter((v) => v.status === "active").length}{" "}
                      {t("unidades operativas", "active units")}
                    </Typography>
                  </Box>
                  <IconRoad size={36} color="#64748b" />
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Gráficos de Distribución por Categoría y Consumo por Centro de Costo */}
        <Grid container spacing={3} mb={3}>
          <Grid size={{ xs: 12, md: 6 }}>
            <DashboardCard
              title={t(
                "Distribución por Categoría Vehicular",
                "Distribution by Vehicle Category"
              )}
              subtitle={t(
                "Demanda por categoría del catálogo en el periodo seleccionado",
                "Demand by catalog category in the selected period"
              )}
            >
              <Stack spacing={2.5} mt={1}>
                {Object.entries(metrics.byCategory)
                  .sort((a, b) => b[1] - a[1])
                  .map(([categoryId, count], idx) => (
                    <Box key={categoryId}>
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        mb={0.5}
                      >
                        <Typography variant="body2" fontWeight={600}>
                          {categoryId === "s/d"
                            ? t("S/D", "N/A")
                            : categoryId.toUpperCase()}
                        </Typography>
                        <Typography variant="body2" fontWeight={700}>
                          {count} {t("servicios", "services")}
                        </Typography>
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        value={(count / totalRequestsCount) * 100}
                        color={
                          CATEGORY_CHART_COLORS[
                            idx % CATEGORY_CHART_COLORS.length
                          ]
                        }
                        sx={{ height: 10, borderRadius: 5 }}
                      />
                    </Box>
                  ))}
                {Object.keys(metrics.byCategory).length === 0 && (
                  <Typography variant="body2" color="textSecondary">
                    {t(
                      "No hay servicios registrados en este periodo.",
                      "No services recorded in this period."
                    )}
                  </Typography>
                )}
              </Stack>
            </DashboardCard>
          </Grid>

          <Grid size={{ xs: 12, md: 6 }}>
            <DashboardCard
              title={t(
                "Consumo por Centro de Costo / Departamento",
                "Spend by Cost Center / Department"
              )}
              subtitle={t(
                "Gasto corporativo acumulado en el periodo seleccionado",
                "Cumulative corporate spend in the selected period"
              )}
            >
              {metrics.costCenters.length === 0 ? (
                <Typography variant="body2" color="textSecondary" py={3}>
                  {t(
                    "No hay consumos registrados en este periodo.",
                    "No spend recorded in this period."
                  )}
                </Typography>
              ) : (
                <Stack spacing={2} mt={1}>
                  {metrics.costCenters.slice(0, 5).map((cc, idx) => (
                    <Box key={idx}>
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                      >
                        <Box>
                          <Typography variant="subtitle2" fontWeight={700}>
                            {cc.name}
                          </Typography>
                          <Typography variant="caption" color="textSecondary">
                            {cc.companyName} · {cc.count} {t("traslado(s)", "trip(s)")}
                          </Typography>
                        </Box>
                        <Chip
                          label={`$${cc.amount.toFixed(2)} USD`}
                          color="primary"
                          size="small"
                          sx={{ fontWeight: 700 }}
                        />
                      </Stack>
                      <Divider sx={{ mt: 1.5 }} />
                    </Box>
                  ))}
                </Stack>
              )}
            </DashboardCard>
          </Grid>
        </Grid>

        {/* Historial Centralizado de Traslados en Tiempo Real */}
        <DashboardCard
          title={t(
            "Historial Centralizado de Traslados B2B",
            "Centralized B2B Trip History"
          )}
          subtitle={t(
            "Últimas solicitudes corporativas sincronizadas en tiempo real",
            "Latest corporate requests synced in real time"
          )}
          action={
            <Button
              size="small"
              endIcon={<IconArrowRight size={16} />}
              onClick={() => router.push("/Solicitudes")}
            >
              {t("Ver Monitoreo Completo", "View Full Monitoring")}
            </Button>
          }
        >
          {loading ? (
            <Box display="flex" justifyContent="center" py={5}>
              <CircularProgress />
            </Box>
          ) : filteredRequests.length === 0 ? (
            <Box textAlign="center" py={5}>
              <Typography variant="body1" color="textSecondary" mb={2}>
                {t(
                  "Aún no hay solicitudes registradas para los filtros seleccionados.",
                  "No requests recorded yet for the selected filters."
                )}
              </Typography>
              <Button
                variant="contained"
                startIcon={<IconPlus size={18} />}
                onClick={() => router.push("/Solicitudes/nueva")}
              >
                {t("Crear Solicitud de Traslado", "Create Trip Request")}
              </Button>
            </Box>
          ) : (
            <TableContainer component={Paper} elevation={0}>
              <Table sx={{ minWidth: 850 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>{t("Folio", "Folio / ID")}</TableCell>
                    <TableCell>
                      {t("Empresa / Centro de Costo", "Company / Cost Center")}
                    </TableCell>
                    <TableCell>
                      {t("Ruta (Origen → Destino)", "Route (Origin → Destination)")}
                    </TableCell>
                    <TableCell>{t("Categoría & Pax", "Category & Pax")}</TableCell>
                    <TableCell>{t("Conductor / Unidad", "Driver / Vehicle")}</TableCell>
                    <TableCell align="right">{t("Tarifa USD", "Fare USD")}</TableCell>
                    <TableCell align="center">{t("Estado en Vivo", "Live Status")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredRequests.slice(0, 10).map((req) => (
                    <TableRow
                      key={req.id}
                      hover
                      sx={{ cursor: "pointer" }}
                      onClick={() => router.push("/Solicitudes")}
                    >
                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={700}>
                          {req.folio}
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          {req.roundTrip
                            ? t("Ida y Vuelta", "Round Trip")
                            : t("Solo Ida", "One Way")}{" "}
                          · {req.estimatedDistanceKm} km
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {req.companyName}
                        </Typography>
                        <Typography variant="caption" color="textSecondary">
                          CC: {req.costCenterName || t("General", "General")}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography
                          variant="body2"
                          noWrap
                          sx={{ maxWidth: 250 }}
                        >
                          <strong>{t("De:", "From:")}</strong> {req.origin?.address}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="textSecondary"
                          noWrap
                          sx={{ maxWidth: 250, display: "block" }}
                        >
                          <strong>{t("A:", "To:")}</strong> {req.destination?.address}
                          {req.stops && req.stops.length > 0
                            ? ` (+${req.stops.length} ${t("parada", "stop")})`
                            : ""}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={`${(
                            req.vehicleCategory || t("s/d", "N/A")
                          ).toUpperCase()} · ${
                            Number.isFinite(req.passengersCount)
                              ? `${req.passengersCount} pax`
                              : t("pax s/d", "pax N/A")
                          }`}
                          variant="outlined"
                        />
                      </TableCell>
                      <TableCell>
                        {req.assignedDriverName ? (
                          <Box>
                            <Typography variant="body2" fontWeight={600}>
                              {req.assignedDriverName}
                            </Typography>
                            <Typography variant="caption" color="textSecondary">
                              {t("Placa:", "Plate:")}{" "}
                              {req.assignedVehiclePlate || t("Asignada", "Assigned")}
                            </Typography>
                          </Box>
                        ) : (
                          <Typography variant="caption" color="warning.main" fontWeight={600}>
                            {t("Pendiente de despacho", "Pending dispatch")}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="subtitle2" fontWeight={700}>
                          $
                          {Number(
                            req.finalAmount ??
                              req.tariffApplied?.calculatedAmount ??
                              0
                          ).toFixed(2)}
                        </Typography>
                      </TableCell>
                      <TableCell align="center">
                        <StatusBadge status={req.status} type="request" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DashboardCard>
      </Box>
    </PageContainer>
  );
};

export default B2BDashboardPage;
