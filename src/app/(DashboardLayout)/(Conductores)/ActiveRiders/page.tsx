'use client';

import PageContainer from '@/app/(DashboardLayout)/components/container/PageContainer';
import ListRiders from '../_components/ListRiders';
import { useLanguage } from '@/contexts/LanguageContext';

const SamplePage = () => {
  const { t } = useLanguage();

  return (
    <PageContainer
      title={t('Conductores Verificados', 'Verified Drivers')}
      description={t('Listado de conductores verificados y activos', 'List of verified and active drivers')}
    >
      <ListRiders />
    </PageContainer>
  );
};

export default SamplePage;

