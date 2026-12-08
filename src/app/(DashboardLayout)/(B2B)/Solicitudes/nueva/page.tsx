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
  Menu,
  ListItemIcon,
  ListItemText,
  Switch,
  FormControlLabel,
  IconButton,
  Alert,
  Divider,
  Chip,
} from "@mui/material";
import {
  IconArrowLeft,
  IconPlus,
  IconTrash,
  IconMapPin,
  IconCar,
  IconUsers,
  IconPackage,
  IconCalculator,
  IconCheck,
  IconBuildingSkyscraper,
  IconChevronDown,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import DashboardCard from "@/app/(DashboardLayout)/components/shared/DashboardCard";
import {
  B2BCompany,
  B2BTraveller,
  CostCenter,
  RoutePoint,
  VehicleCategory,
} from "@/types/b2b";
import {
  subscribeToB2BCompanies,
  getCostCenters,
  getCompanyTravellers,
  createB2BServiceRequest,
} from "@/services/b2b";
import {
  EL_SALVADOR_LOCATIONS,
  EL_SALVADOR_B2B_TARIFFS,
  MAX_VEHICLE_PASSENGER_CAPACITY,
  LILO_DIRECT_CONTACT,
  B2B_RESERVATION_CONFIG,
  CAPACITY_EXCEEDED_MESSAGE_ES,
  calculateMultiStopRouteDistanceKm,
  calculateB2BTariff,
} from "@/utils/b2bPricing";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  getFareQuoteCallable,
  listScheduledTripCategoriesCallable,
  AssignableCategoryRow,
  FareQuote,
} from "@/utils/functions";
import GoogleAddressAutocomplete from "../../_components/GoogleAddressAutocomplete";
import GoogleRouteMap from "../../_components/GoogleRouteMap";
import toast from "react-hot-toast";
import { formatFriendlyError } from "@/utils/friendlyError";

const NuevaSolicitudB2BPage = () => {
  const router = useRouter();
  const { isEn, t } = useLanguage();
  const [companies, setCompanies] = useState<B2BCompany[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenter[]>([]);
  const [travellers, setTravellers] = useState<B2BTraveller[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setErrorState] = useState<string | null>(null);

  const setError = (msg: string | null) => {
    if (!msg) {
      setErrorState(null);
      return;
    }
    setErrorState(msg);
    toast.error(msg);
  };

  // Backend quote state (getFareQuote callable)
  const [backendQuote, setBackendQuote] = useState<FareQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  const [companyId, setCompanyId] = useState("");
  const [costCenterId, setCostCenterId] = useState("");

  /**
   * El resumen del saldo del centro elegido, para quien crea la solicitud.
   * Con más de un centro de costo la elección es suya, y para elegir con criterio
   * necesita ver lo que le queda: `budgetLimit` ausente es «sin techo», no `0`.
   */
  const describeCostCentreBalance = (cc: CostCenter): string => {
    const used = Number(cc.spent ?? 0) + Number(cc.reserved ?? 0);
    const limit = typeof cc.budgetLimit === "number" ? cc.budgetLimit : null;
    const money = (value: number): string =>
      `${value < 0 ? "-" : ""}$${Math.abs(value).toFixed(2)}`;
    const usedText = t(
      `Consumido + reservado ${money(used)}`,
      `Spent + reserved ${money(used)}`
    );
    return limit === null
      ? t(`Sin techo definido · ${usedText}`, `No cap set · ${usedText}`)
      : t(
          `Techo ${money(limit)} · ${usedText} · Disponible ${money(limit - used)}`,
          `Cap ${money(limit)} · ${usedText} · Available ${money(limit - used)}`
        );
  };
  const [travellerId, setTravellerId] = useState("");
  const [requestedByName, setRequestedByName] = useState("Coordinador Logístico SV");
  const [passengerPhone, setPassengerPhone] = useState("+503 7890-1234");
  const [passengersCount, setPassengersCount] = useState<number>(2);
  const [passengerNamesInput, setPassengerNamesInput] = useState(
    "Ing. Carlos Rivas, Lic. Sofía Méndez"
  );
  const [vehicleCategory, setVehicleCategory] = useState<string>("");

  // S4: las categorías asignables las decide el backend para esta cantidad exacta
  // (capacidad, tarifa del país y parque activo). El rebote evita una llamada por
  // tecla; el error no se traga, porque una lista vacía dejaría al operador
  // adivinando por qué no puede reservar.
  const [assignableCategories, setAssignableCategories] = useState<
    AssignableCategoryRow[]
  >([]);
  const [assignedCategoryId, setAssignedCategoryId] = useState("");
  const [categoriesLoadedForCount, setCategoriesLoadedForCount] = useState<
    number | null
  >(null);
  const [categoriesError, setCategoriesError] = useState<{
    passengerCount: number;
    message: string;
  } | null>(null);

  const [hasCargo, setHasCargo] = useState(false);
  const [cargoDescription, setCargoDescription] = useState("");

  const [roundTrip, setRoundTrip] = useState(false);
  const [minAdvanceHours, setMinAdvanceHours] = useState<number>(3);
  const [isImmediate, setIsImmediate] = useState(false); // Inmediatos inhabilitados por política comercial El Salvador
  const [scheduledDateTime, setScheduledDateTime] = useState(() => {
    const d = new Date(Date.now() + 3 * 60 * 60 * 1000 + 15 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });

  // Origen, Paradas Intermedias y Destino
  const [originIndex, setOriginIndex] = useState<number>(0);
  const [originCoord, setOriginCoord] = useState<{
    lat: number;
    lng: number;
    address: string;
    isVerified?: boolean;
  }>({
    lat: EL_SALVADOR_LOCATIONS[0].lat,
    lng: EL_SALVADOR_LOCATIONS[0].lng,
    address: EL_SALVADOR_LOCATIONS[0].address,
    isVerified: true,
  });

  const [destinationIndex, setDestinationIndex] = useState<number>(7);
  const [destinationCoord, setDestinationCoord] = useState<{
    lat: number;
    lng: number;
    address: string;
    isVerified?: boolean;
  }>({
    lat: EL_SALVADOR_LOCATIONS[7].lat,
    lng: EL_SALVADOR_LOCATIONS[7].lng,
    address: EL_SALVADOR_LOCATIONS[7].address,
    isVerified: true,
  });

  const [stops, setStops] = useState<
    Array<{
      presetIndex: number;
      address: string;
      lat: number;
      lng: number;
      isVerified?: boolean;
    }>
  >([]);

  const [googleDistanceKm, setGoogleDistanceKm] = useState<number | null>(null);
  const [googleDurationMinutes, setGoogleDurationMinutes] = useState<number | null>(null);

  const [originMenuAnchor, setOriginMenuAnchor] = useState<null | HTMLElement>(null);
  const [destMenuAnchor, setDestMenuAnchor] = useState<null | HTMLElement>(null);
  const [stopMenuAnchor, setStopMenuAnchor] = useState<{ index: number; el: HTMLElement } | null>(null);

  const [manualDistanceOverrideKm, setManualDistanceOverrideKm] = useState<
    number | ""
  >("");
  const [notes, setNotes] = useState("");
  const [platformReason, setPlatformReason] = useState("");

  useEffect(() => {
    const unsub = subscribeToB2BCompanies((list) => {
      setCompanies(list);
      if (list.length > 0 && !companyId) {
        setCompanyId(list[0].id);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!companyId) {
      setCostCenters([]);
      setTravellers([]);
      return;
    }
    getCostCenters(companyId).then((ccs) => {
      setCostCenters(ccs);
      if (ccs.length > 0) {
        setCostCenterId(ccs[0].id);
      } else {
        setCostCenterId("");
      }
    });
    getCompanyTravellers(companyId).then((travs) => {
      setTravellers(travs);
      if (travs.length > 0) {
        setTravellerId(travs[0].id);
        setPassengerPhone(travs[0].phone || "+503 7890-1122");
      } else {
        setTravellerId("");
      }
    });
  }, [companyId]);

  useEffect(() => {
    let active = true;
    // La lista anterior no describe esta reserva: mientras llega la de esta
    // cantidad no hay elección válida.
    setAssignableCategories([]);
    setAssignedCategoryId("");
    setCategoriesLoadedForCount(null);
    const timer = setTimeout(() => {
      listScheduledTripCategoriesCallable({ passengerCount: passengersCount })
        .then((res) => {
          if (!active) return;
          setAssignableCategories(res.data?.categories ?? []);
          setAssignedCategoryId(res.data?.assignedCategoryId || "");
          setCategoriesLoadedForCount(passengersCount);
        })
        .catch((err) => {
          if (!active) return;
          setCategoriesError({
            passengerCount: passengersCount,
            message: formatFriendlyError(
              err,
              t(
                "No pudimos cargar las categorías disponibles para esta cantidad de pasajeros. Por favor intenta nuevamente o contáctanos por WhatsApp o teléfono.",
                "Could not load available categories for this passenger count. Please try again or contact us via WhatsApp or phone."
              ),
              isEn
            ),
          });
        });
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [passengersCount]);

  // La lista solo vale para la cantidad con la que se cargó: mientras la pedida y
  // la cargada difieran (rebote en curso o carga fallida), la elección de la lista
  // anterior no se puede mandar.
  const categoriesReadyForCurrentCount =
    categoriesLoadedForCount === passengersCount;

  // El error también es de una cantidad concreta: al cambiarla queda viejo.
  const categoriesErrorMessage =
    categoriesError !== null && categoriesError.passengerCount === passengersCount
      ? categoriesError.message
      : null;

  // La elección efectiva: la del operador mientras siga siendo asignable. Si el
  // backend ya no la ofrece para esta cantidad —o es la primera carga— se
  // preselecciona la que el alta elegiría hoy (`assignedCategoryId`), que es la más
  // ajustada del conjunto. Sin lista válida para esta cantidad no hay elección.
  const effectiveCategoryId = useMemo(() => {
    if (!categoriesReadyForCurrentCount) return "";
    const keepsChoice = assignableCategories.some(
      (row) => row.categoryId === vehicleCategory
    );
    if (keepsChoice) return vehicleCategory;
    return assignedCategoryId || assignableCategories[0]?.categoryId || "";
  }, [
    categoriesReadyForCurrentCount,
    assignableCategories,
    vehicleCategory,
    assignedCategoryId,
  ]);

  // La categoría del resumen es la elegida, con el nombre que publica el callable.
  // `calculateB2BTariff` sólo conoce tres ids y devuelve la fila del SUV para
  // cualquier otra, así que su rótulo no puede describir esta reserva (S4).
  const selectedCategoryLabel =
    assignableCategories.find((row) => row.categoryId === effectiveCategoryId)
      ?.name ||
    effectiveCategoryId ||
    (isEn ? "not selected" : "sin seleccionar");

  // Calcular distancia automática entre Origen -> Paradas -> Destino
  const autoOneWayDistanceKm = useMemo(() => {
    if (!originCoord.lat || !destinationCoord.lat) return 0;
    if (googleDistanceKm && googleDistanceKm > 0) {
      return roundTrip ? Number((googleDistanceKm / 2).toFixed(1)) : googleDistanceKm;
    }
    const points = [
      { lat: originCoord.lat, lng: originCoord.lng },
      ...stops.filter((st) => st.lat && st.lng).map((st) => ({ lat: st.lat, lng: st.lng })),
      { lat: destinationCoord.lat, lng: destinationCoord.lng },
    ];

    return calculateMultiStopRouteDistanceKm(points);
  }, [googleDistanceKm, roundTrip, originCoord, destinationCoord, stops]);

  const effectiveOneWayKm =
    manualDistanceOverrideKm !== "" && Number(manualDistanceOverrideKm) > 0
      ? Number(manualDistanceOverrideKm)
      : autoOneWayDistanceKm;

  const tariffBreakdown = useMemo(
    () =>
      calculateB2BTariff(
        effectiveCategoryId as VehicleCategory,
        effectiveOneWayKm,
        roundTrip
      ),
    [effectiveCategoryId, effectiveOneWayKm, roundTrip]
  );

  // CF-38: Fetch official backend quote whenever legs or category change
  useEffect(() => {
    if (effectiveOneWayKm <= 0) return;
    if (!effectiveCategoryId) return;
    const oneWayDuration = Math.max(5, Math.round(tariffBreakdown.estimatedDurationMinutes / (roundTrip ? 2 : 1)));
    const legs = roundTrip
      ? [
          { distance: effectiveOneWayKm, durationMinutes: oneWayDuration },
          { distance: effectiveOneWayKm, durationMinutes: oneWayDuration },
        ]
      : [{ distance: effectiveOneWayKm, durationMinutes: oneWayDuration }];

    const categoryId = effectiveCategoryId;

    let cancelled = false;
    setQuoteLoading(true);
    // La empresa va en el payload: la cotización oficial tiene que ser la de ESTA
    // empresa. Sin ella, la plataforma cotiza como directa y toma la tarifa del país.
    getFareQuoteCallable(
      companyId ? { legs, categoryId, companyId } : { legs, categoryId }
    )
      .then((res) => {
        if (!cancelled) {
          setBackendQuote(res.data.quote as any);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn("[NuevaSolicitud] getFareQuote fallback:", err?.message);
          setBackendQuote(null);
        }
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => { cancelled = true; };
  }, [effectiveOneWayKm, effectiveCategoryId, roundTrip, tariffBreakdown.estimatedDurationMinutes, companyId]);

  const selectedCompany = companies.find((c) => c.id === companyId);
  const selectedCostCenter = costCenters.find(
    (c) => c.id === costCenterId || (c as any).costCentreId === costCenterId
  );

  // EL AVISO SE ADELANTA AL RECHAZO. El backend reserva contra el techo por
  // `quote.totalAmount` (`createScheduledTrip.ts`, §5.13.5-ter), así que se compara ese
  // número y no la tarifa base: si la reserva supera lo disponible, se ve antes de enviar.
  const reservationAmount =
    backendQuote?.totalAmount ?? backendQuote?.farePrice ?? 0;
  const selectedAvailable =
    selectedCostCenter && typeof selectedCostCenter.budgetLimit === "number"
      ? selectedCostCenter.budgetLimit -
        (Number(selectedCostCenter.spent ?? 0) +
          Number(selectedCostCenter.reserved ?? 0))
      : null;
  const exceedsAvailable =
    selectedAvailable !== null && reservationAmount > selectedAvailable;
  const selectedTraveller = travellers.find((t) => t.id === travellerId);

  const handleAddStop = () => {
    const defaultStopIdx = 2;
    setStops((prev) => [
      ...prev,
      {
        presetIndex: defaultStopIdx,
        address: EL_SALVADOR_LOCATIONS[defaultStopIdx].address,
        lat: EL_SALVADOR_LOCATIONS[defaultStopIdx].lat,
        lng: EL_SALVADOR_LOCATIONS[defaultStopIdx].lng,
        isVerified: true,
      },
    ]);
  };

  const handleRemoveStop = (idx: number) => {
    setStops((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    // El precio es autoridad del backend: sin `getFareQuote` no hay importe que
    // mostrar ni que mandar. Antes se caia a `tariffBreakdown.finalFare`, una
    // segunda implementacion de la formula que podia cobrar distinto de lo que el
    // panel mostraba.
    if (!backendQuote) {
      setError(
        isEn
          ? "There is no official quote for this trip yet. Wait for it, or check the distance and the vehicle category: the request cannot be registered with a price the platform did not compute."
          : "Todavia no hay cotizacion oficial para este viaje. Esperala, o revisa la distancia y la categoria del vehiculo: la solicitud no se puede registrar con un precio que la plataforma no calculo."
      );
      return;
    }

    e.preventDefault();
    // La categoría solo vale para la cantidad con la que se cargó: si la lista
    // todavía no corresponde a esta cantidad, la solicitud no puede llevarse la
    // elección de otra (S4).
    if (!categoriesReadyForCurrentCount || !effectiveCategoryId) {
      setError(
        isEn
          ? "The vehicle categories for this passenger count are still loading. Wait a moment and try again: the request cannot be sent with a category chosen for another passenger count."
          : "Las categorías de vehículo para esta cantidad de pasajeros todavía se están cargando. Espera un momento e intenta de nuevo: la solicitud no se puede enviar con una categoría elegida para otra cantidad de pasajeros."
      );
      return;
    }
    if (passengersCount > MAX_VEHICLE_PASSENGER_CAPACITY) {
      setError(
        isEn
          ? "For trips with more than 12 passengers, please contact us by WhatsApp or phone and we will gladly assist you immediately.\nWe are at your service."
          : "Para viajes de más de 12 pasajeros, contáctenos por WhatsApp o llamada y con gusto le ayudaremos de inmediato.\nEstamos para servirle."
      );
      return;
    }
    let effectiveScheduledIso = new Date(scheduledDateTime).toISOString();
    if (!isImmediate) {
      const nowMs = Date.now();
      const scheduledMs = new Date(scheduledDateTime).getTime();
      const requiredLeadMs = minAdvanceHours * 60 * 60 * 1000;
      if (isNaN(scheduledMs) || scheduledMs < nowMs) {
        setError(
          t(
            "La fecha y hora de salida de la reserva debe estar en el futuro.",
            "The booking departure date and time must be in the future."
          )
        );
        return;
      }
      // Asegurar que la hora programada cumpla la anticipación mínima de la empresa con margen de seguridad
      if (scheduledMs - nowMs < requiredLeadMs) {
        effectiveScheduledIso = new Date(
          nowMs + (minAdvanceHours * 60 + 10) * 60 * 1000
        ).toISOString();
      }
    }
    if (!selectedCompany) {
      setError(
        t(
          "Selecciona una empresa corporativa B2B.",
          "Select a B2B corporate company."
        )
      );
      return;
    }
    if (travellers.length === 0) {
      setError(
        t(
          "La empresa seleccionada no tiene viajeros corporativos registrados. Registra un viajero en el catálogo de la empresa antes de solicitar un traslado.",
          "The selected company has no registered corporate travellers. Register a traveller in the company directory before requesting a trip."
        )
      );
      return;
    }
    if (!selectedTraveller || !travellerId) {
      setError(
        t(
          "Debes seleccionar un viajero registrado para la empresa.",
          "You must select a registered traveller for the company."
        )
      );
      return;
    }
    if (costCenters.length > 0 && !costCenterId && !selectedCostCenter) {
      setError(
        t(
          "Por favor selecciona un centro de costo de la lista desplegable.",
          "Please select a cost center from the dropdown list."
        )
      );
      return;
    }
    if (
      costCenters.length > 1 &&
      (!costCenterId || !costCenters.some((c) => c.id === costCenterId))
    ) {
      setError(
        t(
          "La empresa tiene múltiples centros de costo. Debes seleccionar uno específico de la lista.",
          "The company has multiple cost centers. You must select a specific one from the list."
        )
      );
      return;
    }
    if (!effectiveOneWayKm || effectiveOneWayKm <= 0 || isNaN(effectiveOneWayKm)) {
      setError(
        t(
          "La distancia de la ruta debe ser mayor a 0 km. Por favor verifica los puntos de origen y destino o ingresa una distancia manual.",
          "Route distance must be greater than 0 km. Please verify origin and destination points or enter a manual distance."
        )
      );
      return;
    }
    if (!isImmediate && !platformReason.trim()) {
      setError(
        t(
          "El motivo de la operación por plataforma es obligatorio para auditoría (CF-86).",
          "The platform operation reason is required for audit purposes (CF-86)."
        )
      );
      return;
    }
    if (platformReason.trim().length > 500) {
      setError(
        t(
          "El motivo de la operación no debe exceder los 500 caracteres.",
          "The operation reason must not exceed 500 characters."
        )
      );
      return;
    }
    if (
      !originCoord.address.trim() ||
      originCoord.isVerified === false ||
      !originCoord.lat ||
      !originCoord.lng
    ) {
      setError(
        t(
          "Por favor selecciona una dirección real de la lista desplegable de Google Maps para el Punto de Origen.",
          "Please select a valid address from the Google Maps dropdown for the Origin Point."
        )
      );
      return;
    }
    if (
      !destinationCoord.address.trim() ||
      destinationCoord.isVerified === false ||
      !destinationCoord.lat ||
      !destinationCoord.lng
    ) {
      setError(
        t(
          "Por favor selecciona una dirección real de la lista desplegable de Google Maps para el Punto de Destino.",
          "Please select a valid address from the Google Maps dropdown for the Destination Point."
        )
      );
      return;
    }
    const unverifiedStop = stops.find(
      (s) => !s.address.trim() || s.isVerified === false || !s.lat || !s.lng
    );
    if (unverifiedStop) {
      setError(
        t(
          "Por favor selecciona una dirección real de la lista desplegable de Google Maps para todas las paradas intermedias.",
          "Please select a valid address from the Google Maps dropdown for all intermediate stops."
        )
      );
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const originPoint: RoutePoint = {
        address: originCoord.address.trim(),
        lat: originCoord.lat,
        lng: originCoord.lng,
      };

      const destPoint: RoutePoint = {
        address: destinationCoord.address.trim(),
        lat: destinationCoord.lat,
        lng: destinationCoord.lng,
      };

      const stopPoints: RoutePoint[] = stops.map((s) => ({
        address: s.address.trim(),
        lat: s.lat,
        lng: s.lng,
      }));

      const passengerNames = passengerNamesInput
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean);

      // Build explicit legs per CF-14 (minimum applied per leg on server)
      const oneWayDuration = Math.max(
        5,
        Math.round(
          roundTrip
            ? tariffBreakdown.estimatedDurationMinutes / 2
            : tariffBreakdown.estimatedDurationMinutes
        )
      );
      const legs = roundTrip
        ? [
            { distance: effectiveOneWayKm, durationMinutes: oneWayDuration },
            { distance: effectiveOneWayKm, durationMinutes: oneWayDuration },
          ]
        : [{ distance: effectiveOneWayKm, durationMinutes: oneWayDuration }];

      const effectiveCostCenter =
        selectedCostCenter || (costCenters.length === 1 ? costCenters[0] : null);
      const effectiveCostCenterId =
        effectiveCostCenter?.id ||
        (costCenterId && costCenterId.trim() !== "" ? costCenterId.trim() : undefined);
      const effectiveCostCenterName =
        effectiveCostCenter?.name || effectiveCostCenter?.department || "General Corporativo";

      await createB2BServiceRequest({
        companyId: selectedCompany.id,
        companyName: selectedCompany.tradeName || selectedCompany.legalName,
        costCenterId: effectiveCostCenterId,
        costCenterName: effectiveCostCenterName,
        requestedByUid: "superAdminSv",
        requestedByName: requestedByName.trim() || "Coordinador B2B",
        travellerId: selectedTraveller.id,
        travellerName: selectedTraveller.name || "",
        passengersCount,
        passengerNames,
        passengerPhone: passengerPhone.trim(),
        vehicleCategory: effectiveCategoryId as VehicleCategory,
        hasCargo,
        cargoDescription: hasCargo ? cargoDescription.trim() : "",
        origin: originPoint,
        stops: stopPoints,
        destination: destPoint,
        roundTrip,
        legs,
        scheduledAt: isImmediate
          ? new Date().toISOString()
          : effectiveScheduledIso,
        isImmediate,
        estimatedDistanceKm: backendQuote.chargedDistance,
        estimatedDurationMinutes: tariffBreakdown.estimatedDurationMinutes,
        // S4: lo que el alta declara como tarifa aplicada sale de la cotización, que
        // es la que cobra. La tabla local sólo conoce `suv`, `pickup` y `microbus`:
        // para cualquier otra categoría devolvía la fila del SUV.
        tariffApplied: {
          category: effectiveCategoryId as VehicleCategory,
          ratePerKm: backendQuote.appliedFareRate,
          minFare: Number(
            (backendQuote.minimumDistance * backendQuote.appliedFareRate).toFixed(2)
          ),
          baseDistanceKm: backendQuote.minimumDistance,
          calculatedAmount: backendQuote.totalAmount ?? backendQuote.farePrice,
        },
        finalAmount: backendQuote.totalAmount ?? backendQuote.farePrice,
        status: "requested",
        notes: notes.trim() || "",
        reason: platformReason.trim(),
      });

      toast.success(
        t(
          "¡Solicitud de traslado corporativo registrada con éxito!",
          "Corporate trip request registered successfully!"
        )
      );
      router.push("/Solicitudes");
    } catch (err: any) {
      console.error("[Solicitudes/nueva] error al registrar:", err, err?.message, err?.details);
      const serverMsg = err?.details?.message || err?.message || "";
      setError(
        formatFriendlyError(
          err,
          serverMsg
            ? t(
                `No fue posible registrar la solicitud: ${serverMsg}`,
                `Could not register request: ${serverMsg}`
              )
            : t(
                "No fue posible registrar la solicitud de traslado. Por favor intenta nuevamente.",
                "Could not register the trip request. Please try again."
              ),
          isEn
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageContainer
      title={t(
        "Nueva Solicitud de Traslado Corporativo | Lilo B2B",
        "New Corporate Trip Request | Lilo B2B"
      )}
      description={t(
        "Formulario de solicitud B2B con paradas intermedias, ida/vuelta, validación de pasajeros y tarifa automática El Salvador",
        "B2B request form with intermediate stops, round trip, passenger validation, and automatic El Salvador pricing"
      )}
    >
      <Box component="form" onSubmit={handleSubmit}>
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          mb={3}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Button
              variant="outlined"
              startIcon={<IconArrowLeft size={18} />}
              onClick={() => router.push("/Solicitudes")}
            >
              {t("Volver", "Back")}
            </Button>
            <Box>
              <Typography variant="h4" fontWeight={700}>
                {t(
                  "Solicitar Traslado Corporativo (H2.4)",
                  "Request Corporate Trip (H2.4)"
                )}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                {t(
                  "Cálculo automático de distancia, paradas intermedias y tarifas oficiales B2B El Salvador",
                  "Automatic distance calculation, intermediate stops, and official El Salvador B2B tariffs"
                )}
              </Typography>
            </Box>
          </Stack>
        </Stack>

        {error && (
          <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Grid container spacing={3}>
          {/* Columna Izquierda: Formulario de Ruta, Empresa y Pasajeros */}
          <Grid size={{ xs: 12, lg: 8 }}>
            <Stack spacing={3}>
              {/* 1. Empresa y Centro de Costo */}
              <DashboardCard
                title={t(
                  "1. Empresa Corporativa, Techo de Consumo y Viajero Hospedado",
                  "1. Corporate Company, Spending Cap & Hosted Traveller"
                )}
                subtitle={t(
                  "Imputación presupuestaria (CF-23) y asignación a viajero registrado en `travellers` (LO-4.2)",
                  "Budget allocation (CF-23) and assignment to registered traveller in `travellers` (LO-4.2)"
                )}
              >
                <Grid container spacing={2.5}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      select
                      fullWidth
                      label={t("Empresa Corporativa B2B *", "B2B Corporate Company *")}
                      value={companyId}
                      onChange={(e) => setCompanyId(e.target.value)}
                    >
                      {companies.map((c) => (
                        <MenuItem key={c.id} value={c.id}>
                          {c.tradeName || c.legalName} ({c.nit})
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      select
                      fullWidth
                      label={t("Límite / Centro de Costo *", "Limit / Cost Center *")}
                      value={costCenterId}
                      onChange={(e) => setCostCenterId(e.target.value)}
                      helperText={
                        costCenters.length === 0
                          ? t(
                              "Sin centros de costo registrados (se resolverá automáticamente en servidor)",
                              "No registered cost centers (will be resolved automatically on server)"
                            )
                          : selectedCostCenter
                          ? (
                              <span
                                style={
                                  exceedsAvailable
                                    ? { color: "#C62828", fontWeight: 600 }
                                    : undefined
                                }
                              >
                                {describeCostCentreBalance(selectedCostCenter)}
                                {exceedsAvailable
                                  ? t(
                                      ` — la reserva ($${reservationAmount.toFixed(
                                        2
                                      )}) supera lo disponible`,
                                      ` — booking ($${reservationAmount.toFixed(
                                        2
                                      )}) exceeds available balance`
                                    )
                                  : ""}
                              </span>
                            )
                          : t(
                              "Elegí un centro de costo para ver su saldo",
                              "Select a cost center to view its balance"
                            )
                      }
                    >
                      {costCenters.length === 0 ? (
                        <MenuItem value="">
                          {t("General Corporativo", "Corporate General")}
                        </MenuItem>
                      ) : (
                        costCenters.map((cc) => {
                          const hasLimit =
                            typeof cc.budgetLimit === "number" &&
                            Number.isFinite(cc.budgetLimit);
                          const spent = Number(cc.spent || 0);
                          const reserved = Number(cc.reserved || 0);
                          const used = spent + reserved;
                          const available = hasLimit
                            ? Number(cc.budgetLimit) - used
                            : null;
                          const limitText = hasLimit
                            ? t(
                                `Techo: $${Number(cc.budgetLimit).toFixed(2)} · Disponible: $${(available ?? 0).toFixed(2)}`,
                                `Cap: $${Number(cc.budgetLimit).toFixed(2)} · Available: $${(available ?? 0).toFixed(2)}`
                              )
                            : t(
                                `SIN LÍMITE · Consumido + reservado: $${used.toFixed(2)}`,
                                `NO LIMIT · Spent + reserved: $${used.toFixed(2)}`
                              );
                          return (
                            <MenuItem key={cc.id} value={cc.id}>
                              {cc.department || cc.code || t("Depto", "Dept")} — {cc.name} ({limitText})
                            </MenuItem>
                          );
                        })
                      )}
                    </TextField>
                    {(() => {
                      const selectedCC = costCenters.find((c) => c.id === costCenterId);
                      if (!selectedCC) return null;
                      const hasLimit =
                        typeof selectedCC.budgetLimit === "number" &&
                        Number.isFinite(selectedCC.budgetLimit);
                      const spent = Number(selectedCC.spent || 0);
                      const reserved = Number(selectedCC.reserved || 0);
                      const available = hasLimit
                        ? Number(selectedCC.budgetLimit) - spent - reserved
                        : null;
                      return (
                        <Alert
                          severity={
                            hasLimit && (available ?? 0) <= 0
                              ? "error"
                              : exceedsAvailable
                              ? "warning"
                              : "info"
                          }
                          sx={{ mt: 1, py: 0.25 }}
                        >
                          <Typography variant="caption" component="div">
                            <strong>
                              {t("Saldo disponible", "Available balance")} ({selectedCC.name}):{" "}
                              {hasLimit
                                ? `$${(available ?? 0).toFixed(2)} USD`
                                : t("Sin límite definido", "No limit set")}
                            </strong>
                            {" · "}
                            {hasLimit
                              ? `${t("Techo", "Cap")}: $${Number(selectedCC.budgetLimit).toFixed(2)}`
                              : t("Techo: SIN LÍMITE", "Cap: NO LIMIT")}
                            {t(
                              ` · Consumido: $${spent.toFixed(2)} · Reservado: $${reserved.toFixed(2)}`,
                              ` · Spent: $${spent.toFixed(2)} · Reserved: $${reserved.toFixed(2)}`
                            )}
                            {exceedsAvailable && (
                              <div style={{ color: "#C62828", fontWeight: 700, marginTop: 2 }}>
                                {t(
                                  `Atención: Esta reserva estimada ($${reservationAmount.toFixed(2)}) supera el saldo disponible.`,
                                  `Warning: This estimated booking ($${reservationAmount.toFixed(2)}) exceeds the available balance.`
                                )}
                              </div>
                            )}
                          </Typography>
                        </Alert>
                      );
                    })()}
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      select
                      fullWidth
                      required
                      label={t(
                        "Viajero Hospedado (`travellers/{travellerId}`) *",
                        "Hosted Traveller (`travellers/{travellerId}`) *"
                      )}
                      value={travellerId}
                      onChange={(e) => {
                        const tId = e.target.value;
                        setTravellerId(tId);
                        const found = travellers.find((tr) => tr.id === tId);
                        if (found) {
                          if (found.phone) setPassengerPhone(found.phone);
                          setPassengerNamesInput(found.name);
                        }
                      }}
                      error={!travellerId || travellers.length === 0}
                      helperText={
                        travellers.length === 0
                          ? t(
                              "Esta empresa no tiene viajeros registrados en el catálogo",
                              "This company has no travellers registered in the directory"
                            )
                          : !travellerId
                          ? t(
                              "Selección obligatoria de viajero registrado",
                              "Selecting a registered traveller is required"
                            )
                          : undefined
                      }
                    >
                      <MenuItem value="" disabled>
                        {travellers.length === 0
                          ? t(
                              "-- Sin viajeros registrados para esta empresa --",
                              "-- No travellers registered for this company --"
                            )
                          : t(
                              "-- Selecciona un viajero corporativo * --",
                              "-- Select a corporate traveller * --"
                            )}
                      </MenuItem>
                      {travellers.map((tr) => (
                        <MenuItem key={tr.id} value={tr.id}>
                          {tr.name} ({tr.department || tr.employeeCode || t("Corporativo", "Corporate")})
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      label={t(
                        "Solicitado por (Coordinador / Analista B2B)",
                        "Requested by (Coordinator / B2B Analyst)"
                      )}
                      value={requestedByName}
                      onChange={(e) => setRequestedByName(e.target.value)}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 12 }}>
                    <TextField
                      fullWidth
                      label={t(
                        "Teléfono de Contacto de Pasajeros (+503)",
                        "Passenger Contact Phone (+503)"
                      )}
                      value={passengerPhone}
                      onChange={(e) => setPassengerPhone(e.target.value)}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 12 }}>
                    <TextField
                      fullWidth
                      required
                      multiline
                      rows={2}
                      label={t(
                        "Motivo de la Operación en Plataforma (CF-86) *",
                        "Platform Operation Reason (CF-86) *"
                      )}
                      placeholder={t(
                        "Ej: Solicitud telefónica de la empresa para traslado de directivo...",
                        "e.g. Company phone request for executive transfer..."
                      )}
                      value={platformReason}
                      onChange={(e) => setPlatformReason(e.target.value)}
                      error={!isImmediate && !platformReason.trim()}
                      helperText={t(
                        "Obligatorio para auditoría en operaciones creadas en nombre de la empresa aliada (máx 500 caracteres).",
                        "Required for audit on operations created on behalf of the partner company (max 500 characters)."
                      )}
                    />
                  </Grid>
                </Grid>
              </DashboardCard>

              {/* 2. Ruta: Origen, Paradas Intermedias y Destino */}
              <DashboardCard
                title={t(
                  "2. Ruta: Origen, Paradas Intermedias y Destino",
                  "2. Route: Origin, Intermediate Stops & Destination"
                )}
                subtitle={t(
                  "Selecciona puntos corporativos en El Salvador o personaliza la dirección exacta",
                  "Select corporate points in El Salvador or customize the exact address"
                )}
                action={
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<IconPlus size={16} />}
                    onClick={handleAddStop}
                  >
                    {t("Agregar Parada Intermedia", "Add Intermediate Stop")}
                  </Button>
                }
              >
                <Stack spacing={2.5}>
                  {/* Origen con Google Places API y menú de Hubs frecuentes */}
                  <Box>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.75}>
                      <Typography variant="subtitle2" fontWeight={700}>
                        {t("Punto de Origen *", "Origin Point *")}
                      </Typography>
                    </Stack>
                    <GoogleAddressAutocomplete
                      placeholder={t(
                        "Buscar dirección o punto de interés (ej. WTC, Sheraton, Hilton, Calle El Mirador...)",
                        "Search address or landmark (e.g. WTC, Sheraton, Hilton, Calle El Mirador...)"
                      )}
                      value={originCoord.address}
                      isVerified={originCoord.isVerified}
                      required
                      onChange={(sel) => {
                        setOriginCoord({
                          address: sel.address,
                          lat: sel.lat,
                          lng: sel.lng,
                          isVerified: Boolean(sel.isVerified),
                        });
                      }}
                    />
                  </Box>

                  {/* Paradas intermedias dinámicas */}
                  {stops.map((stop, idx) => (
                    <Card
                      key={idx}
                      variant="outlined"
                      sx={{ bgcolor: "#f8fafc", p: 1.5 }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.75}>
                        <Typography variant="subtitle2" fontWeight={700} color="primary.main">
                          {t(`Parada Intermedia #${idx + 1}`, `Intermediate Stop #${idx + 1}`)}
                        </Typography>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Button
                            size="small"
                            variant="text"
                            startIcon={<IconBuildingSkyscraper size={14} color="#5D87FF" />}
                            endIcon={<IconChevronDown size={14} />}
                            onClick={(e) => setStopMenuAnchor({ index: idx, el: e.currentTarget })}
                            sx={{
                              textTransform: "none",
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              py: 0.25,
                              px: 1,
                              color: "primary.main",
                              bgcolor: "#ECF2FF",
                              borderRadius: 1.5,
                              "&:hover": { bgcolor: "#DFE5EF" },
                            }}
                          >
                            {t("Hubs SV", "SV Hubs")}
                          </Button>
                          <Menu
                            anchorEl={stopMenuAnchor?.index === idx ? stopMenuAnchor.el : null}
                            open={stopMenuAnchor?.index === idx}
                            onClose={() => setStopMenuAnchor(null)}
                            PaperProps={{ sx: { maxHeight: 340, width: 360, borderRadius: 2 } }}
                          >
                            <MenuItem disabled sx={{ opacity: 1, fontWeight: 700, fontSize: "0.75rem", color: "text.secondary" }}>
                              {t("SELECCIONAR PARADA CORPORATIVA", "SELECT CORPORATE STOP")}
                            </MenuItem>
                            <Divider />
                            {EL_SALVADOR_LOCATIONS.map((loc, i) => (
                              <MenuItem
                                key={i}
                                dense
                                selected={stop.address === loc.address}
                                onClick={() => {
                                  setStops((prev) =>
                                    prev.map((item, itIdx) =>
                                      itIdx === idx
                                        ? {
                                            ...item,
                                            address: loc.address,
                                            lat: loc.lat,
                                            lng: loc.lng,
                                            isVerified: true,
                                          }
                                        : item
                                    )
                                  );
                                  setStopMenuAnchor(null);
                                }}
                              >
                                <ListItemIcon sx={{ minWidth: 26 }}>
                                  <IconMapPin size={16} color="#5D87FF" />
                                </ListItemIcon>
                                <ListItemText
                                  primary={loc.label}
                                  secondary={loc.address}
                                  primaryTypographyProps={{ fontSize: "0.8rem", fontWeight: 600 }}
                                  secondaryTypographyProps={{ fontSize: "0.7rem", noWrap: true }}
                                />
                              </MenuItem>
                            ))}
                          </Menu>
                          <IconButton
                            color="error"
                            size="small"
                            onClick={() => handleRemoveStop(idx)}
                            title={t("Eliminar parada", "Remove stop")}
                          >
                            <IconTrash size={16} />
                          </IconButton>
                        </Stack>
                      </Stack>
                      <GoogleAddressAutocomplete
                        placeholder={t(
                          "Buscar punto intermedio en El Salvador...",
                          "Search intermediate stop in El Salvador..."
                        )}
                        value={stop.address}
                        isVerified={stop.isVerified}
                        onChange={(sel) => {
                          setStops((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    address: sel.address,
                                    lat: sel.lat,
                                    lng: sel.lng,
                                    isVerified: Boolean(sel.isVerified),
                                  }
                                : item
                            )
                          );
                        }}
                      />
                    </Card>
                  ))}

                  {/* Destino con Google Places API y menú de Hubs frecuentes */}
                  <Box>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.75}>
                      <Typography variant="subtitle2" fontWeight={700}>
                        {t("Punto de Destino *", "Destination Point *")}
                      </Typography>
                    </Stack>
                    <GoogleAddressAutocomplete
                      placeholder={t(
                        "Buscar destino en El Salvador (ej. Aeropuerto Comalapa, Zona Franca, Hotel...)",
                        "Search destination in El Salvador (e.g. Comalapa Airport, Free Zone, Hotel...)"
                      )}
                      value={destinationCoord.address}
                      isVerified={destinationCoord.isVerified}
                      required
                      onChange={(sel) => {
                        setDestinationCoord({
                          address: sel.address,
                          lat: sel.lat,
                          lng: sel.lng,
                          isVerified: Boolean(sel.isVerified),
                        });
                      }}
                    />
                  </Box>

                  {/* Previsualización en Vivo con Google Route Map */}
                  <Box sx={{ mt: 1 }}>
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      mb={1}
                    >
                      <Typography
                        variant="caption"
                        fontWeight={700}
                        color="textSecondary"
                        sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
                      >
                        <IconMapPin size={15} color="#5D87FF" />
                        {t(
                          "Ruta Vial en Tiempo Real (Google Maps Directions API)",
                          "Real-Time Road Route (Google Maps Directions API)"
                        )}
                      </Typography>
                      {googleDistanceKm !== null && googleDistanceKm > 0 && (
                        <Typography variant="caption" fontWeight={700} color="success.main">
                          {t("Calculado por Google Maps", "Calculated by Google Maps")}
                        </Typography>
                      )}
                    </Stack>
                    <GoogleRouteMap
                      origin={originCoord}
                      destination={destinationCoord}
                      stops={stops}
                      roundTrip={roundTrip}
                      height={260}
                      onRouteCalculated={({ distanceKm, durationMinutes }) => {
                        setGoogleDistanceKm(distanceKm > 0 ? distanceKm : null);
                        setGoogleDurationMinutes(durationMinutes > 0 ? durationMinutes : null);
                      }}
                    />
                  </Box>

                  <Divider />

                  <Grid container spacing={2} alignItems="center">
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <FormControlLabel
                        control={
                          <Switch
                            checked={roundTrip}
                            onChange={(e) => setRoundTrip(e.target.checked)}
                            color="primary"
                          />
                        }
                        label={t("Viaje Ida y Vuelta (2x km)", "Round Trip (2x km)")}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <Box display="flex" alignItems="center" gap={1}>
                        <Chip
                          size="small"
                          color="warning"
                          variant="outlined"
                          label={t(
                            "Viajes Inmediatos Inhabilitados",
                            "Immediate Trips Disabled"
                          )}
                          sx={{ fontWeight: 600 }}
                        />
                        <Typography variant="caption" color="textSecondary">
                          {t(
                            "(Hasta habilitación de flota cercana en SV)",
                            "(Until nearby fleet is enabled in SV)"
                          )}
                        </Typography>
                      </Box>
                    </Grid>

                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        select
                        fullWidth
                        size="small"
                        label={t(
                          "Tiempo Mínimo de Anticipación (Configurable Hito 2)",
                          "Minimum Advance Notice (Configurable Hito 2)"
                        )}
                        value={minAdvanceHours}
                        onChange={(e) => {
                          const hrs = Number(e.target.value);
                          setMinAdvanceHours(hrs);
                          const d = new Date(Date.now() + hrs * 60 * 60 * 1000);
                          const pad = (n: number) => String(n).padStart(2, "0");
                          setScheduledDateTime(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
                        }}
                      >
                        <MenuItem value={3}>
                          {t(
                            "3 horas (Requisito mínimo general SV)",
                            "3 hours (General SV minimum requirement)"
                          )}
                        </MenuItem>
                        <MenuItem value={6}>
                          {t(
                            "6 horas (Recomendado clientes corporativos)",
                            "6 hours (Recommended for corporate clients)"
                          )}
                        </MenuItem>
                        <MenuItem value={12}>
                          {t(
                            "12 horas (Planificación logística)",
                            "12 hours (Logistics planning)"
                          )}
                        </MenuItem>
                        <MenuItem value={24}>
                          {t(
                            "24 horas (Planificación interdepartamental)",
                            "24 hours (Interdepartmental planning)"
                          )}
                        </MenuItem>
                      </TextField>
                    </Grid>

                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        fullWidth
                        size="small"
                        type="datetime-local"
                        label={t("Fecha y Hora Programada *", "Scheduled Date & Time *")}
                        InputLabelProps={{ shrink: true }}
                        value={scheduledDateTime}
                        onChange={(e) => setScheduledDateTime(e.target.value)}
                        helperText={t(
                          `Requiere mínimo ${minAdvanceHours} horas de anticipación`,
                          `Requires at least ${minAdvanceHours} hours advance notice`
                        )}
                      />
                    </Grid>
                  </Grid>
                </Stack>
              </DashboardCard>

              {/* 3. Pasajeros, Categoría Vehicular y Carga */}
              <DashboardCard
                title={
                  isEn
                    ? "3. Passengers, Vehicle Category & Cargo"
                    : "3. Pasajeros, Categoría de Vehículo y Carga"
                }
                subtitle={
                  isEn
                    ? "The list offers the categories the platform can actually assign for that passenger count, from the tightest fit to the roomiest. Requests exceeding 12 passengers require contacting Lilo."
                    : "La lista ofrece las categorías que la plataforma puede asignar para esa cantidad de pasajeros, de la más ajustada a la más amplia. Para más de 12 pasajeros contáctenos directamente por WhatsApp o llamada."
                }
              >
                <Grid container spacing={2.5}>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      type="number"
                      label={
                        isEn
                          ? "Passenger Count *"
                          : "Cantidad de Pasajeros *"
                      }
                      inputProps={{ min: 1 }}
                      error={passengersCount > MAX_VEHICLE_PASSENGER_CAPACITY}
                      value={passengersCount}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 1);
                        setPassengersCount(val);
                      }}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 8 }}>
                    <TextField
                      select
                      fullWidth
                      disabled={
                        passengersCount > MAX_VEHICLE_PASSENGER_CAPACITY ||
                        !categoriesReadyForCurrentCount
                      }
                      label={
                        isEn
                          ? "Required Vehicle Category *"
                          : "Categoría de Vehículo Requerida *"
                      }
                      value={effectiveCategoryId}
                      onChange={(e) => setVehicleCategory(e.target.value)}
                      error={Boolean(categoriesErrorMessage)}
                      helperText={categoriesErrorMessage || undefined}
                    >
                      {categoriesReadyForCurrentCount &&
                      assignableCategories.length > 0 ? (
                        assignableCategories.map((category) => (
                          <MenuItem
                            key={category.categoryId}
                            value={category.categoryId}
                          >
                            {category.name}
                            {isEn
                              ? typeof category.maximumPassengers === "number"
                                ? ` (up to ${category.maximumPassengers} pax)`
                                : ""
                              : typeof category.maximumPassengers === "number"
                                ? ` (hasta ${category.maximumPassengers} pax)`
                                : ""}
                          </MenuItem>
                        ))
                      ) : (
                        <MenuItem value="" disabled>
                          {categoriesErrorMessage
                            ? isEn
                              ? "No categories available"
                              : "Sin categorías disponibles"
                            : categoriesReadyForCurrentCount
                            ? isEn
                              ? "No assignable categories for this passenger count"
                              : "Sin categorías asignables para esta cantidad de pasajeros"
                            : isEn
                            ? "Loading categories…"
                            : "Cargando categorías…"}
                        </MenuItem>
                      )}
                    </TextField>
                  </Grid>

                  {passengersCount > MAX_VEHICLE_PASSENGER_CAPACITY && (
                    <Grid size={{ xs: 12 }}>
                      <Alert severity="error" sx={{ py: 1.5 }}>
                        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                          {isEn
                            ? `Capacity Exceeded (${passengersCount} passengers > max ${MAX_VEHICLE_PASSENGER_CAPACITY})`
                            : `Capacidad Máxima Excedida (${passengersCount} pasajeros > límite de ${MAX_VEHICLE_PASSENGER_CAPACITY})`}
                        </Typography>
                        <Typography variant="body2" sx={{ whiteSpace: "pre-line", fontWeight: 600, mb: 1.5 }}>
                          {isEn
                            ? "For trips with more than 12 passengers, please contact us by WhatsApp or phone and we will gladly assist you immediately.\nWe are at your service."
                            : "Para viajes de más de 12 pasajeros, contáctenos por WhatsApp o llamada y con gusto le ayudaremos de inmediato.\nEstamos para servirle."}
                        </Typography>
                        <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center" }}>
                          <Button
                            variant="contained"
                            size="small"
                            color="success"
                            href={`https://wa.me/${LILO_DIRECT_CONTACT.whatsapp.replace(/[^\d]/g, "")}?text=${encodeURIComponent(
                              `Hola Lilo, requiero cotizar un viaje corporativo para ${passengersCount} pasajeros en El Salvador.`
                            )}`}
                            target="_blank"
                          >
                            WhatsApp {LILO_DIRECT_CONTACT.whatsapp}
                          </Button>
                          <Button
                            variant="outlined"
                            size="small"
                            href={`tel:${LILO_DIRECT_CONTACT.phone}`}
                          >
                            {t("Llamar:", "Call:")} {LILO_DIRECT_CONTACT.phone}
                          </Button>
                          <Typography variant="caption" color="text.secondary">
                            {LILO_DIRECT_CONTACT.email}
                          </Typography>
                        </Box>
                      </Alert>
                    </Grid>
                  )}

                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      label={t(
                        "Nombres de los Pasajeros (separados por coma)",
                        "Passenger Names (comma-separated)"
                      )}
                      value={passengerNamesInput}
                      onChange={(e) => setPassengerNamesInput(e.target.value)}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={hasCargo}
                          onChange={(e) => setHasCargo(e.target.checked)}
                          color="warning"
                        />
                      }
                      label={t("Incluye Carga / Herramientas", "Includes Cargo / Tools")}
                    />
                  </Grid>

                  <Grid size={{ xs: 12, sm: 8 }}>
                    {hasCargo && (
                      <TextField
                        fullWidth
                        size="small"
                        label={t(
                          "Descripción de Carga / Equipaje *",
                          "Cargo / Luggage Description *"
                        )}
                        placeholder={t(
                          "Ej. 3 cajas de muestras industriales y equipo de medición",
                          "e.g. 3 boxes of industrial samples and measurement equipment"
                        )}
                        value={cargoDescription}
                        onChange={(e) => setCargoDescription(e.target.value)}
                      />
                    )}
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label={t(
                        "Observaciones o instrucciones de acceso (Opcional)",
                        "Notes or access instructions (Optional)"
                      )}
                      placeholder={t(
                        "Ej. Anunciarse en caseta de vigilancia #2 de planta industrial.",
                        "e.g. Check in at security gate #2 of the industrial plant."
                      )}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </Grid>
                </Grid>
              </DashboardCard>
            </Stack>
          </Grid>

          {/* Columna Derecha: Resumen Tarifario Oficial El Salvador en Vivo */}
          <Grid size={{ xs: 12, lg: 4 }}>
            <Card
              elevation={0}
              sx={{
                border: "2px solid",
                borderColor: "primary.main",
                position: "sticky",
                top: 24,
              }}
            >
              <CardContent>
                <Stack direction="row" spacing={1} alignItems="center" mb={2}>
                  <IconCalculator size={24} color="#1976d2" />
                  <Typography variant="h6" fontWeight={700}>
                    {t("Cotización Oficial B2B (SV)", "Official B2B Quote (SV)")}
                  </Typography>
                </Stack>

                <Divider sx={{ mb: 2 }} />

                <Stack spacing={1.5}>
                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="textSecondary">
                      {t("Categoría Vehicular:", "Vehicle Category:")}
                    </Typography>
                    <Chip
                      size="small"
                      color="primary"
                      label={selectedCategoryLabel}
                      sx={{ fontWeight: 700 }}
                    />
                  </Stack>

                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="textSecondary">
                      {t("Modalidad de Ruta:", "Route Type:")}
                    </Typography>
                    <Typography variant="body2" fontWeight={600}>
                      {roundTrip
                        ? t("Ida y Vuelta (2x)", "Round Trip (2x)")
                        : t("Solo Ida (1x)", "One Way (1x)")}
                    </Typography>
                  </Stack>

                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="textSecondary">
                      {t("Paradas Intermedias:", "Intermediate Stops:")}
                    </Typography>
                    <Typography variant="body2" fontWeight={600}>
                      {stops.length} {t("parada(s)", "stop(s)")}
                    </Typography>
                  </Stack>

                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="textSecondary">
                      {t("Distancia de Ruta:", "Route Distance:")}
                    </Typography>
                    <Typography variant="body2" fontWeight={600}>
                      {backendQuote ? backendQuote.chargedDistance.toFixed(1) : tariffBreakdown.billableDistanceKm} km
                    </Typography>
                  </Stack>

                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="textSecondary">
                      {t("Distancia Total Facturable:", "Total Billable Distance:")}
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {backendQuote ? backendQuote.billableDistance.toFixed(1) : tariffBreakdown.billableDistanceKm} km
                      {backendQuote?.minimumApplied && (
                        <Typography component="span" variant="caption" color="primary.main" fontWeight={700} sx={{ ml: 0.75 }}>
                          {t("(Piso Mínimo)", "(Minimum Floor)")}
                        </Typography>
                      )}
                    </Typography>
                  </Stack>

                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="textSecondary">
                      {t("Duración Estimada:", "Estimated Duration:")}
                    </Typography>
                    <Typography variant="body2" fontWeight={600}>
                      ~{tariffBreakdown.estimatedDurationMinutes} min
                    </Typography>
                  </Stack>

                  <Divider />

                  <Stack direction="row" justifyContent="space-between">
                    <Typography variant="body2" color="textSecondary">
                      {t("Tarifa por Kilómetro:", "Rate per Kilometer:")}
                    </Typography>
                    <Typography variant="body2" fontWeight={600}>
                      {backendQuote
                        ? `$${backendQuote.appliedFareRate.toFixed(2)} USD / km`
                        : isEn
                        ? "pending quote"
                        : "pendiente de cotización"}
                    </Typography>
                  </Stack>

                  {backendQuote?.farePrice != null && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="body2" color="textSecondary">
                        {t("Subtotal Base", "Base Subtotal")} ({backendQuote.billableDistance.toFixed(1)} km):
                      </Typography>
                      <Typography variant="body2" fontWeight={600}>
                        ${backendQuote.farePrice.toFixed(2)} USD
                      </Typography>
                    </Stack>
                  )}

                  {backendQuote?.taxAmount != null && backendQuote.taxAmount > 0 && (
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="body2" color="textSecondary">
                        {t("IVA", "VAT")} ({((backendQuote.taxRate ?? 0.13) * 100).toFixed(0)}%):
                      </Typography>
                      <Typography variant="body2" fontWeight={600} color="primary.main">
                        +${backendQuote.taxAmount.toFixed(2)} USD
                      </Typography>
                    </Stack>
                  )}

                  <Box
                    sx={{
                      bgcolor: backendQuote ? "#f0f7ff" : "#f5f5f5",
                      p: 2,
                      borderRadius: 2,
                      mt: 1,
                      textAlign: "center",
                    }}
                  >
                    <Typography
                      variant="caption"
                      color="textSecondary"
                      fontWeight={700}
                    >
                      {quoteLoading
                        ? t(
                            "CALCULANDO COTIZACIÓN OFICIAL...",
                            "CALCULATING OFFICIAL QUOTE..."
                          )
                        : backendQuote?.taxAmount
                        ? isEn
                          ? "TOTAL ESTIMATED SERVICE (BASE + 13% VAT)"
                          : "TOTAL ESTIMADO DEL SERVICIO (BASE + IVA 13%)"
                        : isEn
                        ? "TOTAL ESTIMATED SERVICE (BASE TARIFF)"
                        : "TOTAL ESTIMADO DEL SERVICIO"}
                    </Typography>
                    <Typography
                      variant="h3"
                      fontWeight={800}
                      color="primary.main"
                    >
                      {backendQuote
                        ? `$${(backendQuote.totalAmount ?? backendQuote.farePrice).toFixed(2)}`
                        : quoteLoading
                        ? "—"
                        : isEn
                        ? "No quote"
                        : "Sin cotización"}
                    </Typography>
                    <Typography variant="caption" color="textSecondary" display="block">
                      {backendQuote
                        ? backendQuote.minimumApplied
                          ? t(
                              `Tarifa mínima aplicada: facturado a ${backendQuote.billableDistance.toFixed(1)} km (Ruta real: ${backendQuote.chargedDistance.toFixed(1)} km)`,
                              `Minimum fare applied: billed at ${backendQuote.billableDistance.toFixed(1)} km (Actual route: ${backendQuote.chargedDistance.toFixed(1)} km)`
                            )
                          : t(
                              `Tarifa real aplicada (${backendQuote.chargedDistance.toFixed(1)} km × $${backendQuote.appliedFareRate.toFixed(2)}/km + IVA)`,
                              `Actual rate applied (${backendQuote.chargedDistance.toFixed(1)} km × $${backendQuote.appliedFareRate.toFixed(2)}/km + VAT)`
                            )
                        : isEn
                        ? "The platform could not quote this trip: no amount is shown and the request cannot be sent."
                        : "La plataforma no pudo cotizar este viaje: no se muestra un importe y la solicitud no se puede enviar."}
                    </Typography>
                  </Box>

                  <Button
                    type="submit"
                    variant="contained"
                    size="large"
                    fullWidth
                    disabled={
                      submitting ||
                      !backendQuote ||
                      !categoriesReadyForCurrentCount ||
                      !effectiveCategoryId ||
                      passengersCount > MAX_VEHICLE_PASSENGER_CAPACITY
                    }
                    startIcon={<IconCheck size={20} />}
                    sx={{ mt: 2, py: 1.5, fontWeight: 700 }}
                  >
                    {passengersCount > MAX_VEHICLE_PASSENGER_CAPACITY
                      ? isEn
                        ? "Capacity Exceeded — Contact Lilo"
                        : "Capacidad Excedida — Comunícate con Lilo"
                      : submitting
                      ? isEn
                        ? "Submitting Request..."
                        : "Generando Solicitud..."
                      : isEn
                      ? "Confirm & Issue B2B Request"
                      : "Confirmar y Emitir Solicitud B2B"}
                  </Button>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Box>
    </PageContainer>
  );
};

export default NuevaSolicitudB2BPage;
