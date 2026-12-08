'use client';

import React from 'react';
import PageContainer from '@/app/(DashboardLayout)/components/container/PageContainer';
import ListEmployees from './_components/ListEmployees';
import AuthGuard from '../components/AuthGuard';
import { useAdmin } from '@/hooks/useAdmin';
import { CircularProgress, Box, Typography } from '@mui/material';
import { useLanguage } from '@/contexts/LanguageContext';

const EmployeesPage = () => {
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

  const isAdmin = roleName?.toLowerCase() === 'admin';

  return (
    <AuthGuard>
      <PageContainer
        title={t("Empleados", "Employees")}
        description={t("Administración de roles de empleados", "Employee role management")}
      >
        {isAdmin ? (
          <ListEmployees />
        ) : (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography variant="h5" color="error" gutterBottom>
              {t("Acceso Denegado", "Access Denied")}
            </Typography>
            <Typography variant="body1" color="textSecondary">
              {t(
                "Esta sección es exclusiva para administradores del sistema.",
                "This section is restricted to system administrators."
              )}
            </Typography>
          </Box>
        )}
      </PageContainer>
    </AuthGuard>
  );
};

export default EmployeesPage;
