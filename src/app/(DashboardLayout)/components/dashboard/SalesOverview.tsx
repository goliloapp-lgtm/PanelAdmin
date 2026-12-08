'use client';

import React from 'react';
import { Select, MenuItem } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import DashboardCard from '@/app/(DashboardLayout)/components/shared/DashboardCard';
import dynamic from "next/dynamic";
import { useLanguage } from '@/contexts/LanguageContext';
const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });

interface SalesOverviewProps {
  series: { name: string; data: number[] }[];
  categories: string[];
}

const SalesOverview: React.FC<SalesOverviewProps> = ({ series, categories }) => {
    const { isEn, t } = useLanguage();
    // Estado para el mes seleccionado
    const [month, setMonth] = React.useState('1');

    // Maneja el cambio de mes en el menú desplegable
    const handleChange = (event: any) => {
        setMonth(event.target.value);
    };

    // Obtiene los colores del tema para el gráfico
    const theme = useTheme();
    const primary = theme.palette.primary.main;
    const secondary = theme.palette.secondary.main;

    const localizedSeries = React.useMemo(
        () =>
            series.map((item) => {
                if (item.name === 'Total Ventas ($)') {
                    return { ...item, name: t('Total Ventas ($)', 'Total Sales ($)') };
                }
                if (item.name === 'Comisión Lilo ($)') {
                    return { ...item, name: t('Comisión Lilo ($)', 'Lilo Commission ($)') };
                }
                return item;
            }),
        [series, isEn, t]
    );

    // Opciones de configuración para el gráfico de barras
    const optionscolumnchart: any = {
        chart: {
            type: 'bar',
            fontFamily: "'Plus Jakarta Sans', sans-serif;",
            foreColor: '#adb0bb',
            toolbar: { show: true },
            height: 370,
        },
        colors: [primary, secondary],
        plotOptions: {
            bar: {
                horizontal: false,
                barHeight: '60%',
                columnWidth: '42%',
                borderRadius: [6],
                borderRadiusApplication: 'end',
                borderRadiusWhenStacked: 'all',
            },
        },
        stroke: {
            show: true,
            width: 5,
            lineCap: "butt",
            colors: ["transparent"],
        },
        dataLabels: { enabled: false },
        legend: { show: true, position: 'top', horizontalAlign: 'right' },
        grid: {
            borderColor: 'rgba(0,0,0,0.1)',
            strokeDashArray: 3,
            xaxis: { lines: { show: false } },
        },
        yaxis: { tickAmount: 4 },
        xaxis: {
            categories,
            axisBorder: { show: false },
        },
        tooltip: {
            theme: 'dark',
            fillSeriesColor: false,
            y: {
                formatter: (val: number) =>
                    val !== undefined && val !== null
                        ? `$${val.toLocaleString(isEn ? 'en-US' : 'es-SV')}`
                        : '',
            },
        },
    };

    // Renderiza la tarjeta con el gráfico y el selector de mes
    return (
        <DashboardCard title={t("Vista General", "Sales Overview")} action={
            <Select
                labelId="month-dd"
                id="month-dd"
                value={month}
                size="small"
                onChange={handleChange}
            >
                <MenuItem value="1">{t("Últimos viajes", "Recent trips")}</MenuItem>
            </Select>
        }>
            <Chart
                options={optionscolumnchart}
                series={localizedSeries}
                type="bar"
                height={370} width={"100%"}
            />
        </DashboardCard>
    );
};

export default SalesOverview;
