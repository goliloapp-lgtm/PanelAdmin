"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Typography,
  Button,
  Stack,
  TextField,
  InputAdornment,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  Drawer,
  Stepper,
  Step,
  StepLabel,
  Divider,
  Alert,
  CircularProgress,
  Card,
  CardContent,
  Grid,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from "@mui/material";
import {
  IconPlus,
  IconSearch,
  IconMapPin,
  IconCar,
  IconUser,
  IconPackage,
  IconCheck,
  IconPlayerPlay,
  IconClock,
  IconSend,
  IconX,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import DashboardCard from "@/app/(DashboardLayout)/components/shared/DashboardCard";
import { ref, onValue } from "firebase/database";
import { doc, getDoc } from "firebase/firestore";
import { rtdb, db } from "@/utils/firebase";
import {
  listEligibleDriversCallable,
  EligibleDriverView,
  listTripEventsCallable,
  TripEventRow,
  listTripIncidentsCallable,
  TripIncidentRow,
  resolveTripIncidentCallable,
  updateOperationsConfigCallable,
  listPlatformScheduledTripsCallable,
  PlatformScheduledTripRow,
  listPlatformTripsCallable,
  writeTripHistoryCallable,
  platformAdvanceTripCallable,
  platformShiftScheduledPickupCallable,
  platformDispatchScheduledTripCallable,
  approveScheduledTripForCompanyCallable,
  rejectScheduledTripForCompanyCallable,
} from "@/utils/functions";
import GoogleTripTrackingMap from "../_components/GoogleTripTrackingMap";
import DualScrollWrapper from "../../components/shared/DualScrollWrapper";
import StatusBadge from "../_components/StatusBadge";
import toast from "react-hot-toast";
import { formatFriendlyError } from "@/utils/friendlyError";
import {
  B2BCompany,
  B2BRequestStatus,
  B2BServiceRequest,
  B2BVehicle,
  VehicleCategory,
} from "@/types/b2b";
import {
  subscribeToB2BCompanies,
  subscribeToB2BRequests,
  subscribeToB2BVehicles,
  assignB2BRequestVehicleAndDriver,
  updateB2BRequestStatus,
  cancelB2BCompanyReservation,
  withdrawB2BDriverAvailability,
  releaseB2BRequestToPool,
  reportB2BTripProblem,
  reassignB2BTripDriver,
} from "@/services/b2b";
import {
  mapRawTripStatus,
  getLifecycleStepIndex,
  LIFECYCLE_STEPS,
} from "@/utils/tripStatus";
import { useLanguage } from "@/contexts/LanguageContext";

/**
 * CF-93 — La recogida llega del callable como instante ISO y el toast la muestra en la
 * zona del operador. Un valor que no parsea se muestra tal cual: es mejor ver lo que
 * devolvio el servidor que un «Invalid Date».
 */
const formatPickupInstant = (value: string, isEn = false): string => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? String(value)
    : parsed.toLocaleString(isEn ? "en-US" : "es-SV");
};

/**
 * S4 — `listPlatformScheduledTrips` no publica la cantidad de pasajeros de la reserva.
 * La fila marca ese hueco con `NaN` —«no hay número»— en lugar de deducirlo del
 * rótulo de la categoría. `Number.isFinite` separa un conteo real de la ausencia.
 */
const UNKNOWN_PASSENGERS = Number.NaN;

/** El conteo del documento tal cual, o el hueco: nunca uno inventado. */
const readPassengerCount = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : UNKNOWN_PASSENGERS;
};

/**
 * CF-93 — Los estados PRE-despacho que `platformShiftScheduledPickup` acepta
 * (`SHIFTABLE_SCHEDULED_TRIP_STATUSES` en las functions). Se repite la lista aca porque
 * el panel no comparte codigo con el backend: `dispatched`, las terminales y
 * `pending_approval` quedan fuera solos.
 */
const PRE_DISPATCH_RAW_STATUSES: readonly string[] = [
  "available",
  "offered",
  "driver_rejected",
  "driver_assigned",
];

const B2BSolicitudesPage = () => {
  const router = useRouter();
  const { isEn, t } = useLanguage();
  const [rawRequests, setRawRequests] = useState<B2BServiceRequest[]>([]);
  const [platformScheduledTrips, setPlatformScheduledTrips] = useState<
    PlatformScheduledTripRow[]
  >([]);
  const [platformTrips, setPlatformTrips] = useState<any[]>([]);
  const [companies, setCompanies] = useState<B2BCompany[]>([]);
  const [vehicles, setVehicles] = useState<B2BVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedbackState] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const setFeedback = (
    next: { type: "success" | "error"; message: string } | null
  ) => {
    if (!next) {
      setFeedbackState(null);
      return;
    }
    const cleanMsg =
      next.type === "error"
        ? formatFriendlyError(next.message, undefined, isEn)
        : next.message.replace(/\((?:CF|LO|D)-\d+(?:\.\d+)?\)/gi, "").trim();
    setFeedbackState({ type: next.type, message: cleanMsg });
    if (next.type === "error") {
      toast.error(cleanMsg);
    } else {
      toast.success(cleanMsg);
    }
  };

  const [searchTerm, setSearchTerm] = useState("");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Drawer de Monitoreo en Tiempo Real (H2.5-FE + H3 Despacho/Incidencias)
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(
    null
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>("");
  const [updating, setUpdating] = useState(false);

  // CF-57, CF-61, CF-63, CF-64, CF-49
  const [eligibleDrivers, setEligibleDrivers] = useState<EligibleDriverView[]>(
    []
  );
  const [tripEvents, setTripEvents] = useState<TripEventRow[]>([]);
  const [tripIncidents, setTripIncidents] = useState<TripIncidentRow[]>([]);
  const [resolvingIncidentId, setResolvingIncidentId] = useState<string | null>(
    null
  );
  const [resolutionCode, setResolutionCode] = useState<
    | "no_action"
    | "driver_warning"
    | "company_credit"
    | "trip_cancelled"
    | "trip_refunded"
    | "other"
  >("no_action");
  const [resolutionNote, setResolutionNote] = useState("");

  // Reusable MUI Dialog for reasons (eliminating raw browser window.prompt)
  interface ReasonDialogState {
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    confirmColor: "primary" | "error" | "warning" | "success";
    onConfirm: (reason: string) => Promise<void> | void;
  }
  const [reasonDialog, setReasonDialog] = useState<ReasonDialogState>({
    open: false,
    title: "",
    description: "",
    confirmLabel: "",
    confirmColor: "primary",
    onConfirm: () => {},
  });
  const [reasonInput, setReasonInput] = useState("");

  const openReasonModal = (
    config: Omit<ReasonDialogState, "open"> & { defaultReason?: string }
  ) => {
    setReasonInput(config.defaultReason || "");
    setReasonDialog({
      ...config,
      open: true,
    });
  };

  const [showOpsConfig, setShowOpsConfig] = useState(false);
  const [deadTimeMinutes, setDeadTimeMinutes] = useState(60);
  const [reminderLeadMinutes, setReminderLeadMinutes] = useState(360);
  const [assignmentWaitMinutes, setAssignmentWaitMinutes] = useState(15);
  const [adminPortalUrl, setAdminPortalUrl] = useState(
    "https://admin.liloapp.com/"
  );
  const [companyPortalUrl, setCompanyPortalUrl] = useState(
    "https://b2b.liloapp.com/"
  );
  const [opsReason, setOpsReason] = useState(() =>
    t("Ajuste operativo de plataforma", "Platform operations adjustment")
  );
  const [savingOps, setSavingOps] = useState(false);

  const isFetchingTripsRef = React.useRef(false);

  const fetchScheduledTrips = async () => {
    if (isFetchingTripsRef.current) return;
    try {
      isFetchingTripsRef.current = true;
      const [resSched, resTrips] = await Promise.allSettled([
        listPlatformScheduledTripsCallable({ countryId: "sv" }),
        listPlatformTripsCallable({ countryId: "sv", limit: 50 }),
      ]);
      if (
        resSched.status === "fulfilled" &&
        resSched.value.data?.scheduledTrips
      ) {
        setPlatformScheduledTrips(resSched.value.data.scheduledTrips);
      }
      if (
        resTrips.status === "fulfilled" &&
        (resTrips.value.data as any)?.trips
      ) {
        setPlatformTrips((resTrips.value.data as any).trips);
      }
    } catch (err: any) {
      console.warn("[Solicitudes] fetch trips error:", err?.message || err);
    } finally {
      isFetchingTripsRef.current = false;
    }
  };

  useEffect(() => {
    const unsubReqs = subscribeToB2BRequests(
      (data) => {
        setRawRequests(data);
        setLoading(false);
      },
      undefined,
      () => setLoading(false)
    );
    const unsubComps = subscribeToB2BCompanies((data) => setCompanies(data));
    const unsubVehs = subscribeToB2BVehicles((data) => setVehicles(data));

    fetchScheduledTrips();
    // Polling controlado cada 12s (pausado en segundo plano) + refetch en focus/visibility + listener RTDB
    const refreshIfVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void fetchScheduledTrips();
    };
    const interval = setInterval(refreshIfVisible, 12000);
    const onFocus = () => void fetchScheduledTrips();
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchScheduledTrips();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    getDoc(doc(db, "platformConfig", "operations"))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          if (typeof d.deadTimeMinutes === "number")
            setDeadTimeMinutes(d.deadTimeMinutes);
          if (typeof d.reminderLeadMinutes === "number")
            setReminderLeadMinutes(d.reminderLeadMinutes);
          if (typeof d.assignmentWaitMinutes === "number")
            setAssignmentWaitMinutes(d.assignmentWaitMinutes);
          if (typeof d.adminPortalUrl === "string")
            setAdminPortalUrl(d.adminPortalUrl);
          if (typeof d.companyPortalUrl === "string")
            setCompanyPortalUrl(d.companyPortalUrl);
        }
      })
      .catch(() => {});

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      unsubReqs();
      unsubComps();
      unsubVehs();
    };
  }, []);

  const mappedScheduledRequests = useMemo<B2BServiceRequest[]>(() => {
    return platformScheduledTrips.map((st) => {
      const liveTrip = platformTrips.find(
        (t) => t.tripId === st.scheduledTripId || t.tripId === (st as any).id
      );
      const effectiveRawStatus = liveTrip?.status || st.status;
      const mappedStatus = mapRawTripStatus(effectiveRawStatus);
      const effectiveVehId = st.acceptedVehicleId || liveTrip?.vehicleId;
      const veh = vehicles.find((v) => v.id === effectiveVehId);
      const comp = companies.find((c) => c.id === st.companyId);

      const isSeeking =
        mappedStatus === "seeking_driver" || mappedStatus === "requested";
      const driverName = isSeeking
        ? undefined
        : veh?.driverName ||
          liveTrip?.driverName ||
          (st as any).driverName ||
          undefined;
      const driverPhone = isSeeking
        ? undefined
        : veh?.driverPhone ||
          liveTrip?.driverPhone ||
          (st as any).driverPhone ||
          undefined;
      const driverId = isSeeking
        ? undefined
        : (st as any).driverId ||
          liveTrip?.driverId ||
          veh?.driverId ||
          undefined;
      const vehiclePlate = isSeeking
        ? undefined
        : veh?.plate ||
          liveTrip?.vehiclePlate ||
          (st as any).vehiclePlate ||
          undefined;

      const readFiniteCoord = (value: unknown): number | undefined =>
        typeof value === "number" && Number.isFinite(value) ? value : undefined;

      const originLat = readFiniteCoord((st as any).originLatitude);
      const originLng = readFiniteCoord((st as any).originLongitude);
      const destinationLat = readFiniteCoord((st as any).destinationLatitude);
      const destinationLng = readFiniteCoord((st as any).destinationLongitude);

      return {
        id: st.scheduledTripId,
        tripId: st.scheduledTripId,
        scheduledTripId: st.scheduledTripId,
        folio: (st as any).folio || `B2B-SV-${st.scheduledTripId.slice(0, 6).toUpperCase()}`,
        countryId: "sv",
        companyId: st.companyId || comp?.id || "",
        companyName:
          comp?.tradeName ||
          comp?.legalName ||
          (st.companyId
            ? t("Empresa B2B", "B2B Company")
            : t("Sin Empresa Asignada", "No Company Assigned")),
        costCenterId: (st as any).costCentreId || (st as any).costCenterId || "",
        costCenterName: (st as any).costCentreName || (st as any).costCenterName || "General",
        requestedByUid: (st as any).requestedByUid || "",
        requestedByName:
          (st as any).requestedByName ||
          t("Coordinador Corporativo", "Corporate Coordinator"),
        travellerId: st.travellerId || "",
        travellerName:
          (st as any).travellerName ||
          (st.travellerId ? t("Viajero Corporativo", "Corporate Traveller") : ""),
        passengersCount: readPassengerCount((st as any).passengerCount),
        passengerNames: (st as any).passengerName ? [(st as any).passengerName] : [],
        passengerPhone: (st as any).passengerPhone || "",
        // S4: la categoría es el id del catálogo tal como lo guardó el alta (`van`,
        // `bus-coaster`, `pickup-doble-cabina`). Lo que se va es el colapso a `suv`,
        // que convertía cualquier id desconocido en una categoría que nadie pidió.
        vehicleCategory: st.categoryId as VehicleCategory,
        hasCargo: Boolean((st as any).hasCargo),
        cargoDescription:
          typeof (st as any).cargoDescription === "string"
            ? (st as any).cargoDescription
            : "",
        origin: {
          address: st.originAddress,
          ...(originLat !== undefined && originLng !== undefined
            ? { lat: originLat, lng: originLng }
            : {}),
        },
        stops: [],
        destination: {
          address: st.destinationAddress,
          ...(destinationLat !== undefined && destinationLng !== undefined
            ? { lat: destinationLat, lng: destinationLng }
            : {}),
        },
        roundTrip: false,
        legs: [
          {
            distance: (st as any).chargedDistance ?? 0,
            durationMinutes: 25,
          },
        ],
        scheduledAt: st.scheduledPickupAt,
        createdAt: (st as any).createdAt || undefined,
        isImmediate: false,
        // CF-99: la distancia, la tarifa y el piso son los hechos que la reserva
        // guardó al cotizarse. Lo que falta queda sin definir; no se rellena.
        estimatedDistanceKm: (st as any).chargedDistance,
        estimatedDurationMinutes: (st as any).durationMinutes,
        tariffApplied: {
          category: st.categoryId as VehicleCategory,
          ratePerKm: (st as any).appliedFareRate,
          baseDistanceKm: (st as any).billableDistance,
          calculatedAmount: st.totalAmount,
          // El «Mínimo» de la ficha era este piso impreso como importe. Ahora viaja
          // como lo que es: distancia, con su unidad, y sólo si el documento lo trae.
          minimumDistanceKm: (st as any).minimumDistance,
          distanceUnit: (st as any).distanceUnit,
        },
        // CF-99: el desglose sale del `quote` congelado. Se arma sólo si la reserva
        // trae los tres hechos que el tipo exige: un desglose con ceros sería otro
        // número inventado.
        ...(typeof (st as any).farePrice === "number" &&
        typeof (st as any).chargedDistance === "number" &&
        typeof (st as any).distanceUnit === "string"
          ? {
              fareBreakdown: {
                countryId: "sv",
                currency: st.currencyCode,
                currencyCode: st.currencyCode,
                distanceUnit: (st as any).distanceUnit,
                chargedDistance: (st as any).chargedDistance,
                farePrice: (st as any).farePrice,
                appliedFareRate: (st as any).appliedFareRate,
                commissionRate: (st as any).commissionRate,
                commissionAmount: (st as any).commissionAmount,
                driverEarning: (st as any).driverEarning,
                minimumApplied: (st as any).minimumApplied,
              },
            }
          : {}),
        finalAmount: st.totalAmount,
        assignedDriverId: driverId,
        assignedDriverName: driverName,
        assignedDriverPhone: driverPhone,
        assignedVehicleId: isSeeking ? undefined : effectiveVehId,
        assignedVehiclePlate: vehiclePlate,
        status: mappedStatus,
        rawStatus: effectiveRawStatus,
      };
    });
  }, [platformScheduledTrips, platformTrips, vehicles, companies, t]);

  const requests = useMemo<B2BServiceRequest[]>(() => {
    const list: B2BServiceRequest[] = rawRequests.map((r) => {
      const resolvedStatus = mapRawTripStatus(r.status);
      const isSeeking =
        resolvedStatus === "seeking_driver" || resolvedStatus === "requested";
      const effVehId = r.assignedVehicleId;
      const veh = vehicles.find((v) => v.id === effVehId);
      return {
        ...r,
        status: resolvedStatus,
        rawStatus: (r as any).rawStatus || r.status,
        assignedDriverId: isSeeking
          ? undefined
          : r.assignedDriverId ?? veh?.driverId,
        assignedDriverName: isSeeking
          ? undefined
          : r.assignedDriverName ?? veh?.driverName,
        assignedDriverPhone: isSeeking
          ? undefined
          : r.assignedDriverPhone ?? veh?.driverPhone,
        assignedVehicleId: isSeeking ? undefined : effVehId,
        assignedVehiclePlate: isSeeking
          ? undefined
          : r.assignedVehiclePlate ?? veh?.plate,
      };
    });

    for (const sReq of mappedScheduledRequests) {
      const existingIdx = list.findIndex(
        (r) =>
          r.id === sReq.id ||
          (r as any).scheduledTripId === sReq.id ||
          r.tripId === sReq.id
      );

      const resolvedStatus = sReq.status;
      const isSeeking =
        resolvedStatus === "seeking_driver" || resolvedStatus === "requested";

      if (existingIdx >= 0) {
        list[existingIdx] = {
          ...list[existingIdx],
          ...sReq,
          status: resolvedStatus,
          assignedDriverId: isSeeking
            ? undefined
            : sReq.assignedDriverId ?? list[existingIdx].assignedDriverId,
          assignedDriverName: isSeeking
            ? undefined
            : sReq.assignedDriverName ?? list[existingIdx].assignedDriverName,
          assignedDriverPhone: isSeeking
            ? undefined
            : sReq.assignedDriverPhone ?? list[existingIdx].assignedDriverPhone,
          assignedVehicleId: isSeeking
            ? undefined
            : sReq.assignedVehicleId ?? list[existingIdx].assignedVehicleId,
          assignedVehiclePlate: isSeeking
            ? undefined
            : sReq.assignedVehiclePlate ?? list[existingIdx].assignedVehiclePlate,
          // CF-99: la fila de plataforma publica ahora el conteo y la tarifa, así
          // que lo que llega pisa lo guardado. Lo que no llega —un documento viejo—
          // no pisa nada: la reserva guardada sigue diciendo lo suyo.
          passengersCount: Number.isFinite(sReq.passengersCount)
            ? sReq.passengersCount
            : list[existingIdx].passengersCount,
          tariffApplied: {
            ...sReq.tariffApplied,
            ratePerKm:
              typeof sReq.tariffApplied?.ratePerKm === "number"
                ? sReq.tariffApplied.ratePerKm
                : list[existingIdx].tariffApplied?.ratePerKm,
            minimumDistanceKm:
              typeof sReq.tariffApplied?.minimumDistanceKm === "number"
                ? sReq.tariffApplied.minimumDistanceKm
                : list[existingIdx].tariffApplied?.minimumDistanceKm,
          },
        };
      } else {
        list.push({
          ...sReq,
          status: resolvedStatus,
        });
      }
    }

    const getCreatedTimestamp = (req: B2BServiceRequest): number => {
      const c = req.createdAt as any;
      if (typeof c === "number" && c > 0) return c;
      if (typeof c?.toMillis === "function") return c.toMillis();
      if (typeof c?.seconds === "number") return c.seconds * 1000;
      if (typeof c === "string") {
        const parsed = Date.parse(c);
        if (!isNaN(parsed)) return parsed;
      }
      return Date.parse(String(req.scheduledAt || "")) || 0;
    };

    list.sort((a, b) => getCreatedTimestamp(b) - getCreatedTimestamp(a));

    return list;
  }, [rawRequests, mappedScheduledRequests, vehicles]);

  const activeRequest = useMemo(
    () =>
      requests.find(
        (r) =>
          r.id === selectedRequestId ||
          r.tripId === selectedRequestId ||
          (r as any).scheduledTripId === selectedRequestId
      ) || null,
    [requests, selectedRequestId]
  );

  const activeVehicleId = activeRequest?.assignedVehicleId || "";
  const activeCategoryId = activeRequest?.vehicleCategory || "";
  const activeSchedId = (activeRequest as any)?.scheduledTripId || "";
  const activeTripId = activeRequest?.tripId || "";
  const activeStatus = activeRequest?.status || "";
  const activeIsImmediate = Boolean(activeRequest?.isImmediate);

  // Un viaje ya despachado desmiente al estado de la reserva: un despacho a medias pudo
  // haber escrito `trips/{scheduledTripId}` sin mover la reserva, y el backend rechaza
  // tanto mover la partida como volver a despachar en ese caso.
  const activeHasDispatchedTrip = Boolean(
    activeRequest &&
      platformTrips.some(
        (t) => t.tripId === (activeRequest as any)?.scheduledTripId
      )
  );

  // CF-93 — ¿Se puede mover la partida de esta reserva? El conjunto PRE-despacho del
  // backend es el unico donde la partida sigue siendo una intencion: `dispatched` y las
  // terminales quedan fuera solos.
  const activeIsPreDispatch = Boolean(
    activeRequest &&
      PRE_DISPATCH_RAW_STATUSES.includes(String(activeRequest.rawStatus ?? "")) &&
      !activeHasDispatchedTrip
  );

  // El despacho de plataforma solo tiene sentido sobre una reserva ya asignada a un
  // conductor —`driver_assigned` es el estado CRUDO; el normalizado es `assigned`— y
  // mientras no exista `trips/{scheduledTripId}`: el segundo despacho se rechaza con
  // `failed-precondition`.
  const activeCanDispatch = Boolean(
    activeRequest &&
      activeRequest.rawStatus === "driver_assigned" &&
      !activeHasDispatchedTrip
  );

  const lastFetchedKeyRef = React.useRef<string>("");

  useEffect(() => {
    setSelectedVehicleId(activeVehicleId);

    if (!selectedRequestId) {
      setEligibleDrivers([]);
      setTripEvents([]);
      setTripIncidents([]);
      lastFetchedKeyRef.current = "";
      return;
    }

    const fetchKey = `${selectedRequestId}:${activeStatus}:${activeCategoryId}`;
    if (lastFetchedKeyRef.current === fetchKey) {
      return;
    }
    lastFetchedKeyRef.current = fetchKey;

    // S4: la elegibilidad se consulta con la categoría REAL de la reserva. Antes, un
    // id fuera de la tabla vieja se consultaba como `suv` y la lista traía las
    // unidades de otra categoría. Sin categoría no se sustituye ninguna.
    if (activeCategoryId) {
      listEligibleDriversCallable({
        categoryId: activeCategoryId,
        countryId: "sv",
        ...(activeSchedId && !activeIsImmediate
          ? { scheduledTripId: activeSchedId }
          : activeTripId
            ? { tripId: activeTripId }
            : {}),
      })
        .then((res) => setEligibleDrivers(res.data?.drivers || []))
        .catch(() => setEligibleDrivers([]));
    } else {
      setEligibleDrivers([]);
    }

    const subjectId = activeTripId || activeSchedId || selectedRequestId;
    if (subjectId) {
      listTripEventsCallable({ tripId: subjectId, limit: 25 })
        .then((res) => setTripEvents(res.data?.events || []))
        .catch(() => {});
      listPlatformTripsCallable({ countryId: "sv", limit: 30 })
        .then((res) => {
          if ((res.data as any)?.trips) {
            setPlatformTrips((res.data as any).trips);
          }
        })
        .catch(() => {});
      listTripIncidentsCallable({ tripId: subjectId, limit: 20 })
        .then((res) => setTripIncidents(res.data?.incidents || []))
        .catch(() => setTripIncidents([]));
    }
  }, [
    selectedRequestId,
    activeVehicleId,
    activeCategoryId,
    activeSchedId,
    activeTripId,
    activeStatus,
    activeIsImmediate,
  ]);

  const [driverTelemetry, setDriverTelemetry] = useState<{
    lat?: number;
    lng?: number;
    speed?: number;
    heading?: number;
    status?: string;
  } | null>(null);

  // Escucha de telemetría GPS del conductor en vivo desde RTDB conductores_activos
  useEffect(() => {
    if (!activeRequest?.assignedDriverId) {
      setDriverTelemetry(null);
      return;
    }
    const activeDriverRef = ref(
      rtdb,
      `conductores_activos/${activeRequest.assignedDriverId}`
    );
    const unsub = onValue(activeDriverRef, (snap) => {
      if (snap.exists()) {
        const val = snap.val();
        setDriverTelemetry({
          lat: typeof val.lat === "number" ? val.lat : val.latitude,
          lng: typeof val.lng === "number" ? val.lng : val.longitude,
          speed: val.speed,
          heading: val.bearing ?? val.heading,
          status: val.status,
        });
      } else {
        setDriverTelemetry(null);
      }
    });
    return () => unsub();
  }, [activeRequest?.assignedDriverId]);

  const activeAssignedDriverIdsKey = useMemo(() => {
    const ids = new Set<string>();
    for (const r of requests) {
      if (
        r.assignedDriverId &&
        r.status !== "completed" &&
        r.status !== "cancelled" &&
        r.status !== "rejected"
      ) {
        ids.add(r.assignedDriverId);
      }
    }
    return Array.from(ids).sort().join(",");
  }, [requests]);

  // Reactividad en vivo desde conductores_activos/{driverId} (regla RTDB 9731da6: auth != null)
  useEffect(() => {
    if (!activeAssignedDriverIdsKey) return;
    const driverIds = activeAssignedDriverIdsKey.split(",").filter(Boolean);
    const lastSigs = new Map<string, string>();
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void fetchScheduledTrips();
      }, 250);
    };

    const unsubscribers = driverIds.map((driverId) =>
      onValue(
        ref(rtdb, `conductores_activos/${driverId}`),
        (snap) => {
          const val = snap.val();
          const nextSig =
            val && typeof val === "object"
              ? `${val.status || ""}:${val.currentRideId || ""}:${val.lastStatusUpdate || ""}`
              : "__empty__";
          const prevSig = lastSigs.get(driverId);
          lastSigs.set(driverId, nextSig);
          if (prevSig !== undefined && prevSig !== nextSig) {
            scheduleRefresh();
          }
        },
        (err) => {
          console.warn(`[Solicitudes RTDB] Listener conductor ${driverId}:`, err);
        }
      )
    );

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [activeAssignedDriverIdsKey]);

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        (req.folio || "").toLowerCase().includes(q) ||
        (req.companyName || "").toLowerCase().includes(q) ||
        (req.origin?.address || "").toLowerCase().includes(q) ||
        (req.destination?.address || "").toLowerCase().includes(q) ||
        (req.assignedDriverName || "").toLowerCase().includes(q);

      const matchesCompany =
        companyFilter === "all" || req.companyId === companyFilter;
      const matchesStatus =
        statusFilter === "all" || req.status === statusFilter;

      return matchesSearch && matchesCompany && matchesStatus;
    });
  }, [requests, searchTerm, companyFilter, statusFilter]);

  const compatibleVehicles = useMemo(() => {
    if (!activeRequest) return [];
    // S4: la fila de plataforma no siempre publica el conteo. Antes un `|| 1`
    // convertía «no sé» en 1 pasajero y metía la reserva en la rama de las
    // categorías chicas. Sin conteo no hay techo que comparar: decide la categoría
    // real de la reserva.
    const requestedCount = Number.isFinite(activeRequest.passengersCount)
      ? activeRequest.passengersCount
      : null;
    if (requestedCount !== null && requestedCount > 12) return [];

    const requestedCategoryId = activeRequest.vehicleCategory;

    // La unidad sirve cuando su categoría REAL —el `categoryId` del catálogo, que el
    // parque también guarda— es la pedida. Comparar solo el rótulo colapsado dejaba a
    // una reserva `van` sin unidades y ofrecía un `van` para una reserva `suv`. Los
    // tres rótulos históricos siguen valiendo porque son ids legítimos, y el microbús
    // sigue sirviendo a cualquier categoría chica (Invariante Lilo SV).
    const matchesRequestedCategory = (v: B2BVehicle) =>
      v.categoryId === requestedCategoryId ||
      v.category === requestedCategoryId ||
      (requestedCategoryId === "suv" && v.category === "microbus");

    return vehicles.filter((v) => {
      if (v.status !== "active") return false;

      if (requestedCount === null) {
        return requestedCategoryId ? matchesRequestedCategory(v) : true;
      }

      if (v.maxPassengers < requestedCount) return false;

      // 5 a 12 pasajeros: Exclusivamente Microbús (Invariante Lilo SV)
      if (requestedCount > 4) {
        return v.category === "microbus";
      }

      // 1 a 4 pasajeros: la categoría real de la unidad decide.
      return requestedCategoryId ? matchesRequestedCategory(v) : true;
    });
  }, [vehicles, activeRequest]);

  const handleAssignVehicle = async () => {
    if (!activeRequest || !selectedVehicleId) return;
    const veh = vehicles.find((v) => v.id === selectedVehicleId);
    if (!veh) return;

    // Resolver conductor elegible (CF-57) si el vehículo no tiene driverName persistido
    const eligible = eligibleDrivers.find(
      (e) => e.vehicleId === veh.id || e.plate === veh.plate
    );
    const resolvedDriverId = eligible?.driverId || veh.driverId;
    if (!resolvedDriverId) {
      setFeedback({
        type: "error",
        message: t(
          "La unidad seleccionada no cuenta con un conductor elegible asociado.",
          "The selected vehicle does not have an eligible driver associated with it."
        ),
      });
      return;
    }
    const resolvedDriverName =
      eligible?.name ||
      veh.driverName ||
      t("Conductor Asignado", "Assigned Driver");
    const resolvedDriverPhone =
      eligible?.phone || veh.driverPhone || "";

    setUpdating(true);
    try {
      const schedId = (activeRequest as any)?.scheduledTripId || activeRequest.tripId;
      const targetTripId = activeRequest.tripId || schedId || activeRequest.id;

      // CF-87 Corrección 13: Si el traslado está en `seeking_driver` tras un reporte de problema en ruta,
      // reasignamos vía `reassignTripDriver` (con motivo obligatorio <= 500 caracteres) y vuelve a `in_progress`.
      if (activeRequest.status === "seeking_driver") {
        openReasonModal({
          title: t(
            "Reasignar Conductor a Viaje Reportado",
            "Reassign Driver to Reported Trip"
          ),
          description: t(
            "Ingresa el motivo de reasignación del conductor para auditoría operativa (CF-87):",
            "Enter the reason for driver reassignment for operational audit (CF-87):"
          ),
          defaultReason: activeRequest.notes
            ? t(
                `Reemplazo de unidad por: ${activeRequest.notes}`,
                `Vehicle replacement due to: ${activeRequest.notes}`
              )
            : t(
                "Reasignación operativa por incidencia reportada en ruta",
                "Operational reassignment due to incident reported en route"
              ),
          confirmLabel: t("Reasignar Conductor", "Reassign Driver"),
          confirmColor: "warning",
          onConfirm: async (reasonPrompt) => {
            setUpdating(true);
            try {
              await reassignB2BTripDriver(activeRequest.id, {
                tripId: targetTripId,
                driverId: resolvedDriverId,
                driverName: resolvedDriverName,
                driverPhone: resolvedDriverPhone,
                vehicleId: veh.id,
                vehiclePlate: veh.plate,
                reason: reasonPrompt.trim().slice(0, 500),
              });

              setRawRequests((prev) =>
                prev.map((r) =>
                  r.id === activeRequest.id || r.id === targetTripId
                    ? {
                        ...r,
                        assignedDriverId: resolvedDriverId,
                        assignedDriverName: resolvedDriverName,
                        assignedDriverPhone: resolvedDriverPhone,
                        assignedVehicleId: veh.id,
                        assignedVehiclePlate: veh.plate,
                        status: "inService",
                        notes: reasonPrompt.trim().slice(0, 500),
                      }
                    : r
                )
              );

              listTripEventsCallable({ tripId: targetTripId, limit: 30 })
                .then((res) => setTripEvents(res.data?.events || []))
                .catch(() => {});

              await fetchScheduledTrips();
              setFeedback({
                type: "success",
                message: t(
                  `Conductor reasignado (${resolvedDriverName} · ${veh.plate}) vía reassignTripDriver (CF-87). El viaje continúa en curso.`,
                  `Driver reassigned (${resolvedDriverName} · ${veh.plate}) via reassignTripDriver (CF-87). The trip remains in service.`
                ),
              });
            } catch (err: any) {
              setFeedback({
                type: "error",
                message: formatFriendlyError(
                  err,
                  t(
                    "No fue posible reasignar la unidad.",
                    "Could not reassign the vehicle."
                  ),
                  isEn
                ),
              });
            } finally {
              setUpdating(false);
            }
          },
        });
        return;
      }

      await assignB2BRequestVehicleAndDriver(activeRequest.id, {
        driverId: resolvedDriverId,
        driverName: resolvedDriverName,
        driverPhone: resolvedDriverPhone,
        vehicleId: veh.id,
        vehiclePlate: veh.plate,
        scheduledTripId: schedId,
        tripId: activeRequest.tripId,
      });

      // Actualizar inmediatamente en estado local para reactividad instantanea
      setRawRequests((prev) =>
        prev.map((r) =>
          r.id === activeRequest.id
            ? {
                ...r,
                assignedDriverId: resolvedDriverId,
                assignedDriverName: resolvedDriverName,
                assignedDriverPhone: resolvedDriverPhone,
                assignedVehicleId: veh.id,
                assignedVehiclePlate: veh.plate,
                status: "assigned",
              }
            : r
        )
      );
      setPlatformScheduledTrips((prev) =>
        prev.map((st) =>
          st.scheduledTripId === schedId || st.scheduledTripId === activeRequest.id
            ? {
                ...st,
                status: "driver_assigned",
                acceptedVehicleId: veh.id,
                driverId: resolvedDriverId,
                driverName: resolvedDriverName,
                driverPhone: resolvedDriverPhone,
                vehiclePlate: veh.plate,
              }
            : st
        )
      );
      await fetchScheduledTrips();
      setFeedback({
        type: "success",
        message: t(
          `Unidad ${veh.plate} (${resolvedDriverName}) asignada al traslado ${activeRequest.folio}.`,
          `Vehicle ${veh.plate} (${resolvedDriverName}) assigned to trip ${activeRequest.folio}.`
        ),
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: formatFriendlyError(
          err,
          t("Error al asignar unidad.", "Error assigning vehicle."),
          isEn
        ),
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleTransitionStatus = async (nextStatus: B2BRequestStatus) => {
    if (!activeRequest) return;
    setUpdating(true);
    try {
      const targetRideId =
        activeRequest.tripId ||
        (activeRequest as any)?.scheduledTripId ||
        activeRequest.id;

      if (nextStatus === "cancelled") {
        const res = await cancelB2BCompanyReservation(
          activeRequest.id,
          targetRideId
        );

        await fetchScheduledTrips();
        setFeedback({
          type: "success",
          message: t(
            `Reserva corporativa ${activeRequest.folio} cancelada. Saldo liberado del techo: $${Number(
              res.releasedAmount || activeRequest.finalAmount || 0
            ).toFixed(2)} USD.`,
            `Corporate booking ${activeRequest.folio} cancelled. Balance released from cap: $${Number(
              res.releasedAmount || activeRequest.finalAmount || 0
            ).toFixed(2)} USD.`
          ),
        });
      } else {
        await updateB2BRequestStatus(
          targetRideId,
          nextStatus,
          undefined,
          activeRequest.assignedDriverId,
          activeRequest.assignedVehicleId
        );

        if (nextStatus === "completed" && activeRequest.assignedDriverId) {
          writeTripHistoryCallable({
            tripId: activeRequest.tripId || activeRequest.id,
            rideId: activeRequest.id,
            driverId: activeRequest.assignedDriverId,
            passengerName:
              activeRequest.passengerNames?.[0] ||
              activeRequest.travellerName ||
              t("Pasajero Corporativo", "Corporate Passenger"),
            passengerPhone: activeRequest.passengerPhone || "+503 7000-0000",
            origin: {
              address: activeRequest.origin?.address || "San Salvador",
              latitude: activeRequest.origin?.lat,
              longitude: activeRequest.origin?.lng,
            },
            destination: {
              address: activeRequest.destination?.address || "San Salvador",
              latitude: activeRequest.destination?.lat,
              longitude: activeRequest.destination?.lng,
            },
            distance: activeRequest.estimatedDistanceKm || 15,
            etaMinutes: activeRequest.estimatedDurationMinutes || 25,
            startedAt: Date.now() - 30 * 60 * 1000,
            completedAt: Date.now(),
            paymentMethod: "corporate",
          }).catch((e) =>
            console.warn("[Solicitudes] writeTripHistory error:", e)
          );
        }

        await fetchScheduledTrips();

        const statusLabel =
          nextStatus === "completed"
            ? t("Completado", "Completed")
            : nextStatus === "driverArrived"
            ? t("Conductor en Punto", "Driver Arrived")
            : nextStatus === "inService"
            ? t("En Curso (Viajando)", "In Service (En Route)")
            : nextStatus === "enRoute"
            ? t("En Camino al Origen", "En Route to Pickup")
            : nextStatus;

        setFeedback({
          type: "success",
          message: t(
            `Estado del servicio ${activeRequest.folio} actualizado a "${statusLabel}".`,
            `Service ${activeRequest.folio} status updated to "${statusLabel}".`
          ),
        });
      }
    } catch (err: any) {
      await fetchScheduledTrips().catch(() => {});
      setFeedback({
        type: "error",
        message: formatFriendlyError(
          err,
          t("Error al actualizar estado.", "Error updating status."),
          isEn
        ),
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleDriverUnavailable = async () => {
    if (!activeRequest) return;
    const isStartedOrEnRoute =
      activeRequest.status === "inService" ||
      activeRequest.status === "driverArrived" ||
      activeRequest.status === "arrived" ||
      activeRequest.status === "enRoute";

    openReasonModal({
      title: isStartedOrEnRoute
        ? t(
            "Reportar Problema en Viaje en Curso",
            "Report Problem on Active Trip"
          )
        : t("Devolver Reserva al Pool", "Return Booking to Pool"),
      description: isStartedOrEnRoute
        ? t(
            "El viaje pasará a estado 'Buscando Conductor' para permitir reasignar una nueva unidad sin cancelar la reserva corporativa (CF-87):",
            "The trip will transition to 'Finding Driver' so a new vehicle can be reassigned without cancelling the corporate booking (CF-87):"
          )
        : t(
            "La asignación actual será removida y la reserva volverá a estar disponible en el pool (CF-86):",
            "The current assignment will be removed and the booking will return to the pool (CF-86):"
          ),
      defaultReason: isStartedOrEnRoute
        ? t(
            "Avería mecánica reportada por el conductor; se solicita reasignación de unidad",
            "Mechanical breakdown reported by driver; requesting vehicle reassignment"
          )
        : t(
            "Conductor reporta incidente antes de salir; se devuelve al pool",
            "Driver reports incident before departure; returning to pool"
          ),
      confirmLabel: isStartedOrEnRoute
        ? t("Reportar y Buscar Nueva Unidad", "Report & Find New Vehicle")
        : t("Devolver al Pool", "Return to Pool"),
      confirmColor: "warning",
      onConfirm: async (reasonPrompt) => {
        setUpdating(true);
        try {
          const schedId =
            (activeRequest as any)?.scheduledTripId ||
            (!activeRequest.isImmediate ? activeRequest.tripId : undefined);
          const targetTripId =
            activeRequest.tripId || schedId || activeRequest.id;

          if (isStartedOrEnRoute) {
            // CF-87: Viaje en curso se reporta vía reportTripProblem y pasa a seeking_driver sin cancelar ni tocar techo
            await reportB2BTripProblem(
              activeRequest.id,
              targetTripId,
              reasonPrompt.trim().slice(0, 500),
              {
                latitude: driverTelemetry?.lat,
                longitude: driverTelemetry?.lng,
              },
              activeRequest.assignedDriverId
            );
          } else if (schedId) {
            await releaseB2BRequestToPool(activeRequest.id, schedId, reasonPrompt.trim());
          } else {
            await withdrawB2BDriverAvailability(
              activeRequest.id,
              targetTripId,
              activeRequest.assignedDriverId,
              reasonPrompt.trim()
            );
          }

          setRawRequests((prev) =>
            prev.map((r) =>
              r.id === activeRequest.id || r.id === targetTripId
                ? {
                    ...r,
                    status: "seeking_driver",
                    assignedDriverId: undefined,
                    assignedDriverName: undefined,
                    assignedDriverPhone: undefined,
                    assignedVehicleId: undefined,
                    assignedVehiclePlate: undefined,
                    notes: reasonPrompt.trim().slice(0, 500),
                  }
                : r
            )
          );

          listTripEventsCallable({ tripId: targetTripId, limit: 30 })
            .then((res) => setTripEvents(res.data?.events || []))
            .catch(() => {});

          setFeedback({
            type: "success",
            message: isStartedOrEnRoute
              ? t(
                  `Problema reportado (${activeRequest.folio} → seeking_driver). Puedes reasignar un nuevo conductor.`,
                  `Problem reported (${activeRequest.folio} → seeking_driver). You can reassign a new driver.`
                )
              : t(
                  `Reserva devuelta al pool de despacho exitosamente (${activeRequest.folio}).`,
                  `Booking successfully returned to dispatch pool (${activeRequest.folio}).`
                ),
          });
          await fetchScheduledTrips();
        } catch (err: any) {
          setFeedback({
            type: "error",
            message: formatFriendlyError(
              err,
              t(
                "Error al actualizar estado del viaje.",
                "Error updating trip status."
              ),
              isEn
            ),
          });
        } finally {
          setUpdating(false);
        }
      },
    });
  };

  // --- platformAdvanceTrip: avanzar viaje atascado desde consola de plataforma ---
  // CF-89: El operador SIEMPRE puede avanzar estados. Para reservas no despachadas
  // se intenta despachar primero (crea nodo RTDB), luego se avanza el estado.
  const handlePlatformAdvance = async (
    targetStatus: "accepted" | "driver_arrived" | "in_progress" | "completed"
  ) => {
    if (!activeRequest) return;

    // ¿Reserva programada aún no despachada al RTDB?
    const isScheduledNotDispatched =
      !activeRequest.isImmediate &&
      ["requested", "assigned", "driver_assigned", "available", "seeking_driver"].includes(
        activeRequest.status
      );

    const statusLabel =
      targetStatus === "completed"
        ? t("Completado", "Completed")
        : targetStatus === "in_progress"
        ? t("En Curso (Viajando)", "In Service (En Route)")
        : targetStatus === "driver_arrived"
        ? t("Conductor en Punto", "Driver Arrived")
        : t("En Camino al Origen", "En Route to Pickup");

    openReasonModal({
      title: t(
        `Adelantar Viaje a "${statusLabel}" (Soporte Operativo)`,
        `Advance Trip to "${statusLabel}" (Operations Support)`
      ),
      description: isScheduledNotDispatched
        ? t(
            `Esta reserva programada aún no fue despachada. Se despachará primero para crear el viaje en tiempo real, luego se avanzará a "${statusLabel}" (anulación operativa CF-89). Ingresa el motivo:`,
            `This scheduled booking has not been dispatched yet. It will be dispatched first to create the live trip, then advanced to "${statusLabel}" (CF-89 operational override). Enter the reason:`
          )
        : t(
            "Anulación administrativa para destrabar viajes atascados en ruta (CF-89). Ingresa el motivo de auditoría:",
            "Administrative override to unstick trips en route (CF-89). Enter the audit reason:"
          ),
      defaultReason: t(
        "Intervención de soporte: conductor reporta imposibilidad de actualizar estado en app móvil",
        "Support intervention: driver reports inability to update status in mobile app"
      ),
      confirmLabel: t(`Avanzar a ${statusLabel}`, `Advance to ${statusLabel}`),
      confirmColor: targetStatus === "completed" ? "success" : "primary",
      onConfirm: async (reason) => {
        setUpdating(true);
        try {
          const schedId =
            (activeRequest as any).scheduledTripId ||
            activeRequest.tripId ||
            activeRequest.id;
          const tripId = activeRequest.tripId || schedId;

          // CF-92: La plataforma avanza SIEMPRE vía platformAdvanceTrip (nunca callables de conductor como dispatchScheduledTrip)
          const res = await platformAdvanceTripCallable({
            tripId,
            targetStatus,
            reason: reason.trim().slice(0, 500),
          });
          toast.success(
            res.data.changed
              ? t(
                  `Viaje avanzado a "${statusLabel}" vía platformAdvanceTrip.`,
                  `Trip advanced to "${statusLabel}" via platformAdvanceTrip.`
                )
              : t(
                  `Viaje ya estaba en "${statusLabel}" (idempotente).`,
                  `Trip was already in "${statusLabel}" (idempotent).`
                )
          );

          await fetchScheduledTrips();
          listTripEventsCallable({ tripId, limit: 30 })
            .then((r) => setTripEvents(r.data?.events || []))
            .catch(() => {});
        } catch (err: any) {
          toast.error(
            formatFriendlyError(
              err,
              t(
                "No se pudo avanzar el estado del viaje.",
                "Could not advance the trip status."
              ),
              isEn
            )
          );
        } finally {
          setUpdating(false);
        }
      },
    });
  };

  // --- CF-93: platformShiftScheduledPickup (adelantar la recogida de una reserva no despachada) ---
  const handleShiftScheduledPickup = async () => {
    if (!activeRequest) return;
    const scheduledTripId =
      (activeRequest as any)?.scheduledTripId || activeRequest.id;
    openReasonModal({
      title: t(
        "Adelantar Hora de Recogida (CF-93)",
        "Shift Scheduled Pickup Time (CF-93)"
      ),
      description: t(
        "Mueve la partida de esta reserva al momento para que la ventana de despacho quede abierta sin esperar la hora programada. No toca precio, techo ni estado. Ingresa el motivo:",
        "Moves this booking's pickup to now so the dispatch window opens immediately without waiting for the scheduled time. Does not alter price, cap, or status. Enter the reason:"
      ),
      confirmLabel: t("Adelantar recogida", "Shift pickup"),
      confirmColor: "primary",
      onConfirm: async (reason) => {
        setUpdating(true);
        try {
          // `minutesFromNow` se omite a proposito: el backend usa `deadTimeMinutes` de
          // `platformConfig/operations` y la ventana de despacho queda abierta en el acto.
          const res = await platformShiftScheduledPickupCallable({
            scheduledTripId,
            reason: reason.trim().slice(0, 500),
          });
          const pickupLabel = formatPickupInstant(res.data.scheduledPickupAt, isEn);
          const windowLabel = formatPickupInstant(res.data.windowOpensAt, isEn);
          toast.success(
            res.data.changed
              ? t(
                  `Hora de recogida de ${activeRequest.folio} movida a ${pickupLabel}. La ventana de despacho abre a ${windowLabel}.`,
                  `Pickup time for ${activeRequest.folio} moved to ${pickupLabel}. Dispatch window opens at ${windowLabel}.`
                )
              : t(
                  `La hora de recogida de ${activeRequest.folio} ya era ${pickupLabel}: no se escribio nada.`,
                  `Pickup time for ${activeRequest.folio} was already ${pickupLabel}: nothing was written.`
                )
          );
          await fetchScheduledTrips();
        } catch (err: any) {
          toast.error(
            formatFriendlyError(
              err,
              t(
                "No se pudo cambiar la hora de recogida.",
                "Could not shift the pickup time."
              ),
              isEn
            )
          );
        } finally {
          setUpdating(false);
        }
      },
    });
  };

  // --- platformDispatchScheduledTrip: la plataforma despacha por el conductor asignado ---
  const handleDispatchScheduledTrip = async () => {
    if (!activeRequest) return;
    const scheduledTripId =
      (activeRequest as any)?.scheduledTripId || activeRequest.id;
    openReasonModal({
      title: t(
        "Despachar Reserva por Plataforma",
        "Dispatch Booking via Platform"
      ),
      description: t(
        "La plataforma despacha la reserva por el conductor que ya tiene asignado: crea el viaje en tiempo real y deja la reserva en el canal. La ventana de despacho se sigue exigiendo; si esta cerrada, adelanta primero la hora de recogida. Ingresa el motivo:",
        "The platform dispatches the booking on behalf of its assigned driver: creates the live trip and puts the booking on the channel. The dispatch window is still enforced; if closed, shift the pickup time first. Enter the reason:"
      ),
      confirmLabel: t("Despachar reserva", "Dispatch booking"),
      confirmColor: "primary",
      onConfirm: async (reason) => {
        setUpdating(true);
        try {
          const res = await platformDispatchScheduledTripCallable({
            scheduledTripId,
            reason: reason.trim().slice(0, 500),
          });
          toast.success(
            t(
              `Reserva ${activeRequest.folio} despachada: viaje ${res.data.tripId} creado con el conductor ${res.data.driverId}.`,
              `Booking ${activeRequest.folio} dispatched: trip ${res.data.tripId} created with driver ${res.data.driverId}.`
            )
          );
          await fetchScheduledTrips();
        } catch (err: any) {
          toast.error(
            formatFriendlyError(
              err,
              t("No se pudo despachar la reserva.", "Could not dispatch booking."),
              isEn
            )
          );
        } finally {
          setUpdating(false);
        }
      },
    });
  };

  const handleResolveIncident = async (incId: string) => {
    setResolvingIncidentId(incId);
    try {
      await resolveTripIncidentCallable({
        incidentId: incId,
        resolutionCode,
        ...(resolutionNote.trim() ? { resolutionNote: resolutionNote.trim() } : {}),
      });
      setFeedback({
        type: "success",
        message: t(
          "Incidencia resuelta en el servidor.",
          "Incident resolved on the server."
        ),
      });
      setResolutionNote("");
      const subjectId =
        activeRequest?.tripId || (activeRequest as any)?.scheduledTripId;
      if (subjectId) {
        const incRes = await listTripIncidentsCallable({
          tripId: subjectId,
          limit: 20,
        });
        setTripIncidents(incRes.data?.incidents || []);
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: formatFriendlyError(
          err,
          t(
            "No se pudo resolver la incidencia.",
            "Could not resolve the incident."
          ),
          isEn
        ),
      });
    } finally {
      setResolvingIncidentId(null);
    }
  };

  const handleSaveOperationsConfig = async () => {
    setSavingOps(true);
    try {
      await updateOperationsConfigCallable({
        deadTimeMinutes: Number(deadTimeMinutes),
        reminderLeadMinutes: Number(reminderLeadMinutes),
        assignmentWaitMinutes: Number(assignmentWaitMinutes),
        adminPortalUrl: adminPortalUrl.trim(),
        companyPortalUrl: companyPortalUrl.trim(),
        reason:
          opsReason.trim() ||
          t(
            "Actualización operativa de plataforma",
            "Platform operational update"
          ),
      });
      setFeedback({
        type: "success",
        message: t(
          "Política operativa global (platformConfig/operations) actualizada correctamente (CF-49).",
          "Global operations policy (platformConfig/operations) updated successfully (CF-49)."
        ),
      });
      setShowOpsConfig(false);
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: formatFriendlyError(
          err,
          t(
            "No se pudo actualizar platformConfig/operations.",
            "Could not update platformConfig/operations."
          ),
          isEn
        ),
      });
    } finally {
      setSavingOps(false);
    }
  };

  const getActiveStepIndex = (status: string): number => {
    return getLifecycleStepIndex(status);
  };

  return (
    <PageContainer
      title={t(
        "Solicitudes y Monitoreo B2B | Lilo El Salvador",
        "B2B Requests & Monitoring | Lilo El Salvador"
      )}
      description={t(
        "Gestión y seguimiento en tiempo real de solicitudes de traslado corporativo",
        "Real-time management and tracking of corporate trip requests"
      )}
    >
      <Box>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "flex-start", sm: "center" }}
          spacing={2}
          mb={3}
        >
          <Box>
            <Typography variant="h4" fontWeight={700}>
              {t(
                "Solicitudes y Monitoreo en Tiempo Real (H2.4 / H2.5)",
                "Requests & Real-Time Monitoring (H2.4 / H2.5)"
              )}
            </Typography>
            <Typography variant="body2" color="textSecondary">
              {t(
                "Seguimiento en vivo de estados (Solicitada → Asignada → En Camino → En Punto → En Curso → Completado)",
                "Live status tracking (Requested → Assigned → En Route → Arrived → In Service → Completed)"
              )}
            </Typography>
          </Box>

          <Stack direction="row" spacing={1.5}>
            <Button
              variant="outlined"
              color="secondary"
              onClick={() => setShowOpsConfig((v) => !v)}
            >
              {showOpsConfig
                ? t("Ocultar Política Operativa", "Hide Operations Policy")
                : t("Política Operativa (CF-49)", "Operations Policy (CF-49)")}
            </Button>
            <Button
              variant="contained"
              color="primary"
              startIcon={<IconPlus size={18} />}
              onClick={() => router.push("/Solicitudes/nueva")}
            >
              {t("Nueva Solicitud de Traslado", "New Trip Request")}
            </Button>
          </Stack>
        </Stack>

        {showOpsConfig && (
          <Card variant="outlined" sx={{ mb: 3, p: 2.5, bgcolor: "#f8fafc" }}>
            <Typography variant="subtitle1" fontWeight={700} gutterBottom>
              {t(
                "Configuración Operativa de Plataforma (`platformConfig/operations` · CF-49)",
                "Platform Operations Configuration (`platformConfig/operations` · CF-49)"
              )}
            </Typography>
            <Grid container spacing={2} alignItems="center">
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  label={t(
                    "Tiempo Muerto (deadTimeMinutes)",
                    "Dead Time (deadTimeMinutes)"
                  )}
                  value={deadTimeMinutes}
                  onChange={(e) => setDeadTimeMinutes(Number(e.target.value))}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  label={t(
                    "Anticipación Recordatorio (reminderLeadMinutes)",
                    "Reminder Lead Time (reminderLeadMinutes)"
                  )}
                  value={reminderLeadMinutes}
                  onChange={(e) =>
                    setReminderLeadMinutes(Number(e.target.value))
                  }
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  label={t(
                    "Espera Asignación (assignmentWaitMinutes)",
                    "Assignment Wait (assignmentWaitMinutes)"
                  )}
                  value={assignmentWaitMinutes}
                  onChange={(e) =>
                    setAssignmentWaitMinutes(Number(e.target.value))
                  }
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  size="small"
                  label={t(
                    "URL Portal Admin (https)",
                    "Admin Portal URL (https)"
                  )}
                  value={adminPortalUrl}
                  onChange={(e) => setAdminPortalUrl(e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  size="small"
                  label={t(
                    "URL Portal Empresas (https)",
                    "Company Portal URL (https)"
                  )}
                  value={companyPortalUrl}
                  onChange={(e) => setCompanyPortalUrl(e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <Stack direction="row" spacing={1}>
                  <TextField
                    fullWidth
                    size="small"
                    label={t("Motivo del cambio *", "Reason for change *")}
                    value={opsReason}
                    onChange={(e) => setOpsReason(e.target.value)}
                  />
                  <Button
                    variant="contained"
                    disabled={savingOps}
                    onClick={handleSaveOperationsConfig}
                  >
                    {t("Guardar", "Save")}
                  </Button>
                </Stack>
              </Grid>
            </Grid>
          </Card>
        )}

        {feedback && (
          <Alert
            severity={feedback.type}
            sx={{ mb: 3 }}
            onClose={() => setFeedback(null)}
          >
            {feedback.message}
          </Alert>
        )}

        <DashboardCard>
          <Box>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={2}
              mb={3}
              justifyContent="space-between"
            >
              <TextField
                placeholder={t(
                  "Buscar por folio, empresa, origen, destino o conductor...",
                  "Search by folio, company, origin, destination, or driver..."
                )}
                size="small"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                sx={{ minWidth: { xs: "100%", md: 360 } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <IconSearch size={18} />
                    </InputAdornment>
                  ),
                }}
              />

              <Stack direction="row" spacing={2}>
                <TextField
                  select
                  label={t("Empresa", "Company")}
                  size="small"
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  sx={{ minWidth: 200 }}
                >
                  <MenuItem value="all">
                    {t("Todas las Empresas", "All Companies")}
                  </MenuItem>
                  {companies.map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.tradeName || c.legalName}
                    </MenuItem>
                  ))}
                </TextField>

                <TextField
                  select
                  label={t("Estado", "Status")}
                  size="small"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  sx={{ minWidth: 180 }}
                >
                  <MenuItem value="all">
                    {t("Todos los estados", "All statuses")}
                  </MenuItem>
                  <MenuItem value="requested">
                    {t("Solicitada", "Requested")}
                  </MenuItem>
                  <MenuItem value="seeking_driver">
                    {t("Buscando Conductor", "Finding Driver")}
                  </MenuItem>
                  <MenuItem value="assigned">
                    {t("Conductor Asignado", "Driver Assigned")}
                  </MenuItem>
                  <MenuItem value="enRoute">
                    {t("En Camino al Origen", "En Route to Pickup")}
                  </MenuItem>
                  <MenuItem value="driverArrived">
                    {t("Conductor en Punto", "Driver Arrived")}
                  </MenuItem>
                  <MenuItem value="inService">
                    {t("En Curso", "In Service")}
                  </MenuItem>
                  <MenuItem value="completed">
                    {t("Completado", "Completed")}
                  </MenuItem>
                  <MenuItem value="cancelled">
                    {t("Cancelado", "Cancelled")}
                  </MenuItem>
                </TextField>
              </Stack>
            </Stack>

            {loading ? (
              <Box display="flex" justifyContent="center" py={6}>
                <CircularProgress />
              </Box>
            ) : filteredRequests.length === 0 ? (
              <Box textAlign="center" py={6}>
                <Typography variant="h6" color="textSecondary" gutterBottom>
                  {t(
                    "No hay solicitudes de traslado registradas",
                    "No trip requests recorded"
                  )}
                </Typography>
                <Button
                  variant="contained"
                  startIcon={<IconPlus size={18} />}
                  onClick={() => router.push("/Solicitudes/nueva")}
                  sx={{ mt: 1 }}
                >
                  {t("Crear Primera Solicitud B2B", "Create First B2B Request")}
                </Button>
              </Box>
            ) : (
              <DualScrollWrapper>
                <Table sx={{ minWidth: 920 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>
                        {t("Folio / Modalidad", "Folio / Type")}
                      </TableCell>
                      <TableCell>
                        {t("Empresa / Centro de Costo", "Company / Cost Center")}
                      </TableCell>
                      <TableCell>{t("Ruta & Paradas", "Route & Stops")}</TableCell>
                      <TableCell>
                        {t("Vehículo & Pasajeros", "Vehicle & Passengers")}
                      </TableCell>
                      <TableCell>
                        {t("Conductor Asignado", "Assigned Driver")}
                      </TableCell>
                      <TableCell align="right">{t("Tarifa USD", "Fare USD")}</TableCell>
                      <TableCell align="center">
                        {t("Estado en Vivo", "Live Status")}
                      </TableCell>
                      <TableCell align="right">
                        {t("Monitoreo", "Monitoring")}
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredRequests.map((req) => (
                      <TableRow key={req.id} hover>
                        <TableCell>
                          <Typography variant="subtitle2" fontWeight={700}>
                            {req.folio}
                          </Typography>
                          <Typography variant="caption" color="textSecondary">
                            {req.isImmediate
                              ? t("Inmediato", "Immediate")
                              : t("Programado", "Scheduled")}{" "}
                            ·{" "}
                            {req.roundTrip
                              ? t("Ida y Vuelta", "Round Trip")
                              : t("Solo Ida", "One Way")}
                          </Typography>
                        </TableCell>

                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>
                            {req.companyName}
                          </Typography>
                          <Typography variant="caption" color="textSecondary">
                            {req.costCenterName || "General"}
                          </Typography>
                        </TableCell>

                        <TableCell>
                          <Typography
                            variant="body2"
                            noWrap
                            sx={{ maxWidth: 240 }}
                          >
                            <strong>{t("Origen:", "Origin:")}</strong>{" "}
                            {req.origin?.address}
                          </Typography>
                          {req.stops && req.stops.length > 0 && (
                            <Typography
                              variant="caption"
                              color="primary.main"
                              display="block"
                            >
                              + {req.stops.length}{" "}
                              {t("parada(s) intermedia(s)", "intermediate stop(s)")}
                            </Typography>
                          )}
                          <Typography
                            variant="caption"
                            color="textSecondary"
                            noWrap
                            sx={{ maxWidth: 240, display: "block" }}
                          >
                            <strong>{t("Destino:", "Destination:")}</strong>{" "}
                            {req.destination?.address}
                          </Typography>
                        </TableCell>

                        <TableCell>
                          <Chip
                            size="small"
                            color={
                              req.vehicleCategory === "microbus"
                                ? "warning"
                                : req.vehicleCategory === "pickup"
                                ? "secondary"
                                : "primary"
                            }
                            label={`${(
                              req.vehicleCategory || t("s/d", "N/A")
                            ).toUpperCase()} · ${
                              Number.isFinite(req.passengersCount)
                                ? `${req.passengersCount} pax`
                                : t("pax s/d", "pax N/A")
                            }`}
                            sx={{ fontWeight: 600 }}
                          />
                          {req.hasCargo && (
                            <Typography
                              variant="caption"
                              color="warning.main"
                              display="block"
                              fontWeight={600}
                            >
                              {t("Con Carga / Equipaje", "With Cargo / Luggage")}
                            </Typography>
                          )}
                        </TableCell>

                        <TableCell>
                          {req.assignedDriverName ? (
                            <Box>
                              <Typography variant="body2" fontWeight={600}>
                                {req.assignedDriverName}
                              </Typography>
                              <Typography
                                variant="caption"
                                color="textSecondary"
                              >
                                {req.assignedVehiclePlate} ·{" "}
                                {req.assignedDriverPhone}
                              </Typography>
                            </Box>
                          ) : req.status === "assigned" ||
                            req.status === "enRoute" ||
                            req.status === "driverArrived" ||
                            req.status === "inService" ||
                            req.status === "completed" ||
                            Boolean(req.assignedVehicleId || req.assignedDriverId) ? (
                            <Box>
                              <Chip
                                size="small"
                                label={t("Conductor asignado", "Driver assigned")}
                                color="primary"
                                variant="outlined"
                              />
                              {req.assignedVehiclePlate && (
                                <Typography
                                  variant="caption"
                                  color="textSecondary"
                                  display="block"
                                  mt={0.5}
                                >
                                  {req.assignedVehiclePlate}
                                </Typography>
                              )}
                            </Box>
                          ) : req.status === "cancelled" ? (
                            <Typography variant="caption" color="textSecondary">
                              —
                            </Typography>
                          ) : (req as any).rawStatus === "pending_approval" ? (
                            <Chip
                              size="small"
                              label={t("Pendiente de aprobación", "Pending approval")}
                              color="warning"
                              variant="outlined"
                            />
                          ) : (
                            <Chip
                              size="small"
                              label={t("Sin asignar", "Unassigned")}
                              color="warning"
                              variant="outlined"
                            />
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
                          <Typography variant="caption" color="textSecondary">
                            {req.estimatedDistanceKm} km
                          </Typography>
                        </TableCell>

                        <TableCell align="center">
                          <StatusBadge
                            status={
                              (req as any).rawStatus === "pending_approval"
                                ? "pending_approval"
                                : req.status
                            }
                            type="request"
                          />
                        </TableCell>

                        <TableCell align="right">
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => setSelectedRequestId(req.id)}
                          >
                            {t("Monitorear", "Monitor")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </DualScrollWrapper>
            )}
          </Box>
        </DashboardCard>
      </Box>

      {/* Drawer de Monitoreo en Tiempo Real y Despacho (H2.5-FE) */}
      <Drawer
        anchor="right"
        open={Boolean(activeRequest)}
        onClose={() => setSelectedRequestId(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 520 }, p: 3 } }}
      >
        {activeRequest && (
          <Box>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              mb={2}
            >
              <Box>
                <Typography variant="h5" fontWeight={700}>
                  {activeRequest.folio}
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  {activeRequest.companyName} · CC:{" "}
                  {activeRequest.costCenterName || "General"}
                </Typography>
              </Box>
              <StatusBadge
                status={
                  (activeRequest as any).rawStatus === "pending_approval"
                    ? "pending_approval"
                    : activeRequest.status
                }
                type="request"
              />
            </Stack>

            <Divider sx={{ mb: 2.5 }} />

            {/* Mapa de Monitoreo en Vivo (Google Maps API + RTDB) */}
            <Typography variant="subtitle2" fontWeight={700} mb={1}>
              {t(
                "Monitoreo en Vivo de Ruta y Unidad (Google Maps API)",
                "Live Route & Vehicle Monitoring (Google Maps API)"
              )}
            </Typography>
            <Box mb={2.5}>
              <GoogleTripTrackingMap
                origin={activeRequest.origin}
                destination={activeRequest.destination}
                stops={activeRequest.stops}
                driverLocation={driverTelemetry}
                driverName={activeRequest.assignedDriverName}
                vehiclePlate={activeRequest.assignedVehiclePlate}
                height={220}
              />
            </Box>

            {/* Stepper de Estado en Tiempo Real */}
            <Typography variant="subtitle2" fontWeight={700} mb={1.5}>
              {t(
                "Línea de Tiempo en Vivo (Sincronizada con Realtime Database)",
                "Live Timeline (Synced with Realtime Database)"
              )}
            </Typography>
            <Card variant="outlined" sx={{ mb: 3, bgcolor: "#f8fafc" }}>
              <CardContent>
                <Stepper
                  activeStep={getActiveStepIndex(activeRequest.status)}
                  orientation="vertical"
                >
                  {LIFECYCLE_STEPS.map((step) => (
                    <Step key={step.status}>
                      <StepLabel>{isEn ? step.labelEn : step.label}</StepLabel>
                    </Step>
                  ))}
                </Stepper>
              </CardContent>
            </Card>

            {/* S6: Banner destacado si la reserva está pendiente de aprobación de cuatro ojos */}
            {(activeRequest as any).rawStatus === "pending_approval" && (
              <Alert severity="warning" sx={{ mb: 2.5 }}>
                <Typography variant="subtitle2" fontWeight={700}>
                  {t(
                    "Reserva pendiente de doble validación (S6)",
                    "Booking pending dual approval (S6)"
                  )}
                </Typography>
                <Typography variant="body2" sx={{ mb: 1.5 }}>
                  {t(
                    "Esta reserva fue creada por excepción por plataforma. Requiere aprobación de un segundo administrador antes de entrar al pool o poder asignarle conductor.",
                    "This booking was created as a platform exception. It requires approval from a second administrator before entering the pool or being assigned a driver."
                  )}
                </Typography>
                <Stack direction="row" spacing={1}>
                  <Button
                    variant="contained"
                    color="success"
                    size="small"
                    disabled={updating}
                    onClick={async () => {
                      setUpdating(true);
                      try {
                        const schedId =
                          (activeRequest as any).scheduledTripId ||
                          activeRequest.tripId ||
                          activeRequest.id;
                        await approveScheduledTripForCompanyCallable({
                          scheduledTripId: schedId,
                        });
                        toast.success(
                          t(
                            "Reserva aprobada exitosamente y enviada al pool de conductores.",
                            "Booking approved successfully and sent to the driver pool."
                          )
                        );
                        await fetchScheduledTrips();
                      } catch (err: any) {
                        toast.error(
                          formatFriendlyError(
                            err,
                            t(
                              "No se pudo aprobar la reserva.",
                              "Could not approve the booking."
                            ),
                            isEn
                          )
                        );
                      } finally {
                        setUpdating(false);
                      }
                    }}
                  >
                    {t("Aprobar Reserva (S6)", "Approve Booking (S6)")}
                  </Button>
                  <Button
                    variant="outlined"
                    color="error"
                    size="small"
                    disabled={updating}
                    onClick={() => {
                      openReasonModal({
                        title: t(
                          "Rechazar Reserva Corporativa B2B",
                          "Reject B2B Corporate Booking"
                        ),
                        description: t(
                          "Esta acción rechazará la reserva y liberará de inmediato el techo presupuestario retenido a la empresa (CF-86):",
                          "This action will reject the booking and immediately release the budget cap held for the company (CF-86):"
                        ),
                        defaultReason: t(
                          "Cancelación de reserva rechazada por motivos logísticos y operativos",
                          "Rejected booking cancelled for logistical and operational reasons"
                        ),
                        confirmLabel: t(
                          "Rechazar y Liberar Techo",
                          "Reject & Release Cap"
                        ),
                        confirmColor: "error",
                        onConfirm: async (reason) => {
                          setUpdating(true);
                          try {
                            const schedId =
                              (activeRequest as any).scheduledTripId ||
                              activeRequest.tripId ||
                              activeRequest.id;
                            await rejectScheduledTripForCompanyCallable({
                              scheduledTripId: schedId,
                              reason,
                            });
                            toast.success(
                              t(
                                "Reserva rechazada y saldo retenido liberado.",
                                "Booking rejected and held balance released."
                              )
                            );
                            await fetchScheduledTrips();
                          } catch (err: any) {
                            toast.error(
                              formatFriendlyError(
                                err,
                                t(
                                  "No se pudo rechazar la reserva.",
                                  "Could not reject the booking."
                                ),
                                isEn
                              )
                            );
                          } finally {
                            setUpdating(false);
                          }
                        },
                      });
                    }}
                  >
                    {t("Rechazar", "Reject")}
                  </Button>
                </Stack>
              </Alert>
            )}

            {/* Asignación / Reasignación de Conductor + Unidad */}
            <Typography variant="subtitle2" fontWeight={700} mb={1}>
              {activeRequest.status === "seeking_driver"
                ? t(
                    `Reasignar Conductor a Viaje Reportado (CF-87 · ${activeRequest.vehicleCategory.toUpperCase()})`,
                    `Reassign Driver to Reported Trip (CF-87 · ${activeRequest.vehicleCategory.toUpperCase()})`
                  )
                : t(
                    `Despacho: Asignar Unidad y Conductor (${activeRequest.vehicleCategory.toUpperCase()})`,
                    `Dispatch: Assign Vehicle & Driver (${activeRequest.vehicleCategory.toUpperCase()})`
                  )}
            </Typography>
            {activeRequest.status === "seeking_driver" && activeRequest.notes && (
              <Alert severity="warning" sx={{ mb: 1.5, py: 0.5 }}>
                <Typography variant="caption" fontWeight={600}>
                  {t("Motivo del reporte:", "Report reason:")} {activeRequest.notes}
                </Typography>
              </Alert>
            )}
            <Stack direction="row" spacing={1.5} mb={3}>
              <TextField
                select
                fullWidth
                size="small"
                label={t(
                  "Unidad Compatible Disponible",
                  "Available Compatible Vehicle"
                )}
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
              >
                <MenuItem value="">
                  {t("-- Seleccionar unidad --", "-- Select vehicle --")}
                </MenuItem>
                {compatibleVehicles.map((v) => {
                  const eligible = eligibleDrivers.find(
                    (e) => e.vehicleId === v.id || e.plate === v.plate
                  );
                  const driverLabel = eligible?.name
                    ? `${eligible.name} (${
                        eligible.online
                          ? t("En línea", "Online")
                          : t("Desconectado", "Offline")
                      })`
                    : v.driverName
                      ? `${v.driverName}`
                      : v.driverId === "ZFpZfYKfuSf0T0c04wqnBNknkiw2"
                        ? t("Juan Perez (Asignado)", "Juan Perez (Assigned)")
                        : v.driverId === "urvQaNuFtjTLMk5NHTgOtJ1vmVP2"
                          ? t("Conductor E2E (Asignado)", "E2E Driver (Assigned)")
                          : v.driverId
                            ? t("Conductor Asignado", "Assigned Driver")
                            : eligible?.online
                              ? t("En línea", "Online")
                              : t("Sin conductor", "No driver");
                  return (
                    <MenuItem key={v.id} value={v.id}>
                      {v.plate} · {v.brand} {v.model} ({v.category.toUpperCase()}) —{" "}
                      {driverLabel}
                    </MenuItem>
                  );
                })}
              </TextField>
              <Button
                variant="contained"
                color={activeRequest.status === "seeking_driver" ? "warning" : "primary"}
                disabled={
                  !selectedVehicleId ||
                  updating ||
                  (activeRequest as any).rawStatus === "pending_approval"
                }
                onClick={handleAssignVehicle}
              >
                {activeRequest.status === "seeking_driver"
                  ? t("Reasignar", "Reassign")
                  : t("Asignar", "Assign")}
              </Button>
            </Stack>

            {/* Controles de transición de estado */}
            {(() => {
              const hasDriver = Boolean(
                activeRequest.assignedDriverId || (activeRequest as any).driverId
              );
              return (
                <>
                  <Typography variant="subtitle2" fontWeight={700} mb={0.5}>
                    {t(
                      "Actualizar Estado Operativo en Tiempo Real (Soporte Operativo)",
                      "Update Operational Status in Real Time (Operations Support)"
                    )}
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    display="block"
                    mb={1.5}
                  >
                    {t(
                      "Transiciones por conductor (App Driver) o por plataforma (platformAdvanceTrip) para destrabar viajes atascados: asignación, incidencias y cancelación pre-despacho.",
                      "Transitions by driver (Driver App) or by platform (platformAdvanceTrip) to unstick trips: assignment, incidents, and pre-dispatch cancellation."
                    )}
                  </Typography>
                  <Grid container spacing={1} mb={3}>
                    <Grid size={{ xs: 6 }}>
                      <Button
                        fullWidth
                        size="small"
                        variant="outlined"
                        startIcon={<IconPlayerPlay size={15} />}
                        disabled={
                          updating ||
                          ![
                            "assigned",
                            "driver_assigned",
                            "enRoute",
                          ].includes(activeRequest.status)
                        }
                        onClick={() => handlePlatformAdvance("accepted")}
                      >
                        {t("En Camino Al Origen", "En Route to Pickup")}
                      </Button>
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                      <Button
                        fullWidth
                        size="small"
                        variant="outlined"
                        startIcon={<IconMapPin size={15} />}
                        disabled={
                          updating ||
                          ![
                            "assigned",
                            "driver_assigned",
                            "enRoute",
                            "driverArrived",
                          ].includes(activeRequest.status)
                        }
                        onClick={() => handlePlatformAdvance("driver_arrived")}
                      >
                        {t("Conductor En Punto", "Driver Arrived")}
                      </Button>
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                      <Button
                        fullWidth
                        size="small"
                        variant="outlined"
                        color="info"
                        startIcon={<IconCar size={15} />}
                        disabled={
                          updating ||
                          ![
                            "assigned",
                            "driver_assigned",
                            "enRoute",
                            "driverArrived",
                            "inService",
                          ].includes(activeRequest.status)
                        }
                        onClick={() => handlePlatformAdvance("in_progress")}
                      >
                        {t("Iniciar Viaje (En Curso)", "Start Trip (In Service)")}
                      </Button>
                    </Grid>
                    <Grid size={{ xs: 6 }}>
                      <Button
                        fullWidth
                        size="small"
                        variant="contained"
                        color="success"
                        startIcon={<IconCheck size={15} />}
                        disabled={
                          updating ||
                          ![
                            "assigned",
                            "driver_assigned",
                            "enRoute",
                            "driverArrived",
                            "inService",
                          ].includes(activeRequest.status)
                        }
                        onClick={() => handlePlatformAdvance("completed")}
                      >
                        {t("Marcar Completado", "Mark Completed")}
                      </Button>
                    </Grid>
              <Grid
                size={{
                  xs:
                    activeRequest.status === "inService" ||
                    activeRequest.status === "arrived" ||
                    activeRequest.status === "driverArrived" ||
                    activeRequest.status === "completed" ||
                    activeRequest.status === "cancelled"
                      ? 12
                      : 6,
                }}
              >
                <Button
                  fullWidth
                  size="small"
                  variant="outlined"
                  color="warning"
                  disabled={
                    updating ||
                    activeRequest.status === "completed" ||
                    activeRequest.status === "cancelled" ||
                    activeRequest.status === "seeking_driver"
                  }
                  onClick={handleDriverUnavailable}
                >
                  {activeRequest.status === "inService" ||
                  activeRequest.status === "driverArrived" ||
                  activeRequest.status === "arrived"
                    ? t(
                        "Reportar Problema en Ruta (reportTripProblem)",
                        "Report Problem En Route (reportTripProblem)"
                      )
                    : t(
                        "Baja Conductor (`seeking_driver`)",
                        "Driver Drop-off (`seeking_driver`)"
                      )}
                </Button>
              </Grid>
              {/* CF-87 Corrección 13: Quitar cualquier botón que cancele un viaje in_progress o arrived */}
              {activeRequest.status !== "inService" &&
                activeRequest.status !== "arrived" &&
                activeRequest.status !== "driverArrived" &&
                activeRequest.status !== "completed" &&
                activeRequest.status !== "cancelled" && (
                  <Grid size={{ xs: 6 }}>
                    <Button
                      fullWidth
                      size="small"
                      variant="outlined"
                      color="error"
                      startIcon={<IconX size={15} />}
                      disabled={updating}
                      onClick={() => handleTransitionStatus("cancelled")}
                    >
                      {t(
                        "Cancelar Reserva (Liberar Techo)",
                        "Cancel Booking (Release Cap)"
                      )}
                    </Button>
                  </Grid>
                )}

              {/* CF-93 — La plataforma mueve la recogida al momento para que la ventana de
                  despacho quede abierta sin esperar la hora programada. Solo aparece en una
                  reserva PRE-despacho (`activeIsPreDispatch`) y sin `trips/{scheduledTripId}`:
                  el backend rechaza el resto con `failed-precondition`. */}
              {activeIsPreDispatch && (
                <Grid size={{ xs: 12 }}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    display="block"
                    mb={1}
                  >
                    {isEn ? (
                      <>
                        Shifting the pickup time moves <code>scheduledPickupAt</code> to now via{" "}
                        <code>platformShiftScheduledPickup</code> (CF-93); it does not alter price,
                        cap, or status. The booking records who, when, and why.
                      </>
                    ) : (
                      <>
                        Adelantar la hora mueve <code>scheduledPickupAt</code> al momento vía{" "}
                        <code>platformShiftScheduledPickup</code> (CF-93); no toca precio, techo ni
                        estado. La reserva queda con quién, cuándo y por qué.
                      </>
                    )}
                  </Typography>
                  <Button
                    fullWidth
                    size="small"
                    variant="outlined"
                    color="secondary"
                    startIcon={<IconClock size={15} />}
                    disabled={updating}
                    onClick={handleShiftScheduledPickup}
                  >
                    {t("Adelantar hora", "Shift pickup time")}
                  </Button>
                </Grid>
              )}

              {/* platformDispatchScheduledTrip — La plataforma despacha por el conductor
                  cuando el conductor asignado no puede hacerlo él mismo. Solo sobre una
                  reserva `driver_assigned` (estado crudo) sin `trips/{scheduledTripId}`. */}
              {activeCanDispatch && (
                <Grid size={{ xs: 12 }}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    display="block"
                    mb={1}
                  >
                    {isEn ? (
                      <>
                        Dispatching the booking creates <code>trips/&#123;scheduledTripId&#125;</code> and puts it
                        on the channel via <code>platformDispatchScheduledTrip</code>; it does not change driver
                        or vehicle. The reason is stored in the dispatch audit log.
                      </>
                    ) : (
                      <>
                        Despachar la reserva crea <code>trips/&#123;scheduledTripId&#125;</code> y la deja en el
                        canal vía <code>platformDispatchScheduledTrip</code>; no cambia de conductor ni
                        de vehículo. El motivo queda en la auditoría del despacho.
                      </>
                    )}
                  </Typography>
                  <Button
                    fullWidth
                    size="small"
                    variant="contained"
                    color="primary"
                    startIcon={<IconSend size={15} />}
                    disabled={updating}
                    onClick={handleDispatchScheduledTrip}
                  >
                    {t("Despachar reserva", "Dispatch booking")}
                  </Button>
                </Grid>
              )}

              {/* S6: Aprobar/Rechazar reservas pending_approval */}
              {((activeRequest as any).rawStatus === "pending_approval" ||
                (activeRequest as any).status === "pending_approval") && (
                <Grid size={{ xs: 12 }}>
                  <Alert severity="info" sx={{ mb: 1 }}>
                    {t(
                      "Esta reserva fue creada por vía de excepción (S6) y requiere aprobación de un administrador diferente al creador (cuatro ojos).",
                      "This booking was created via exception (S6) and requires approval from an administrator other than the creator (four-eyes)."
                    )}
                  </Alert>
                  <Stack direction="row" spacing={1}>
                    <Button
                      variant="contained"
                      color="success"
                      size="small"
                      disabled={updating}
                      onClick={async () => {
                        setUpdating(true);
                        try {
                          const schedId =
                            (activeRequest as any).scheduledTripId ||
                            activeRequest.tripId ||
                            activeRequest.id;
                          await approveScheduledTripForCompanyCallable({
                            scheduledTripId: schedId,
                          });
                          toast.success(
                            t(
                              "Reserva aprobada y enviada al pool de conductores.",
                              "Booking approved and sent to the driver pool."
                            )
                          );
                          await fetchScheduledTrips();
                        } catch (err: any) {
                          toast.error(
                            formatFriendlyError(
                              err,
                              t(
                                "No se pudo aprobar la reserva.",
                                "Could not approve the booking."
                              ),
                              isEn
                            )
                          );
                        } finally {
                          setUpdating(false);
                        }
                      }}
                    >
                      {t("Aprobar Reserva (S6)", "Approve Booking (S6)")}
                    </Button>
                    <Button
                      variant="outlined"
                      color="error"
                      size="small"
                      disabled={updating}
                      onClick={() => {
                        openReasonModal({
                          title: t(
                            "Rechazar Reserva Corporativa B2B",
                            "Reject B2B Corporate Booking"
                          ),
                          description: t(
                            "Esta acción rechazará la reserva y liberará de inmediato el techo presupuestario retenido a la empresa (CF-86):",
                            "This action will reject the booking and immediately release the budget cap held for the company (CF-86):"
                          ),
                          defaultReason: t(
                            "Cancelación de reserva rechazada por motivos logísticos y operativos",
                            "Rejected booking cancelled for logistical and operational reasons"
                          ),
                          confirmLabel: t(
                            "Rechazar y Liberar Techo",
                            "Reject & Release Cap"
                          ),
                          confirmColor: "error",
                          onConfirm: async (reason) => {
                            setUpdating(true);
                            try {
                              const schedId =
                                (activeRequest as any).scheduledTripId ||
                                activeRequest.tripId ||
                                activeRequest.id;
                              await rejectScheduledTripForCompanyCallable({
                                scheduledTripId: schedId,
                                reason: reason.trim().slice(0, 500),
                              });
                              toast.success(
                                t(
                                  "Reserva rechazada. El techo presupuestario ha sido liberado.",
                                  "Booking rejected. The budget cap has been released."
                                )
                              );
                              await fetchScheduledTrips();
                            } catch (err: any) {
                              toast.error(
                                formatFriendlyError(
                                  err,
                                  t(
                                    "No se pudo rechazar la reserva.",
                                    "Could not reject the booking."
                                  ),
                                  isEn
                                )
                              );
                            } finally {
                              setUpdating(false);
                            }
                          },
                        });
                      }}
                    >
                      {t("Rechazar Reserva (S6)", "Reject Booking (S6)")}
                    </Button>
                  </Stack>
                </Grid>
              )}
            </Grid>
          </>
        );
      })()}

      <Divider sx={{ mb: 2 }} />

            {/* Detalles de Ruta, Paradas, Pasajeros y Tarifa */}
            <Stack spacing={1.5}>
              <Box>
                <Typography variant="caption" color="textSecondary">
                  {t("ORIGEN", "ORIGIN")}
                </Typography>
                <Typography variant="body2" fontWeight={600}>
                  {activeRequest.origin?.address}
                </Typography>
              </Box>

              {activeRequest.stops && activeRequest.stops.length > 0 && (
                <Box>
                  <Typography variant="caption" color="primary.main" fontWeight={700}>
                    {t("PARADAS INTERMEDIAS", "INTERMEDIATE STOPS")} ({activeRequest.stops.length})
                  </Typography>
                  {activeRequest.stops.map((st, idx) => (
                    <Typography key={idx} variant="body2">
                      {idx + 1}. {st.address}
                    </Typography>
                  ))}
                </Box>
              )}

              <Box>
                <Typography variant="caption" color="textSecondary">
                  {t("DESTINO", "DESTINATION")} (
                  {activeRequest.roundTrip
                    ? t("IDA Y VUELTA", "ROUND TRIP")
                    : t("SOLO IDA", "ONE WAY")}
                  )
                </Typography>
                <Typography variant="body2" fontWeight={600}>
                  {activeRequest.destination?.address}
                </Typography>
              </Box>

              <Stack direction="row" spacing={2}>
                <Box flex={1}>
                  <Typography variant="caption" color="textSecondary">
                    {t("PASAJEROS", "PASSENGERS")} ({isEn
                      ? Number.isFinite(activeRequest.passengersCount)
                        ? activeRequest.passengersCount
                        : "N/A"
                      : Number.isFinite(activeRequest.passengersCount)
                        ? activeRequest.passengersCount
                        : "s/d"})
                  </Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {(activeRequest.passengerNames || []).join(", ") ||
                      activeRequest.requestedByName}
                  </Typography>
                </Box>
                <Box flex={1}>
                  <Typography variant="caption" color="textSecondary">
                    {t("CARGA / EQUIPAJE", "CARGO / LUGGAGE")}
                  </Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {activeRequest.hasCargo
                      ? activeRequest.cargoDescription ||
                        t("Sí incluye carga", "Includes cargo")
                      : t("Sin carga especial", "No special cargo")}
                  </Typography>
                </Box>
              </Stack>

              <Alert severity="success" sx={{ mt: 1 }}>
                <Typography variant="subtitle2" fontWeight={700}>
                  {t("Tarifa Oficial Aplicada:", "Official Applied Fare:")} $
                  {Number(
                    activeRequest.finalAmount ??
                      activeRequest.tariffApplied?.calculatedAmount ??
                      0
                  ).toFixed(2)}{" "}
                  USD
                </Typography>
                {/* S4 / CF-99: la tarifa que se imprime es la que la reserva guarda.
                    Cuando no la trae no se rellena con la de la tabla: se dice que
                    falta. El «mínimo» del país es un piso de DISTANCIA. */}
                <Typography variant="caption">
                  {t("Distancia facturable:", "Billable distance:")}{" "}
                  {typeof activeRequest.estimatedDistanceKm === "number"
                    ? `${activeRequest.estimatedDistanceKm} ${
                        activeRequest.tariffApplied?.distanceUnit ?? "km"
                      }`
                    : t("sin dato", "no data")}{" "}
                  · {t("Tarifa/km:", "Rate/km:")}{" "}
                  {typeof activeRequest.tariffApplied?.ratePerKm === "number"
                    ? `$${activeRequest.tariffApplied.ratePerKm.toFixed(2)}`
                    : isEn
                    ? "pending quote"
                    : "pendiente de cotización"}{" "}
                  · {t("Piso de distancia", "Distance floor")}:{" "}
                  {typeof activeRequest.tariffApplied?.minimumDistanceKm ===
                  "number"
                    ? `${activeRequest.tariffApplied.minimumDistanceKm} ${
                        activeRequest.tariffApplied?.distanceUnit ?? "km"
                      }`
                    : t("piso sin dato", "no floor data")}
                </Typography>
              </Alert>

              {eligibleDrivers.length > 0 && (
                <Card variant="outlined" sx={{ p: 1.5, bgcolor: "#f8fafc" }}>
                  <Typography variant="caption" fontWeight={700} color="primary">
                    {t(
                      `CANDIDATOS ELEGIBLES VALIDADOS POR BACKEND (CF-57 · ${eligibleDrivers.length})`,
                      `BACKEND-VALIDATED ELIGIBLE CANDIDATES (CF-57 · ${eligibleDrivers.length})`
                    )}
                  </Typography>
                  <Stack spacing={0.5} mt={0.5}>
                    {eligibleDrivers.map((ed) => (
                      <Typography key={ed.vehicleId} variant="caption">
                        • <strong>{ed.name}</strong> ({ed.plate} · {ed.brand}{" "}
                        {ed.model}) —{" "}
                        {ed.online
                          ? t("En línea", "Online")
                          : t("Desconectado", "Offline")}
                      </Typography>
                    ))}
                  </Stack>
                </Card>
              )}

              {/* Incidencias (CF-63 / CF-64) y Bitácora de Eventos (CF-61) */}
              <Divider sx={{ my: 1 }} />
              <Typography variant="subtitle2" fontWeight={700}>
                {t(
                  `Incidencias del Traslado (${tripIncidents.length}) y Bitácora (CF-61 / CF-64)`,
                  `Trip Incidents (${tripIncidents.length}) & Audit Log (CF-61 / CF-64)`
                )}
              </Typography>

              {tripIncidents.length > 0 && (
                <Stack spacing={1}>
                  {tripIncidents.map((inc) => (
                    <Card
                      key={inc.incidentId}
                      variant="outlined"
                      sx={{ p: 1.5, bgcolor: "#fff8f6" }}
                    >
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                      >
                        <Typography variant="caption" fontWeight={700}>
                          {inc.type.toUpperCase()} · {t("Severidad:", "Severity:")}{" "}
                          {inc.severity}
                        </Typography>
                        <Chip size="small" label={inc.status} color="warning" />
                      </Stack>
                      <Typography variant="body2" sx={{ my: 0.5 }}>
                        {inc.description}
                      </Typography>
                      {inc.status === "open" || inc.status === "under_review" ? (
                        <Stack spacing={1} mt={1}>
                          <Stack direction="row" spacing={1}>
                            <TextField
                              select
                              size="small"
                              label={t("Resolución (CF-64)", "Resolution (CF-64)")}
                              value={resolutionCode}
                              onChange={(e) =>
                                setResolutionCode(e.target.value as any)
                              }
                              sx={{ minWidth: 160 }}
                            >
                              <MenuItem value="no_action">
                                {t("Sin acción (Descartar)", "No action (Dismiss)")}
                              </MenuItem>
                              <MenuItem value="driver_warning">
                                {t("Advertencia conductor", "Driver warning")}
                              </MenuItem>
                              <MenuItem value="company_credit">
                                {t("Crédito empresa", "Company credit")}
                              </MenuItem>
                              <MenuItem value="trip_cancelled">
                                {t("Viaje cancelado", "Trip cancelled")}
                              </MenuItem>
                              <MenuItem value="trip_refunded">
                                {t("Viaje reembolsado", "Trip refunded")}
                              </MenuItem>
                              <MenuItem value="other">{t("Otro", "Other")}</MenuItem>
                            </TextField>
                            <TextField
                              size="small"
                              fullWidth
                              label={t("Nota de resolución", "Resolution note")}
                              value={resolutionNote}
                              onChange={(e) => setResolutionNote(e.target.value)}
                            />
                            <Button
                              size="small"
                              variant="contained"
                              disabled={resolvingIncidentId === inc.incidentId}
                              onClick={() =>
                                handleResolveIncident(inc.incidentId)
                              }
                            >
                              {t("Resolver", "Resolve")}
                            </Button>
                          </Stack>
                        </Stack>
                      ) : (
                        <Typography variant="caption" color="success.main">
                          {t("Resuelta", "Resolved")} ({inc.resolutionCode}):{" "}
                          {inc.resolutionNote}
                        </Typography>
                      )}
                    </Card>
                  ))}
                </Stack>
              )}

              {tripEvents.length > 0 && (
                <Card variant="outlined" sx={{ p: 1.5, bgcolor: "#f8fafc" }}>
                  <Typography variant="caption" fontWeight={700} color="textSecondary">
                    {t(
                      `BITÁCORA DE AUDITORÍA DEL SERVIDOR (CF-61 · ${tripEvents.length})`,
                      `SERVER AUDIT LOG (CF-61 · ${tripEvents.length})`
                    )}
                  </Typography>
                  <Stack spacing={0.5} mt={0.5}>
                    {tripEvents.map((ev) => (
                      <Typography key={ev.eventId} variant="caption">
                        • <strong>{ev.eventType}</strong>:{" "}
                        {ev.fromStatus ? `${ev.fromStatus} → ` : ""}
                        {ev.toStatus || ""} ({ev.actorType || "system"})
                      </Typography>
                    ))}
                  </Stack>
                </Card>
              )}
            </Stack>
          </Box>
        )}
      </Drawer>

      {/* Dialogo modal moderno para motivos de auditoría (reemplaza window.prompt) */}
      <Dialog
        open={reasonDialog.open}
        onClose={() => setReasonDialog((prev) => ({ ...prev, open: false }))}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle fontWeight={700}>{reasonDialog.title}</DialogTitle>
        <DialogContent>
          {reasonDialog.description && (
            <DialogContentText sx={{ mb: 2 }}>{reasonDialog.description}</DialogContentText>
          )}
          <TextField
            autoFocus
            margin="dense"
            label={t(
              "Motivo obligatorio (máx 500 caracteres)",
              "Required reason (max 500 characters)"
            )}
            fullWidth
            multiline
            rows={3}
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value.slice(0, 500))}
            helperText={`${reasonInput.length}/500 ${t("caracteres", "characters")}`}
            error={reasonInput.trim().length === 0}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setReasonDialog((prev) => ({ ...prev, open: false }))}
            disabled={updating}
          >
            {t("Cancelar", "Cancel")}
          </Button>
          <Button
            variant="contained"
            color={reasonDialog.confirmColor}
            disabled={!reasonInput.trim() || updating}
            onClick={async () => {
              const text = reasonInput.trim();
              if (!text) return;
              setReasonDialog((prev) => ({ ...prev, open: false }));
              await reasonDialog.onConfirm(text);
            }}
          >
            {updating ? (
              <CircularProgress size={20} />
            ) : (
              reasonDialog.confirmLabel || t("Confirmar", "Confirm")
            )}
          </Button>
        </DialogActions>
      </Dialog>
    </PageContainer>
  );
};

export default B2BSolicitudesPage;
