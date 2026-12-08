'use client';

import PageContainer from '@/app/(DashboardLayout)/components/container/PageContainer';
import ViajesCanceladosTable from '../_components/ViajesCancelados';
import { useLanguage } from '@/contexts/LanguageContext';

const SamplePage = () => {
  const { t } = useLanguage();

  return (
    <PageContainer
      title={t("Viajes Cancelados", "Cancelled Trips")}
      description={t("Historial de viajes cancelados", "Cancelled trips history")}
    >
        <ViajesCanceladosTable />
    </PageContainer>
  );
};

export default SamplePage;

