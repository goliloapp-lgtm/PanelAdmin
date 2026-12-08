'use client';

import React from "react";
import {
    Typography, Box,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Chip
} from '@mui/material';
import DashboardCard from '@/app/(DashboardLayout)//components/shared/DashboardCard';
import { useLanguage } from '@/contexts/LanguageContext';

interface DriverPerformanceItem {
  id: string;
  name: string;
  car: string;
  performance: string;
  pbg: string;
  budget: string;
}

interface ProductPerformanceProps {
  riders: DriverPerformanceItem[];
}

const ProductPerformance: React.FC<ProductPerformanceProps> = ({ riders }) => {
    const { isEn, t } = useLanguage();
    const locale = isEn ? 'en-US' : 'es-SV';

    return (
        <DashboardCard title={t("Rendimiento y Ganancias de Conductores", "Driver Performance & Earnings")}>
            <Box sx={{ overflow: 'auto', width: { xs: '280px', sm: 'auto' } }}>
                <Table
                    aria-label={t("rendimiento de conductores", "driver performance")}
                    sx={{
                        whiteSpace: "nowrap",
                        mt: 2
                    }}
                >
                    <TableHead>
                        <TableRow>
                            <TableCell>
                                <Typography variant="subtitle2" fontWeight={600}>
                                    {t("Posición", "Rank")}
                                </Typography>
                            </TableCell>
                            <TableCell>
                                <Typography variant="subtitle2" fontWeight={600}>
                                    {t("Nombre", "Name")}
                                </Typography>
                            </TableCell>
                            <TableCell>
                                <Typography variant="subtitle2" fontWeight={600}>
                                    {t("Vehículo", "Vehicle")}
                                </Typography>
                            </TableCell>
                            <TableCell>
                                <Typography variant="subtitle2" fontWeight={600}>
                                    {t("Rendimiento", "Performance")}
                                </Typography>
                            </TableCell>
                            <TableCell align="right">
                                <Typography variant="subtitle2" fontWeight={600}>
                                    {t("Generado (Conductor)", "Generated (Driver)")}
                                </Typography>
                            </TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {riders.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                                    <Typography color="textSecondary" variant="body2">
                                        {t("No hay datos de rendimiento disponibles.", "No performance data available.")}
                                    </Typography>
                                </TableCell>
                            </TableRow>
                        ) : (
                            riders.map((rider) => (
                                <TableRow key={rider.id + rider.name}>
                                    <TableCell>
                                        <Typography
                                            sx={{
                                                fontSize: "15px",
                                                fontWeight: "500",
                                            }}
                                        >
                                            {rider.id}
                                        </Typography>
                                    </TableCell>
                                    <TableCell>
                                        <Box
                                            sx={{
                                                display: "flex",
                                                alignItems: "center",
                                            }}
                                        >
                                            <Box>
                                                <Typography variant="subtitle2" fontWeight={600}>
                                                    {rider.name === "Conductor Desconocido"
                                                        ? t("Conductor Desconocido", "Unknown Driver")
                                                        : rider.name}
                                                </Typography>
                                            </Box>
                                        </Box>
                                    </TableCell>
                                    <TableCell>
                                        <Typography color="textSecondary" variant="subtitle2" fontWeight={400}>
                                            {rider.car === "Vehículo"
                                                ? t("Vehículo", "Vehicle")
                                                : rider.car}
                                        </Typography>
                                    </TableCell>
                                    <TableCell>
                                        <Chip
                                            sx={{
                                                px: "4px",
                                                backgroundColor: rider.pbg,
                                                color: "#fff",
                                            }}
                                            size="small"
                                            label={
                                                rider.performance === "High"
                                                    ? t("Alto", "High")
                                                    : rider.performance === "Medium"
                                                    ? t("Medio", "Medium")
                                                    : t("Bajo", "Low")
                                            }
                                        ></Chip>
                                    </TableCell>
                                    <TableCell align="right">
                                        <Typography variant="h6">${Number(rider.budget).toLocaleString(locale)}</Typography>
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </Box>
        </DashboardCard>
    );
};

export default ProductPerformance;
