"use client";

import React, { useEffect, useRef, useState } from "react";
import { Box, Card, Typography } from "@mui/material";
import {
  DEFAULT_SV_CENTER,
  loadGoogleMapsScript,
} from "@/utils/googleMaps";
import { useLanguage } from "@/contexts/LanguageContext";

export interface TrackableRoutePoint {
  address?: string;
  lat?: number;
  lng?: number;
}

interface Props {
  origin?: TrackableRoutePoint | null;
  destination?: TrackableRoutePoint | null;
  stops?: TrackableRoutePoint[];
  driverLocation?: {
    lat?: number;
    lng?: number;
    speed?: number;
    heading?: number;
    status?: string;
  } | null;
  driverName?: string;
  vehiclePlate?: string;
  height?: string | number;
}

function hasValidCoords(
  pt?: TrackableRoutePoint | null
): pt is TrackableRoutePoint & { lat: number; lng: number } {
  return (
    typeof pt?.lat === "number" &&
    Number.isFinite(pt.lat) &&
    typeof pt?.lng === "number" &&
    Number.isFinite(pt.lng)
  );
}

function normalizeSvAddress(address?: string): string | null {
  const trimmed = address?.trim();
  if (!trimmed) return null;
  return /el salvador/i.test(trimmed) ? trimmed : `${trimmed}, El Salvador`;
}

function toDirectionsLocation(
  pt?: TrackableRoutePoint | null
): google.maps.LatLngLiteral | string | null {
  if (hasValidCoords(pt)) {
    return { lat: pt.lat, lng: pt.lng };
  }
  return normalizeSvAddress(pt?.address);
}

export default function GoogleTripTrackingMap({
  origin,
  destination,
  stops = [],
  driverLocation,
  driverName,
  vehiclePlate,
  height = 280,
}: Props) {
  const { isEn, t } = useLanguage();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const directionsRendererRef = useRef<google.maps.DirectionsRenderer | null>(null);
  const fallbackMarkersRef = useRef<google.maps.Marker[]>([]);
  const driverMarkerRef = useRef<google.maps.Marker | null>(null);

  const [mapLoaded, setMapLoaded] = useState(false);
  const [routeError, setRouteError] = useState(false);

  const clearFallbackMarkers = () => {
    fallbackMarkersRef.current.forEach((m) => m.setMap(null));
    fallbackMarkersRef.current = [];
  };

  useEffect(() => {
    let active = true;

    loadGoogleMapsScript()
      .then((g) => {
        if (!active || !mapContainerRef.current) return;

        if (!mapRef.current) {
          const center = hasValidCoords(origin)
            ? { lat: origin.lat, lng: origin.lng }
            : DEFAULT_SV_CENTER;

          const mapInstance = new g.maps.Map(mapContainerRef.current, {
            center,
            zoom: 12,
            disableDefaultUI: false,
            zoomControl: true,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: true,
          });

          const renderer = new g.maps.DirectionsRenderer({
            map: mapInstance,
            suppressMarkers: false,
            polylineOptions: {
              strokeColor: "#5D87FF",
              strokeWeight: 5,
              strokeOpacity: 0.85,
            },
          });

          mapRef.current = mapInstance;
          directionsRendererRef.current = renderer;
          setMapLoaded(true);
        }
      })
      .catch((err) => console.warn("[GoogleTripTrackingMap] Error loading map:", err));

    return () => {
      active = false;
    };
  }, []);

  const stopsKey = JSON.stringify(
    stops.map((s) => ({
      lat: s.lat ?? null,
      lng: s.lng ?? null,
      address: s.address ?? "",
    }))
  );

  // Trazar ruta planificada (por coordenadas reales o por dirección real geocodificada en SV)
  useEffect(() => {
    if (!mapLoaded || !mapRef.current || !directionsRendererRef.current) return;

    const g = window.google;
    if (!g) return;

    const originLoc = toDirectionsLocation(origin);
    const destLoc = toDirectionsLocation(destination);

    let cancelled = false;
    setRouteError(false);
    clearFallbackMarkers();

    if (!originLoc || !destLoc) {
      directionsRendererRef.current.setDirections({
        routes: [],
      } as unknown as google.maps.DirectionsResult);
      return;
    }

    const directionsService = new g.maps.DirectionsService();
    const waypoints: google.maps.DirectionsWaypoint[] = stops
      .map((s) => toDirectionsLocation(s))
      .filter((loc): loc is google.maps.LatLngLiteral | string => Boolean(loc))
      .map((location) => ({
        location,
        stopover: true,
      }));

    const geocodePoint = (
      loc: google.maps.LatLngLiteral | string
    ): Promise<google.maps.LatLngLiteral | null> => {
      if (typeof loc !== "string") return Promise.resolve(loc);
      const geocoder = new g.maps.Geocoder();
      return new Promise((resolve) => {
        geocoder.geocode(
          {
            address: loc,
            componentRestrictions: { country: "SV" },
            region: "SV",
          },
          (results, status) => {
            if (status === g.maps.GeocoderStatus.OK && results?.[0]?.geometry?.location) {
              const p = results[0].geometry.location;
              resolve({ lat: p.lat(), lng: p.lng() });
            } else {
              resolve(null);
            }
          }
        );
      });
    };

    directionsService.route(
      {
        origin: originLoc,
        destination: destLoc,
        waypoints,
        travelMode: g.maps.TravelMode.DRIVING,
        unitSystem: g.maps.UnitSystem.METRIC,
        region: "SV",
      },
      async (res, status) => {
        if (cancelled) return;

        if (status === g.maps.DirectionsStatus.OK && res) {
          directionsRendererRef.current?.setDirections(res);
          return;
        }

        directionsRendererRef.current?.setDirections({
          routes: [],
        } as unknown as google.maps.DirectionsResult);

        const [origCoord, destCoord] = await Promise.all([
          geocodePoint(originLoc),
          geocodePoint(destLoc),
        ]);
        if (cancelled || !mapRef.current) return;

        const bounds = new g.maps.LatLngBounds();
        const created: google.maps.Marker[] = [];

        if (origCoord) {
          created.push(
            new g.maps.Marker({
              position: origCoord,
              map: mapRef.current,
              label: "A",
              title: origin?.address || t("Origen", "Origin"),
            })
          );
          bounds.extend(origCoord);
        }
        if (destCoord) {
          created.push(
            new g.maps.Marker({
              position: destCoord,
              map: mapRef.current,
              label: "B",
              title: destination?.address || t("Destino", "Destination"),
            })
          );
          bounds.extend(destCoord);
        }

        fallbackMarkersRef.current = created;

        if (created.length >= 2) {
          mapRef.current.fitBounds(bounds, 48);
        } else if (created.length === 1) {
          mapRef.current.setCenter(origCoord || destCoord!);
          mapRef.current.setZoom(14);
        } else {
          setRouteError(true);
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [
    mapLoaded,
    origin?.lat,
    origin?.lng,
    origin?.address,
    destination?.lat,
    destination?.lng,
    destination?.address,
    stopsKey,
  ]);

  // Actualizar marcador de conductor en tiempo real (RTDB)
  useEffect(() => {
    if (!mapLoaded || !mapRef.current) return;
    const g = window.google;
    if (!g) return;

    if (driverLocation?.lat && driverLocation?.lng) {
      const pos = { lat: driverLocation.lat, lng: driverLocation.lng };

      const markerTitle = driverName
        ? isEn
          ? `Driver: ${driverName}`
          : `Conductor: ${driverName}`
        : isEn
        ? "Lilo Driver"
        : "Conductor Lilo";

      if (!driverMarkerRef.current) {
        driverMarkerRef.current = new g.maps.Marker({
          position: pos,
          map: mapRef.current,
          title: markerTitle,
          icon: {
            path: g.maps.SymbolPath.FORWARD_CLOSED_ARROW,
            scale: 6,
            fillColor: "#0D9488",
            fillOpacity: 1,
            strokeColor: "#ffffff",
            strokeWeight: 2,
            rotation: driverLocation.heading || 0,
          },
        });
      } else {
        driverMarkerRef.current.setTitle(markerTitle);
        driverMarkerRef.current.setPosition(pos);
        if (driverLocation.heading !== undefined) {
          const icon = driverMarkerRef.current.getIcon() as google.maps.Symbol;
          if (icon && typeof icon === "object") {
            icon.rotation = driverLocation.heading;
            driverMarkerRef.current.setIcon(icon);
          }
        }
      }

      if (!toDirectionsLocation(origin) && !toDirectionsLocation(destination)) {
        mapRef.current.panTo(pos);
      }
    } else {
      if (driverMarkerRef.current) {
        driverMarkerRef.current.setMap(null);
        driverMarkerRef.current = null;
      }
    }
  }, [
    mapLoaded,
    driverLocation?.lat,
    driverLocation?.lng,
    driverLocation?.heading,
    driverName,
    isEn,
    origin?.lat,
    origin?.lng,
    origin?.address,
    destination?.lat,
    destination?.lng,
    destination?.address,
  ]);

  return (
    <Card
      variant="outlined"
      sx={{
        position: "relative",
        height,
        borderRadius: 2,
        overflow: "hidden",
        bgcolor: "#f8fafc",
      }}
    >
      <Box ref={mapContainerRef} sx={{ width: "100%", height: "100%" }} />

      {routeError && (
        <Box
          sx={{
            position: "absolute",
            bottom: 8,
            left: 8,
            right: 8,
            zIndex: 10,
            bgcolor: "rgba(255, 255, 255, 0.95)",
            px: 1.5,
            py: 0.75,
            borderRadius: 1.5,
            border: "1px solid #f59e0b",
          }}
        >
          <Typography variant="caption" color="warning.dark" fontWeight={600}>
            {t(
              "No se pudo trazar la ruta exacta para estas direcciones en el mapa.",
              "Could not plot the exact route for these addresses on the map."
            )}
          </Typography>
        </Box>
      )}

      {/* Driver telemetry live badge */}
      {driverLocation?.lat && driverLocation?.lng && (
        <Box
          sx={{
            position: "absolute",
            top: 10,
            left: 10,
            zIndex: 10,
            bgcolor: "rgba(255, 255, 255, 0.95)",
            backdropFilter: "blur(4px)",
            px: 1.5,
            py: 0.75,
            borderRadius: 1.5,
            border: "1px solid #13DEB9",
            display: "flex",
            alignItems: "center",
            gap: 1,
          }}
        >
          <Box
            sx={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              bgcolor: "success.main",
            }}
          />
          <Typography variant="caption" fontWeight={700} color="success.dark">
            {driverName || t("Conductor", "Driver")} · {vehiclePlate || t("En ruta", "En route")}
            {driverLocation.speed !== undefined && ` (${driverLocation.speed} km/h)`}
          </Typography>
        </Box>
      )}
    </Card>
  );
}
