'use client';

import React from "react";
import DashboardCard from '@/app/(DashboardLayout)/components/shared/DashboardCard';
import {
  Timeline,
  TimelineItem,
  TimelineOppositeContent,
  TimelineSeparator,
  TimelineDot,
  TimelineConnector,
  TimelineContent,
  timelineOppositeContentClasses,
} from '@mui/lab';
import { Typography } from '@mui/material';
import { useLanguage } from '@/contexts/LanguageContext';

interface RecentTransactionsProps {
  transactions: { time: string; text: string; color: string }[];
}

const RecentTransactions: React.FC<RecentTransactionsProps> = ({ transactions }) => {
  const { isEn, t } = useLanguage();

  const localizeTxText = (text: string) => {
    if (!isEn) return text;
    const match = text.match(/^Viaje de (.+?) de \$([\d.,]+) pagado en (tarjeta|efectivo)$/);
    if (!match) return text;
    const [, passenger, amount, method] = match;
    const enPassenger = passenger === 'Pasajero' ? 'Passenger' : passenger;
    const enMethod = method === 'tarjeta' ? 'card' : 'cash';
    return `Trip by ${enPassenger} for $${amount} paid by ${enMethod}`;
  };

  return (
    <DashboardCard title={t("Viajes Recientes", "Recent Trips")}>
      {transactions.length === 0 ? (
        <Typography variant="body2" color="textSecondary" sx={{ py: 3, textAlign: 'center' }}>
          {t("No hay viajes recientes registrados.", "No recent trips recorded.")}
        </Typography>
      ) : (
        <Timeline
          className="theme-timeline"
          nonce={undefined}
          onReset={undefined}
          onResetCapture={undefined}
          sx={{
            p: 0,
            mb: '-40px',
            '& .MuiTimelineConnector-root': {
              width: '1px',
              backgroundColor: '#efefef'
            },
            [`& .${timelineOppositeContentClasses.root}`]: {
              flex: 0.5,
              paddingLeft: 0,
            },
          }}
        >
          {transactions.map((tx, idx) => (
            <TimelineItem key={idx}>
              <TimelineOppositeContent>{tx.time}</TimelineOppositeContent>
              <TimelineSeparator>
                <TimelineDot color={tx.color as any} variant="outlined" />
                {idx < transactions.length - 1 && <TimelineConnector />}
              </TimelineSeparator>
              <TimelineContent>
                <Typography variant="body2" fontWeight="500">
                  {localizeTxText(tx.text)}
                </Typography>
              </TimelineContent>
            </TimelineItem>
          ))}
        </Timeline>
      )}
    </DashboardCard>
  );
};

export default RecentTransactions;
