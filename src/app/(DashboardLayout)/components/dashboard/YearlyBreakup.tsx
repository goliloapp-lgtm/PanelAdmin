'use client';

import React from "react";
import dynamic from "next/dynamic";
const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });
import { useTheme } from '@mui/material/styles';
import { Grid, Stack, Typography, Avatar } from '@mui/material';
import { IconArrowUpLeft, IconArrowDownRight } from '@tabler/icons-react';

import DashboardCard from '@/app/(DashboardLayout)/components/shared/DashboardCard';
import { useLanguage } from '@/contexts/LanguageContext';

interface YearlyBreakupProps {
  totalVentasAnual: number;
  cambioVentasAnual: number;
  series: number[];
}

const YearlyBreakup: React.FC<YearlyBreakupProps> = ({ totalVentasAnual, cambioVentasAnual, series }) => {
  const { isEn, t } = useLanguage();
  // Obtiene colores del tema
  const theme = useTheme();
  const primary = theme.palette.primary.main;
  const primarylight = '#ecf2ff';
  const successlight = theme.palette.success.light;
  const errorlight = '#fdede8';

  const isPositive = cambioVentasAnual >= 0;
  const locale = isEn ? 'en-US' : 'es-SV';

  // Opciones de la gráfica donut
  const optionscolumnchart: any = {
    chart: {
      type: 'donut',
      fontFamily: "'Plus Jakarta Sans', sans-serif;",
      foreColor: '#bbadb7ff',
      toolbar: { show: false },
      height: 155,
    },
    colors: [primary, primarylight],
    labels: [
      t('Ganancia Conductor', 'Driver Earnings'),
      t('Comisión Lilo', 'Lilo Commission'),
    ],
    plotOptions: {
      pie: {
        startAngle: 0,
        endAngle: 360,
        donut: {
          size: '75%',
          background: 'transparent',
        },
      },
    },
    tooltip: {
      theme: theme.palette.mode === 'dark' ? 'dark' : 'light',
      fillSeriesColor: false,
      y: {
        formatter: (val: number) =>
          val !== undefined && val !== null ? `$${val.toLocaleString(locale)}` : '',
      },
    },
    stroke: { show: false },
    dataLabels: { enabled: false },
    legend: { show: false },
    responsive: [
      {
        breakpoint: 991,
        options: { chart: { width: 120 } },
      },
    ],
  };

  // Renderizado
  return (
    <DashboardCard title={t("Acumulado Anual (Ventas)", "Yearly Breakup (Sales)")}>
      <Grid container spacing={3}>
        {/* Columna izquierda: datos y leyenda */}
        <Grid size={{ xs: 7, sm: 7 }}>
          <Typography variant="h3" fontWeight="700">
            ${totalVentasAnual.toLocaleString(locale)}
          </Typography>
          <Stack direction="row" spacing={1} mt={1} alignItems="center">
            <Avatar sx={{ bgcolor: isPositive ? successlight : errorlight, width: 27, height: 27 }}>
              {isPositive ? (
                <IconArrowUpLeft width={20} color="#39B69A" />
              ) : (
                <IconArrowDownRight width={20} color="#FA896B" />
              )}
            </Avatar>
            <Typography variant="subtitle2" fontWeight="600">
              {isPositive ? `+${cambioVentasAnual}%` : `${cambioVentasAnual}%`}
            </Typography>
            <Typography variant="subtitle2" color="textSecondary">
              {t("Año anterior", "Last year")}
            </Typography>
          </Stack>
          <Stack spacing={2} mt={3} direction="column">
            <Stack direction="row" spacing={1} alignItems="center">
              <Avatar sx={{ width: 9, height: 9, bgcolor: primary, svg: { display: 'none' } }}></Avatar>
              <Typography variant="subtitle2" color="textSecondary">
                {t("Cond.", "Driver")} (${series[0]?.toLocaleString(locale) || 0})
              </Typography>
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center">
              <Avatar sx={{ width: 9, height: 9, bgcolor: primarylight, svg: { display: 'none' } }}></Avatar>
              <Typography variant="subtitle2" color="textSecondary">
                Lilo (${series[1]?.toLocaleString(locale) || 0})
              </Typography>
            </Stack>
          </Stack>
        </Grid>
        {/* Columna derecha: gráfica donut */}
        <Grid size={{ xs: 5, sm: 5 }}>
          <Chart
            options={optionscolumnchart}
            series={series.length > 0 && (series[0] > 0 || series[1] > 0) ? series : [1, 1]}
            type="donut"
            height={150} width={"100%"}
          />
        </Grid>
      </Grid>
    </DashboardCard>
  );
};

export default YearlyBreakup;
