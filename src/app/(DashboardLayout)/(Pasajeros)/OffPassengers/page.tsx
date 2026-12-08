'use client';
import React from 'react';
import PageContainer from '@/app/(DashboardLayout)/components/container/PageContainer';
import ListOffPassengers from '../_components/ListOffPassengers';
import AuthGuard from '../../components/AuthGuard';
import { useAdmin } from '@/hooks/useAdmin';
import { CircularProgress, Box, Typography } from '@mui/material';
import { useLanguage } from '@/contexts/LanguageContext';

const InactivePassengersPage = () => {
  const { roleName, isLoading } = useAdmin();
  const { t } = useLanguage();

  if (isLoading) {
    return (
      <AuthGuard>
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
          <CircularProgress />
        </Box>
      </AuthGuard>
    );
  }

  const isOperaciones = roleName?.toLowerCase() === 'operaciones';

  return (
    <AuthGuard>
      <PageContainer
        title={t('Pasajeros Inactivos', 'Inactive Passengers')}
        description={t('Listado de pasajeros inactivos/de baja', 'List of inactive/deactivated passengers')}
      >
        {!isOperaciones ? (
          <ListOffPassengers />
        ) : (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography variant="h5" color="error" gutterBottom>
              {t('Acceso Denegado', 'Access Denied')}
            </Typography>
            <Typography variant="body1" color="textSecondary">
              {t('Esta sección no está disponible para su rol de usuario.', 'This section is not available for your user role.')}
            </Typography>
          </Box>
        )}
      </PageContainer>
    </AuthGuard>
  );
};

export default InactivePassengersPage;

