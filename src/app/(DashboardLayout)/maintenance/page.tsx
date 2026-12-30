'use client'

import React, { useState, useEffect } from "react";
import AuthGuard from "../components/AuthGuard";
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import {
  Box,
  Card,
  CardContent,
  Grid,
  Typography,
  Button,
  CircularProgress,
  Stack,
  Divider,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Alert,
} from "@mui/material";
import {
  runCleanupOnDemandCallable,
  cleanupRideRequestsOnlyCallable,
  cleanupInactiveDriversOnlyCallable,
  sendWelcomeEmailCallable,
  requestEmailVerificationCodeCallable,
  verifyEmailCodeCallable,
  getEmailVerificationStatusCallable,
} from "@/utils/functions";
import toast from "react-hot-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { getSessionClaims } from "@/utils/adminCheck";
import { formatFriendlyError } from "@/utils/friendlyError";

export default function MaintenancePage() {
  const { isEn, t } = useLanguage();
  // General states
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    getSessionClaims(false)
      .then((claims) => {
        if (active) setIsSuperAdmin(Boolean(claims.superAdmin));
      })
      .catch(() => {
        if (active) setIsSuperAdmin(false);
      });
    return () => {
      active = false;
    };
  }, []);
  
  // Cleanup results states
  const [cleanupResult, setCleanupResult] = useState<{
    success: boolean;
    tripsCleaned?: number;
    driversCleaned?: number;
    message: string;
  } | null>(null);

  // Email flows states
  const [welcomeEmail, setWelcomeEmail] = useState("");
  const [welcomeName, setWelcomeName] = useState("");
  const [welcomeLocale, setWelcomeLocale] = useState<"es" | "en">("es");

  const [verifyEmail, setVerifyEmail] = useState("");
  const [verifyLocale, setVerifyLocale] = useState<"es" | "en">("es");

  const [checkEmail, setCheckEmail] = useState("");
  const [checkCode, setCheckCode] = useState("");

  const [statusUserId, setStatusUserId] = useState("");
  const [verificationStatus, setVerificationStatus] = useState<{
    isVerified: boolean;
    verifiedAt?: string | null;
  } | null>(null);

  // --- CLEANUP HANDLERS ---
  const handleFullCleanup = async () => {
    if (!isSuperAdmin) {
      toast.error(
        t(
          "Esta acción requiere permisos de Super Administrador.",
          "This action requires Super Admin permissions."
        )
      );
      return;
    }
    setLoadingAction("full-cleanup");
    setCleanupResult(null);
    try {
      const res = await runCleanupOnDemandCallable();
      setCleanupResult(res.data);
      toast.success(t("Limpieza completa ejecutada con éxito", "Full cleanup completed successfully"));
    } catch (err: any) {
      console.error(err);
      toast.error(
        formatFriendlyError(
          err,
          t("Error al ejecutar limpieza completa", "Error running full cleanup"),
          isEn
        )
      );
    } finally {
      setLoadingAction(null);
    }
  };

  const handleTripsCleanup = async () => {
    if (!isSuperAdmin) {
      toast.error(
        t(
          "Esta acción requiere permisos de Super Administrador.",
          "This action requires Super Admin permissions."
        )
      );
      return;
    }
    setLoadingAction("trips-cleanup");
    setCleanupResult(null);
    try {
      const res = await cleanupRideRequestsOnlyCallable();
      setCleanupResult(res.data);
      toast.success(t("Limpieza de viajes completada", "Trips cleanup completed"));
    } catch (err: any) {
      console.error(err);
      toast.error(
        formatFriendlyError(
          err,
          t("Error al limpiar viajes", "Error cleaning up trips"),
          isEn
        )
      );
    } finally {
      setLoadingAction(null);
    }
  };

  const handleDriversCleanup = async () => {
    if (!isSuperAdmin) {
      toast.error(
        t(
          "Esta acción requiere permisos de Super Administrador.",
          "This action requires Super Admin permissions."
        )
      );
      return;
    }
    setLoadingAction("drivers-cleanup");
    setCleanupResult(null);
    try {
      const res = await cleanupInactiveDriversOnlyCallable();
      setCleanupResult(res.data);
      toast.success(t("Limpieza de conductores inactivos completada", "Inactive drivers cleanup completed"));
    } catch (err: any) {
      console.error(err);
      toast.error(
        formatFriendlyError(
          err,
          t("Error al limpiar conductores", "Error cleaning up drivers"),
          isEn
        )
      );
    } finally {
      setLoadingAction(null);
    }
  };

  // --- EMAIL FLOW HANDLERS ---
  const handleSendWelcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!welcomeEmail) return;
    setLoadingAction("welcome-email");
    try {
      const res = await sendWelcomeEmailCallable({
        displayName: welcomeName || undefined,
      });
      if (res.data.success) {
        toast.success(res.data.message || t("¡Correo de bienvenida enviado!", "Welcome email sent!"));
        setWelcomeEmail("");
        setWelcomeName("");
      } else {
        toast.error(res.data.message || t("Ocurrió un error al enviar el correo", "An error occurred while sending the email"));
      }
    } catch (err: any) {
      console.error(err);
      toast.error(`${t("Error", "Error")}: ${err.message || err}`);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleRequestVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyEmail) return;
    setLoadingAction("request-verification");
    try {
      const res = await requestEmailVerificationCodeCallable({
        email: verifyEmail,
      });
      if (res.data.success) {
        toast.success(res.data.message || t("¡Código de verificación enviado!", "Verification code sent!"));
        setCheckEmail(verifyEmail); // Prefill checking form
        setVerifyEmail("");
      } else {
        toast.error(res.data.message || t("Error al solicitar el código", "Error requesting code"));
      }
    } catch (err: any) {
      console.error(err);
      toast.error(`${t("Error", "Error")}: ${err.message || err}`);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkEmail || !checkCode) return;
    setLoadingAction("verify-code");
    try {
      const res = await verifyEmailCodeCallable({
        email: checkEmail,
        code: checkCode,
      });
      if (res.data.success) {
        toast.success(res.data.message || t("¡Código verificado y correo marcado con éxito!", "Code verified and email marked successfully!"));
        setCheckCode("");
      } else {
        toast.error(res.data.message || t("Error al verificar código", "Error verifying code"));
      }
    } catch (err: any) {
      console.error(err);
      toast.error(`${t("Error", "Error")}: ${err.message || err}`);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusUserId) return;
    setLoadingAction("check-status");
    setVerificationStatus(null);
    try {
      const res = await getEmailVerificationStatusCallable({
        userId: statusUserId,
      });
      setVerificationStatus(res.data);
      toast.success(t("Estado de verificación recuperado", "Verification status retrieved"));
    } catch (err: any) {
      console.error(err);
      toast.error(`${t("Error al recuperar estado", "Error retrieving status")}: ${err.message || err}`);
    } finally {
      setLoadingAction(null);
    }
  };

  return (
    <AuthGuard>
      <PageContainer
        title={t("Mantenimiento de Datos", "Data Maintenance")}
        description={t("Operaciones de limpieza y simulador de correos", "Cleanup operations and email simulator")}
      >
        <Box sx={{ mt: 2 }}>
          <Typography variant="h4" fontWeight="700" sx={{ mb: 1 }}>
            {t("Mantenimiento y Control", "Maintenance & Control")}
          </Typography>
          <Typography variant="body1" color="textSecondary" sx={{ mb: 4 }}>
            {t(
              "Ejecuta las Cloud Functions de limpieza para liberar espacio de ride requests antiguos y conductores inactivos, o simula y diagnostica los correos y verificaciones.",
              "Run cleanup Cloud Functions to free space from old ride requests and inactive drivers, or simulate and diagnose emails and verifications."
            )}
          </Typography>

          <Grid container spacing={3}>
            {/* Left Column: Database Cleanups */}
            <Grid size={{ xs: 12, md: 6 }}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ p: 4 }}>
                  <Typography variant="h5" fontWeight="600" sx={{ mb: 2 }}>
                    {t("Limpieza de Base de Datos", "Database Cleanup")}
                  </Typography>
                  <Typography variant="body2" color="textSecondary" sx={{ mb: 3 }}>
                    {t(
                      "Estas operaciones remueven registros obsoletos del Realtime Database y actualizan el estado de actividad de los conductores en Firestore.",
                      "These operations remove stale records from Realtime Database and update driver activity status in Firestore."
                    )}
                  </Typography>

                  {!isSuperAdmin && (
                    <Alert severity="info" sx={{ mb: 3 }}>
                      {t(
                        "Solo cuentas con permiso Super Administrador pueden ejecutar limpiezas de base de datos.",
                        "Only accounts with Super Admin permissions can run database cleanups."
                      )}
                    </Alert>
                  )}

                  <Stack spacing={2} sx={{ mb: 4 }}>
                    <Button
                      variant="contained"
                      color="primary"
                      size="large"
                      onClick={handleFullCleanup}
                      disabled={loadingAction !== null || !isSuperAdmin}
                      fullWidth
                    >
                      {loadingAction === "full-cleanup" ? (
                        <CircularProgress size={24} color="inherit" />
                      ) : (
                        t("Ejecutar Limpieza Completa (Bajo Demanda)", "Run Full Cleanup (On Demand)")
                      )}
                    </Button>

                    <Button
                      variant="outlined"
                      color="secondary"
                      size="medium"
                      onClick={handleTripsCleanup}
                      disabled={loadingAction !== null || !isSuperAdmin}
                      fullWidth
                    >
                      {loadingAction === "trips-cleanup" ? (
                        <CircularProgress size={20} color="inherit" />
                      ) : (
                        t("Limpiar Solo Ride Requests Completados", "Clean Completed Ride Requests Only")
                      )}
                    </Button>

                    <Button
                      variant="outlined"
                      color="warning"
                      size="medium"
                      onClick={handleDriversCleanup}
                      disabled={loadingAction !== null || !isSuperAdmin}
                      fullWidth
                    >
                      {loadingAction === "drivers-cleanup" ? (
                        <CircularProgress size={20} color="inherit" />
                      ) : (
                        t("Limpiar Conductores Inactivos (+ Firestore)", "Clean Inactive Drivers (+ Firestore)")
                      )}
                    </Button>
                  </Stack>

                  <Divider />

                  <Box sx={{ mt: 3 }}>
                    <Typography variant="subtitle1" fontWeight="600" sx={{ mb: 1 }}>
                      {t("Resultado de la Última Ejecución", "Last Execution Result")}
                    </Typography>
                    {cleanupResult ? (
                      <Alert severity={cleanupResult.success ? "success" : "error"} sx={{ mt: 1 }}>
                        <Typography variant="body2" fontWeight="600">
                          {cleanupResult.message}
                        </Typography>
                        {cleanupResult.success && (
                          <Box sx={{ mt: 1 }}>
                            <Typography variant="caption" display="block">
                              • {t("Solicitudes de viajes eliminadas", "Ride requests removed")}: {cleanupResult.tripsCleaned ?? 0}
                            </Typography>
                            <Typography variant="caption" display="block">
                              • {t("Conductores limpiados de RTDB y desactivados en Firestore", "Drivers cleaned from RTDB and deactivated in Firestore")}: {cleanupResult.driversCleaned ?? 0}
                            </Typography>
                          </Box>
                        )}
                      </Alert>
                    ) : (
                      <Typography variant="body2" color="textSecondary" sx={{ fontStyle: 'italic' }}>
                        {t("No se ha ejecutado ninguna limpieza en esta sesión.", "No cleanup has been run in this session.")}
                      </Typography>
                    )}
                  </Box>
                </CardContent>
              </Card>
            </Grid>

            {/* Right Column: Email Flows & Verification Simulator */}
            <Grid size={{ xs: 12, md: 6 }}>
              <Card>
                <CardContent sx={{ p: 4 }}>
                  <Typography variant="h5" fontWeight="600" sx={{ mb: 2 }}>
                    {t("Pruebas y Diagnóstico de Correos", "Email Testing & Diagnostics")}
                  </Typography>
                  <Typography variant="body2" color="textSecondary" sx={{ mb: 3 }}>
                    {t(
                      "Monitorea y prueba los flujos de correo electrónico y de verificación para usuarios (pasajeros/conductores).",
                      "Monitor and test email and verification flows for users (passengers/drivers)."
                    )}
                  </Typography>

                  {/* Welcome Email Simulator */}
                  <Typography variant="subtitle1" fontWeight="600" sx={{ mb: 1, mt: 1 }}>
                    {t("1. Simular Envío de Correo de Bienvenida", "1. Simulate Welcome Email Send")}
                  </Typography>
                  <Box component="form" onSubmit={handleSendWelcome} sx={{ display: 'flex', flexDirection: 'column', gap: 2, mb: 4 }}>
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          label={t("Correo electrónico", "Email address")}
                          size="small"
                          fullWidth
                          value={welcomeEmail}
                          onChange={(e) => setWelcomeEmail(e.target.value)}
                          required
                          type="email"
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6 }}>
                        <TextField
                          label={t("Nombre (opcional)", "Name (optional)")}
                          size="small"
                          fullWidth
                          value={welcomeName}
                          onChange={(e) => setWelcomeName(e.target.value)}
                        />
                      </Grid>
                    </Grid>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <FormControl size="small" sx={{ minWidth: 120 }}>
                        <InputLabel>{t("Idioma", "Language")}</InputLabel>
                        <Select
                          value={welcomeLocale}
                          label={t("Idioma", "Language")}
                          onChange={(e) => setWelcomeLocale(e.target.value as any)}
                        >
                          <MenuItem value="es">{t("Español", "Spanish")}</MenuItem>
                          <MenuItem value="en">{t("Inglés", "English")}</MenuItem>
                        </Select>
                      </FormControl>
                      <Button
                        type="submit"
                        variant="contained"
                        color="secondary"
                        disabled={loadingAction !== null}
                        size="medium"
                      >
                        {loadingAction === "welcome-email" ? <CircularProgress size={20} /> : t("Enviar Correo", "Send Email")}
                      </Button>
                    </Box>
                  </Box>

                  <Divider sx={{ my: 3 }} />

                  {/* Verification Code Requester */}
                  <Typography variant="subtitle1" fontWeight="600" sx={{ mb: 1 }}>
                    {t("2. Enviar Código de Verificación de Correo (15 min TTL)", "2. Send Email Verification Code (15 min TTL)")}
                  </Typography>
                  <Box component="form" onSubmit={handleRequestVerification} sx={{ display: 'flex', flexDirection: 'column', gap: 2, mb: 4 }}>
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 8 }}>
                        <TextField
                          label={t("Correo a verificar", "Email to verify")}
                          size="small"
                          fullWidth
                          value={verifyEmail}
                          onChange={(e) => setVerifyEmail(e.target.value)}
                          required
                          type="email"
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 4 }}>
                        <FormControl size="small" fullWidth>
                          <InputLabel>{t("Idioma", "Language")}</InputLabel>
                          <Select
                            value={verifyLocale}
                            label={t("Idioma", "Language")}
                            onChange={(e) => setVerifyLocale(e.target.value as any)}
                          >
                            <MenuItem value="es">{t("Español", "Spanish")}</MenuItem>
                            <MenuItem value="en">{t("Inglés", "English")}</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                    </Grid>
                    <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <Button
                        type="submit"
                        variant="contained"
                        color="primary"
                        disabled={loadingAction !== null}
                      >
                        {loadingAction === "request-verification" ? <CircularProgress size={20} /> : t("Enviar Código", "Send Code")}
                      </Button>
                    </Box>
                  </Box>

                  <Divider sx={{ my: 3 }} />

                  {/* Verification Code Tester */}
                  <Typography variant="subtitle1" fontWeight="600" sx={{ mb: 1 }}>
                    {t("3. Validar Código de Correo e Iniciar Verificación", "3. Validate Email Code & Start Verification")}
                  </Typography>
                  <Box component="form" onSubmit={handleVerifyCode} sx={{ display: 'flex', flexDirection: 'column', gap: 2, mb: 4 }}>
                    <Grid container spacing={2}>
                      <Grid size={{ xs: 12, sm: 7 }}>
                        <TextField
                          label={t("Correo electrónico", "Email address")}
                          size="small"
                          fullWidth
                          value={checkEmail}
                          onChange={(e) => setCheckEmail(e.target.value)}
                          required
                          type="email"
                        />
                      </Grid>
                      <Grid size={{ xs: 12, sm: 5 }}>
                        <TextField
                          label={t("Código de 6 dígitos", "6-digit code")}
                          size="small"
                          fullWidth
                          value={checkCode}
                          onChange={(e) => setCheckCode(e.target.value)}
                          required
                          inputProps={{ maxLength: 6 }}
                        />
                      </Grid>
                    </Grid>
                    <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <Button
                        type="submit"
                        variant="contained"
                        color="success"
                        disabled={loadingAction !== null}
                        sx={{ color: '#fff' }}
                      >
                        {loadingAction === "verify-code" ? <CircularProgress size={20} /> : t("Verificar e Iniciar", "Verify & Start")}
                      </Button>
                    </Box>
                  </Box>

                  <Divider sx={{ my: 3 }} />

                  {/* Status Checker */}
                  <Typography variant="subtitle1" fontWeight="600" sx={{ mb: 1 }}>
                    {t("4. Consultar Estado de Verificación de Correo", "4. Check Email Verification Status")}
                  </Typography>
                  <Box component="form" onSubmit={handleCheckStatus} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <Box sx={{ display: 'flex', gap: 2 }}>
                      <TextField
                        label={t("User ID (UID de Firebase)", "User ID (Firebase UID)")}
                        size="small"
                        fullWidth
                        value={statusUserId}
                        onChange={(e) => setStatusUserId(e.target.value)}
                        required
                      />
                      <Button
                        type="submit"
                        variant="outlined"
                        color="primary"
                        disabled={loadingAction !== null}
                      >
                        {loadingAction === "check-status" ? <CircularProgress size={20} /> : t("Consultar", "Check")}
                      </Button>
                    </Box>
                    {verificationStatus !== null && (
                      <Alert severity={verificationStatus.isVerified ? "success" : "warning"} sx={{ mt: 1 }}>
                        <Typography variant="body2" fontWeight="600">
                          {verificationStatus.isVerified
                            ? t("✅ El correo del usuario ya está VERIFICADO", "✅ User email is VERIFIED")
                            : t("⚠️ El correo del usuario NO está verificado", "⚠️ User email is NOT verified")}
                        </Typography>
                        {verificationStatus.isVerified && verificationStatus.verifiedAt && (
                          <Typography variant="caption" display="block" sx={{ mt: 0.5 }}>
                            {t("Fecha de verificación", "Verified at")}: {new Date(verificationStatus.verifiedAt).toLocaleString(isEn ? "en-US" : "es-SV")}
                          </Typography>
                        )}
                      </Alert>
                    )}
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        </Box>
      </PageContainer>
    </AuthGuard>
  );
}
