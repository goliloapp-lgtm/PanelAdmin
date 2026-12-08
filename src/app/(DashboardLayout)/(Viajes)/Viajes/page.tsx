'use client';

import PageContainer from '@/app/(DashboardLayout)/components/container/PageContainer';
import ViajesTable from '../_components/ViajesTable';
import { useLanguage } from '@/contexts/LanguageContext';

const SamplePage = () => {
  const { t } = useLanguage();

  return (
    <PageContainer
      title={t("Viajes Completados", "Completed Trips")}
      description={t("Historial de viajes completados", "Completed trips history")}
    >
        <ViajesTable />
    </PageContainer>
  );
};

export default SamplePage;

