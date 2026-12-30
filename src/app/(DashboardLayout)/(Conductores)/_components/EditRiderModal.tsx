import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Box,
  FormControlLabel,
  Switch,
} from "@mui/material";
import { Formik, Form, Field, ErrorMessage } from "formik";
import * as Yup from "yup";
import { deleteRider } from "@/utils/rider";
import { updateDriver } from "@/utils/driver";
import {
  fetchDriverVehiclesForAdmin,
  syncDriverPrimaryVehicle,
} from "@/utils/driverVehicleSync";
import { updateUser } from "@/utils/user";
import { Rider } from "./ListRiders";
import toast from "react-hot-toast";
import DeleteConfirmationDialog from "@/app/(DashboardLayout)/components/shared/DeleteConfirmationDialog";
import {
  adminDeleteUserCallable,
  deactivateDriverCallable,
} from "@/utils/functions";
import { formatFriendlyError } from "@/utils/friendlyError";
import { getSessionClaims } from "@/utils/adminCheck";

import { useLanguage } from "@/contexts/LanguageContext";

interface EditRiderModalProps {
  open: boolean;
  onClose: () => void;
  rider: Rider | null;
  onUpdate: () => void;
}

const EditRiderModal: React.FC<EditRiderModalProps> = ({
  open,
  onClose,
  rider,
  onUpdate,
}) => {
  const { isEn, t } = useLanguage();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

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

  const validationSchema = React.useMemo(
    () =>
      Yup.object({
        driverName: Yup.string().required(t("El nombre es requerido", "Name is required")),
        licensePlate: Yup.string().required(t("La placa es requerida", "License plate is required")),
        phoneNumber: Yup.string().required(t("El teléfono es requerido", "Phone number is required")),
      }),
    [t]
  );

  if (!rider) return null;

  const handleUpdate = async (values: Rider & { isConductorActive?: boolean }) => {
    try {
      if (values.isConductorActive === false) {
        // If driver is deactivated, use the backend Cloud Function to clean up active session
        await deactivateDriverCallable({ driverId: rider.driverId });
      }

      // Update Firestore 'drivers' collection (persistent profile)
      await updateDriver(rider.driverId, {
        phoneNumber: values.phoneNumber,
        isConductorActive: values.isConductorActive ?? false,
      });

      // CF-31: Sincronizar placa en la colección `vehicles` para que se refleje en app_Driver y Flota
      try {
        const { primaryVehicle } = await fetchDriverVehiclesForAdmin(rider.driverId);
        await syncDriverPrimaryVehicle({
          driverId: rider.driverId,
          countryId: primaryVehicle?.countryId || "sv",
          primaryVehicle,
          plate: values.licensePlate,
          brand: values.vehicleBrand && values.vehicleBrand !== "N/A" ? values.vehicleBrand : undefined,
          model: values.vehicleModel && values.vehicleModel !== "N/A" ? values.vehicleModel : undefined,
        });
      } catch (vehErr) {
        console.warn("[EditRiderModal] Error syncing vehicle plate:", vehErr);
      }

      // 3. Update Firestore 'users' collection (first and last name) if userId is present
      if (rider.userId) {
        const nameParts = values.driverName.trim().split(/\s+/);
        const firstName = nameParts[0] || "";
        const lastName = nameParts.slice(1).join(" ");
        await updateUser(rider.userId, {
          firstName,
          lastName,
        });
      }

      toast.success(t("Cambios guardados correctamente", "Changes saved successfully"));
      onUpdate();
      onClose();
    } catch (error) {
      console.error("Error updating rider:", error);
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
      const targetUserId = rider.userId || rider.driverId;

      // Elimina cuenta de Firebase Auth + users + drivers + wallets + reactivationTokens
      await adminDeleteUserCallable({ userId: targetUserId });

      // Delete from RTDB (best-effort)
      try {
        await deleteRider(rider.driverId);
      } catch (rtdbErr) {
        console.warn("[EditRiderModal] RTDB cleanup note:", rtdbErr);
      }

      toast.success(
        t(
          "Conductor y su cuenta de acceso fueron eliminados por completo",
          "Driver and their access account were completely deleted"
        )
      );
      onUpdate();
      onClose();
    } catch (error) {
      console.error("Error deleting rider completely:", error);
      toast.error(
        formatFriendlyError(
          error,
          t(
            "Ocurrió un error al eliminar los datos del conductor",
            "An error occurred while deleting the driver data"
          ),
          isEn
        )
      );
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("Editar Conductor", "Edit Driver")}</DialogTitle>
      <Formik
        initialValues={{
          ...rider,
          isConductorActive: rider.isConductorActive ?? false
        }}
        validationSchema={validationSchema}
        onSubmit={handleUpdate}
        enableReinitialize
      >
        {({ errors, touched, values, setFieldValue }) => (
          <Form>
            <DialogContent>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 2 }}>
                <Field
                  name="driverName"
                  as={TextField}
                  label={t("Nombre del Conductor", "Driver Name")}
                  fullWidth
                  error={touched.driverName && !!errors.driverName}
                  helperText={<ErrorMessage name="driverName" />}
                />
                <Field
                  name="licensePlate"
                  as={TextField}
                  label={t("Placa del Vehículo", "Vehicle Plate")}
                  fullWidth
                  error={touched.licensePlate && !!errors.licensePlate}
                  helperText={<ErrorMessage name="licensePlate" />}
                />
                 <Field
                  name="phoneNumber"
                  as={TextField}
                  label={t("Teléfono", "Phone Number")}
                  fullWidth
                  error={touched.phoneNumber && !!errors.phoneNumber}
                  helperText={<ErrorMessage name="phoneNumber" />}
                />
                {rider.isConductorActive && (
                  <FormControlLabel
                    control={
                      <Switch
                        checked={values.isConductorActive}
                        onChange={(e) => {
                          if (!e.target.checked) {
                            setFieldValue('isConductorActive', false);
                          }
                        }}
                        disabled={!values.isConductorActive}
                        name="isConductorActive"
                      />
                    }
                    label={t("Conductor Activo", "Active Driver")}
                  />
                )}
              </Box>
            </DialogContent>
            <DialogActions>
              <Button onClick={onClose}>{t("Cancelar", "Cancel")}</Button>
              {isSuperAdmin && (
                <Button color="error" onClick={() => setIsConfirmOpen(true)}>
                  {t("Eliminar Conductor", "Delete Driver")}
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
        itemName={rider.driverName}
        itemType="conductor"
      />
    </Dialog>
  );
};

export default EditRiderModal;
