'use client';

import PageContainer from '@/app/(DashboardLayout)/components/container/PageContainer';
import Riders from '../_components/Riders';
import { useLanguage } from '@/contexts/LanguageContext';

const SamplePage = () => {
  const { t } = useLanguage();

  return (
    <PageContainer
      title={t('Conductores Sin Verificar', 'Unverified Drivers')}
      description={t('Listado de conductores pendientes de verificación', 'List of drivers pending verification')}
    >
      <Riders />
    </PageContainer>
  );
};

export default SamplePage;

