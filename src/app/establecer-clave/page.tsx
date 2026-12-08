"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { verifyPasswordResetCode, confirmPasswordReset } from "firebase/auth";
import { auth } from "@/utils/firebase";
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Alert,
  CircularProgress,
  Stack,
} from "@mui/material";
import { IconLanguage } from "@tabler/icons-react";
import { useLanguage } from "@/contexts/LanguageContext";

type ErrorKey = "missing_code" | "expired_code" | "short_password" | "mismatch" | "submit_failed";

function EstablecerClaveAdminContent() {
  const { isEn, toggleLang, t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const oobCode = searchParams.get("oobCode") || "";

  const [email, setEmail] = useState("");
  const [verifying, setVerifying] = useState(true);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<ErrorKey | null>(null);
  const [rawError, setRawError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!oobCode) {
      setErrorKey("missing_code");
      setVerifying(false);
      return;
    }

    let active = true;
    verifyPasswordResetCode(auth, oobCode)
      .then((resolvedEmail) => {
        if (active) {
          setEmail(resolvedEmail);
          setVerifying(false);
        }
      })
      .catch(() => {
        if (active) {
          setErrorKey("expired_code");
          setVerifying(false);
        }
      });

    return () => {
      active = false;
    };
  }, [oobCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorKey(null);
    setRawError("");
    if (newPassword.length < 8) {
      setErrorKey("short_password");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorKey("mismatch");
      return;
    }

    setSubmitting(true);
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      setSuccess(true);
      setTimeout(() => router.push("/authentication/login"), 2000);
    } catch (err: any) {
      setErrorKey("submit_failed");
      setRawError(err?.message || "");
    } finally {
      setSubmitting(false);
    }
  };

  const errorMessage = (() => {
    switch (errorKey) {
      case "missing_code":
        return t(
          "Enlace inválido: falta el código de activación (oobCode).",
          "Invalid link: activation code (oobCode) is missing."
        );
      case "expired_code":
        return t(
          "El enlace ha expirado o ya fue utilizado.",
          "The link has expired or has already been used."
        );
      case "short_password":
        return t(
          "La contraseña debe tener al menos 8 caracteres.",
          "Password must be at least 8 characters long."
        );
      case "mismatch":
        return t("Las contraseñas no coinciden.", "Passwords do not match.");
      case "submit_failed":
        return rawError || t("No se pudo establecer la contraseña.", "Could not set the password.");
      default:
        return "";
    }
  })();

  return (
    <Box
      position="relative"
      minHeight="100vh"
      display="flex"
      alignItems="center"
      justifyContent="center"
      bgcolor="#f2f6fa"
      p={2}
    >
      <Button
        size="small"
        variant="outlined"
        startIcon={<IconLanguage size={18} />}
        onClick={toggleLang}
        sx={{
          position: "absolute",
          top: 16,
          right: 20,
          fontWeight: 700,
          borderRadius: 2,
          textTransform: "none",
          bgcolor: "background.paper",
        }}
      >
        {isEn ? "EN 🇺🇸 / ES" : "ES 🇸🇻 / EN"}
      </Button>
      <Card sx={{ maxWidth: 440, width: "100%", p: 1 }}>
        <CardContent>
          <Typography variant="h5" fontWeight={700} gutterBottom>
            {t("Establecer Contraseña · Lilo Admin", "Set Password · Lilo Admin")}
          </Typography>
          <Typography variant="body2" color="textSecondary" mb={2.5}>
            {t(
              "Configura tu contraseña de plataforma para ingresar al panel administrativo.",
              "Set up your platform password to sign in to the admin dashboard."
            )}
          </Typography>

          {verifying ? (
            <Box textAlign="center" py={4}>
              <CircularProgress size={28} />
            </Box>
          ) : success ? (
            <Alert severity="success">
              {t(
                "Contraseña establecida correctamente. Redirigiendo a inicio de sesión...",
                "Password set successfully. Redirecting to sign in..."
              )}
            </Alert>
          ) : (
            <form onSubmit={handleSubmit}>
              <Stack spacing={2}>
                {email && (
                  <Alert severity="info">
                    {t("Cuenta", "Account")}: <strong>{email}</strong>
                  </Alert>
                )}
                {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
                <TextField
                  type="password"
                  label={t("Nueva contraseña (mín. 8 caracteres)", "New password (min. 8 characters)")}
                  size="small"
                  fullWidth
                  required
                  disabled={!oobCode || submitting}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <TextField
                  type="password"
                  label={t("Confirmar contraseña", "Confirm password")}
                  size="small"
                  fullWidth
                  required
                  disabled={!oobCode || submitting}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
                <Button
                  type="submit"
                  variant="contained"
                  fullWidth
                  disabled={!oobCode || submitting}
                >
                  {submitting ? t("Guardando...", "Saving...") : t("Guardar Contraseña", "Save Password")}
                </Button>
              </Stack>
            </form>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}

export default function EstablecerClaveAdminPage() {
  return (
    <Suspense
      fallback={
        <Box
          minHeight="100vh"
          display="flex"
          alignItems="center"
          justifyContent="center"
        >
          <CircularProgress />
        </Box>
      }
    >
      <EstablecerClaveAdminContent />
    </Suspense>
  );
}
