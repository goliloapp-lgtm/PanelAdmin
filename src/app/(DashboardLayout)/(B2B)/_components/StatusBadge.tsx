"use client";

import React from "react";
import { Chip, ChipProps } from "@mui/material";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  B2BRequestStatus,
  CompanyStatus,
  DriverDocumentStatus,
} from "@/types/b2b";

interface StatusBadgeProps {
  status:
    | B2BRequestStatus
    | CompanyStatus
    | DriverDocumentStatus
    | string;
  type?: "request" | "company" | "vehicle" | "document";
}

const companyStatusMap: Record<
  CompanyStatus,
  { label: string; labelEn: string; color: ChipProps["color"] }
> = {
  active: { label: "Activa", labelEn: "Active", color: "success" },
  suspended: { label: "Suspendida", labelEn: "Suspended", color: "warning" },
  inactive: { label: "Inactiva", labelEn: "Inactive", color: "error" },
};

const requestStatusMap: Record<
  string,
  { label: string; labelEn: string; color: ChipProps["color"] }
> = {
  pending_approval: { label: "Pendiente Aprobación (S6)", labelEn: "Pending Approval (S6)", color: "warning" },
  requested: { label: "Solicitada", labelEn: "Requested", color: "warning" },
  seeking_driver: { label: "Buscando Conductor", labelEn: "Finding Driver", color: "warning" },
  confirmed: { label: "Confirmada", labelEn: "Confirmed", color: "info" },
  assigned: { label: "Conductor Asignado", labelEn: "Driver Assigned", color: "primary" },
  enRoute: { label: "En Camino al Origen", labelEn: "En Route to Pickup", color: "secondary" },
  driverArrived: { label: "Conductor en Punto", labelEn: "Driver Arrived", color: "secondary" },
  inService: { label: "En Curso (Viajando)", labelEn: "In Service (En Route)", color: "info" },
  arrived: { label: "Llegada a Destino", labelEn: "Arrived at Destination", color: "info" },
  completed: { label: "Completado", labelEn: "Completed", color: "success" },
  invoiced: { label: "Facturado", labelEn: "Invoiced", color: "success" },
  cancelled: { label: "Cancelado", labelEn: "Cancelled", color: "error" },
  rejected: { label: "Rechazado", labelEn: "Rejected", color: "error" },
};

const vehicleStatusMap: Record<
  string,
  { label: string; labelEn: string; color: ChipProps["color"] }
> = {
  active: { label: "Operativo", labelEn: "Active", color: "success" },
  maintenance: { label: "En Taller", labelEn: "Maintenance", color: "warning" },
  pendingDocs: { label: "Docs Pendientes", labelEn: "Pending Docs", color: "warning" },
  inactive: { label: "Fuera de Servicio", labelEn: "Out of Service", color: "error" },
};

const documentStatusMap: Record<
  string,
  { label: string; labelEn: string; color: ChipProps["color"] }
> = {
  inReview: { label: "En Revisión", labelEn: "Under Review", color: "warning" },
  pendingReview: { label: "En Revisión", labelEn: "Under Review", color: "warning" },
  approved: { label: "Aprobado", labelEn: "Approved", color: "success" },
  rejected: { label: "Rechazado", labelEn: "Rejected", color: "error" },
  partiallyRejected: { label: "Con Observaciones", labelEn: "With Notes", color: "error" },
  expired: { label: "Vencido", labelEn: "Expired", color: "error" },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  type = "company",
}) => {
  const { isEn } = useLanguage();

  if (type === "company" && status in companyStatusMap) {
    const config = companyStatusMap[status as CompanyStatus];
    return (
      <Chip
        label={isEn ? config.labelEn : config.label}
        color={config.color}
        size="small"
        sx={{ fontWeight: 600 }}
      />
    );
  }

  if (type === "request" && status in requestStatusMap) {
    const config = requestStatusMap[status as B2BRequestStatus];
    return (
      <Chip
        label={isEn ? config.labelEn : config.label}
        color={config.color}
        size="small"
        sx={{ fontWeight: 600 }}
      />
    );
  }

  if (type === "vehicle" && status in vehicleStatusMap) {
    const config = vehicleStatusMap[status];
    return (
      <Chip
        label={isEn ? config.labelEn : config.label}
        color={config.color}
        size="small"
        sx={{ fontWeight: 600 }}
      />
    );
  }

  if (type === "document" && status in documentStatusMap) {
    const config = documentStatusMap[status];
    return (
      <Chip
        label={isEn ? config.labelEn : config.label}
        color={config.color}
        size="small"
        sx={{ fontWeight: 600 }}
      />
    );
  }

  return (
    <Chip
      label={status}
      size="small"
      variant="outlined"
      sx={{ textTransform: "capitalize" }}
    />
  );
};

export default StatusBadge;
