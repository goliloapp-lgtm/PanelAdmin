'use client';

import React, { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Box,
  CircularProgress,
  Chip,
  Divider,
  Typography,
} from "@mui/material";
import { Formik, Form, Field, ErrorMessage } from "formik";
import * as Yup from "yup";
import { updateUser } from "@/utils/user";
import { Passenger } from "../../(Pasajeros)/_components/ListPassengers";
import toast from "react-hot-toast";
import DeleteConfirmationDialog from "@/app/(DashboardLayout)/components/shared/DeleteConfirmationDialog";
import {
  adminDeleteUserCallable,
  getEmailVerificationStatusCallable,
  requestEmailVerificationCodeCallable,
} from "@/utils/functions";
import { formatFriendlyError } from "@/utils/friendlyError";
import { getSessionClaims } from "@/utils/adminCheck";
import { useLanguage } from "@/contexts/LanguageContext";

interface EditPassengerModalProps {
  open: boolean;
  onClose: () => void;
  passenger: Passenger | null;
  onUpdate: () => void;
}

const EditPassengerModal: React.FC<EditPassengerModalProps> = ({
  open,
  onClose,
  passenger,
  onUpdate,
}) => {
  const { isEn, t } = useLanguage();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ isVerified: boolean; verifiedAt?: string | null } | null>(null);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);

  const validationSchema = useMemo(
    () =>
      Yup.object({
        firstName: Yup.string().required(t("El nombre es requerido", "First name is required")),
        lastName: Yup.string().required(t("El apellido es requerido", "Last name is required")),
        email: Yup.string()
          .email(t("Email inválido", "Invalid email"))
          .required(t("El email es requerido", "Email is required")),
        phone: Yup.string().required(t("El teléfono es requerido", "Phone number is required")),
      }),
    [isEn, t]
  );

  useEffect(() => {
    if (!open) return;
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
  }, [open]);

  useEffect(() => {
    if (open && passenger?.id) {
      const fetchStatus = async () => {
        setCheckingEmail(true);
        try {
          const res = await getEmailVerificationStatusCallable({ userId: passenger.id });
          setEmailStatus(res.data);
        } catch (error) {
          console.error("Error fetching email status:", error);
        } finally {
          setCheckingEmail(false);
        }
      };
      fetchStatus();
    } else {
      setEmailStatus(null);
    }
  }, [open, passenger]);

  const handleSendVerification = async () => {
    if (!passenger?.email) return;
    setSendingVerification(true);
    try {
      const res = await requestEmailVerificationCodeCallable({ email: passenger.email });
      if (res.data.success) {
        toast.success(
          t(
            "Código de verificación enviado al correo del pasajero.",
            "Verification code sent to passenger's email."
          )
        );
      } else {
        toast.error(
          t(
            "Error al enviar código de verificación.",
            "Failed to send verification code."
          )
        );
      }
    } catch (error: any) {
      console.error("Error sending verification code:", error);
      toast.error(`Error: ${error.message || error}`);
    } finally {
      setSendingVerification(false);
    }
  };

  if (!passenger) return null;

  const handleUpdate = async (values: Passenger) => {
    try {
      await updateUser(passenger.id, {
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        phone: values.phone,
      });
      toast.success(t("Cambios guardados correctamente", "Changes saved successfully"));
      onUpdate();
      onClose();
    } catch (error) {
      console.error("Error updating user:", error);
      toast.error(
        formatFriendlyError(
          error,
          t("Ocurrió un error al guardar los cambios", "An error occurred while saving changes"),
          isEn
        )
      );
    }
  };

  const handleDeleteConfirm = async () => {
    if (!isSuperAdmin) {
      toast.error(
        t(
          "Esta acción requiere permisos de Super Administrador.",
          "This action requires Super Admin permissions."
        )
      );
      return;
    }
    try {
      // Elimina cuenta de Firebase Auth + users + drivers + wallets + reactivationTokens
      await adminDeleteUserCallable({ userId: passenger.id });
      toast.success(
        t(
          "Pasajero y su cuenta de acceso fueron eliminados por completo",
          "Passenger and their access account were completely deleted"
        )
      );
      onUpdate();
      onClose();
    } catch (error) {
      console.error("Error deleting user completely:", error);
      toast.error(
        formatFriendlyError(
          error,
          t("Ocurrió un error al eliminar el pasajero", "An error occurred while deleting the passenger"),
          isEn
        )
      );
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("Editar Pasajero", "Edit Passenger")}</DialogTitle>
      <Formik
        initialValues={passenger}
        validationSchema={validationSchema}
        onSubmit={handleUpdate}
      >
        {({ errors, touched }) => (
          <Form>
            <DialogContent>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <Field
                  name="firstName"
                  as={TextField}
                  label={t("Nombre", "First Name")}
                  fullWidth
                  error={touched.firstName && !!errors.firstName}
                  helperText={<ErrorMessage name="firstName" />}
                />
                <Field
                  name="lastName"
                  as={TextField}
                  label={t("Apellido", "Last Name")}
                  fullWidth
                  error={touched.lastName && !!errors.lastName}
                  helperText={<ErrorMessage name="lastName" />}
                />
                <Field
                  name="email"
                  as={TextField}
                  label={t("Email", "Email")}
                  fullWidth
                  error={touched.email && !!errors.email}
                  helperText={<ErrorMessage name="email" />}
                />
                <Field
                  name="phone"
                  as={TextField}
                  label={t("Teléfono", "Phone")}
                  fullWidth
                  error={touched.phone && !!errors.phone}
                  helperText={<ErrorMessage name="phone" />}
                />


                <Divider sx={{ my: 1 }} />
                <Typography variant="subtitle2" fontWeight={600}>
                  {t("Estado de Correo Electrónico", "Email Verification Status")}
                </Typography>
                {checkingEmail ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <CircularProgress size={16} />
                    <Typography variant="body2" color="textSecondary">
                      {t("Consultando estado...", "Checking status...")}
                    </Typography>
                  </Box>
                ) : emailStatus ? (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <Chip
                        label={
                          emailStatus.isVerified
                            ? t("Verificado", "Verified")
                            : t("No verificado", "Unverified")
                        }
                        color={emailStatus.isVerified ? "success" : "warning"}
                        size="small"
                      />
                      {!emailStatus.isVerified && (
                        <Button
                          variant="outlined"
                          size="small"
                          onClick={handleSendVerification}
                          disabled={sendingVerification}
                        >
                          {sendingVerification
                            ? t("Enviando...", "Sending...")
                            : t("Enviar Correo de Verificación", "Send Verification Email")}
                        </Button>
                      )}
                    </Box>
                    {emailStatus.isVerified && emailStatus.verifiedAt && (
                      <Typography variant="caption" color="textSecondary">
                        {t("Verificado el:", "Verified on:")}{" "}
                        {new Date(emailStatus.verifiedAt).toLocaleString(isEn ? "en-US" : "es-SV")}
                      </Typography>
                    )}
                  </Box>
                ) : (
                  <Typography variant="body2" color="textSecondary">
                    {t("No se pudo verificar el estado", "Could not verify status")}
                  </Typography>
                )}
              </Box>
            </DialogContent>
            <DialogActions>
              <Button onClick={onClose}>{t("Cancelar", "Cancel")}</Button>
              {isSuperAdmin && (
                <Button color="error" onClick={() => setIsConfirmOpen(true)}>
                  {t("Eliminar Usuario", "Delete User")}
                </Button>
              )}
              <Button type="submit" variant="contained" color="primary">
                {t("Guardar Cambios", "Save Changes")}
              </Button>
            </DialogActions>
          </Form>
        )}
      </Formik>
      <DeleteConfirmationDialog
        open={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={handleDeleteConfirm}
        itemName={`${passenger.firstName || ''} ${passenger.lastName || ''}`.trim()}
        itemType="pasajero"
      />
    </Dialog>
  );
};

export default EditPassengerModal;
