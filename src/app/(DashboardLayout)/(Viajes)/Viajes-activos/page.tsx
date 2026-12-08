'use client';

import PageContainer from '@/app/(DashboardLayout)/components/container/PageContainer';
import ViajesActivos from '../_components/ViajesActivos';
import { useLanguage } from '@/contexts/LanguageContext';

const ViajesActivosPage = () => {
  const { t } = useLanguage();

  return (
    <PageContainer
      title={t("Viajes Activos", "Active Trips")}
      description={t("Viajes en curso en tiempo real", "Real-time ongoing trips")}
    >
      <ViajesActivos />
    </PageContainer>
  );
};

export default ViajesActivosPage;
