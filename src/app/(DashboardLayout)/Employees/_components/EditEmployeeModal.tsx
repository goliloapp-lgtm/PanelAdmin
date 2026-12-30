'use client';

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Box,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  CircularProgress,
  Typography,
} from "@mui/material";
import { assignUserRoleCallable } from "@/utils/functions";
import { Employee } from "./ListEmployees";
import { getFirestore, collection, getDocs } from "firebase/firestore";
import { firebaseApp } from "@/utils/firebase";
import { formatFriendlyError } from "@/utils/friendlyError";
import toast from "react-hot-toast";
import { useLanguage } from "@/contexts/LanguageContext";

interface EditEmployeeModalProps {
  open: boolean;
  onClose: () => void;
  employee: Employee | null;
  onUpdate: () => void;
}

interface RoleDoc {
  id: string;
  name: string;
  description: string;
}

const EditEmployeeModal: React.FC<EditEmployeeModalProps> = ({
  open,
  onClose,
  employee,
  onUpdate,
}) => {
  const { isEn, t } = useLanguage();
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [roles, setRoles] = useState<RoleDoc[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [saving, setSaving] = useState(false);

  const getRoleLabel = (r: RoleDoc) => {
    const key = (r.id || r.name || "").toLowerCase();
    if (key === "admin") return "ADMIN";
    if (key === "operaciones") return t("OPERACIONES", "OPERATIONS");
    if (key === "atencion_cliente") return t("ATENCIÓN AL CLIENTE", "CUSTOMER SUPPORT");
    return r.name.toUpperCase();
  };

  const getRoleDescription = (r: RoleDoc) => {
    const key = (r.id || r.name || "").toLowerCase();
    if (key === "admin") return t("Administrador General", "General Administrator");
    if (key === "operaciones") return t("Operaciones y Despacho", "Operations & Dispatch");
    if (key === "atencion_cliente") return t("Atención al Cliente", "Customer Support");
    return r.description;
  };

  useEffect(() => {
    if (open) {
      const fetchRoles = async () => {
        setLoadingRoles(true);
        try {
          const db = getFirestore(firebaseApp);
          const snap = await getDocs(collection(db, "roles"));
          const fetchedRoles: RoleDoc[] = [];
          snap.forEach((doc) => {
            const data = doc.data();
            fetchedRoles.push({
              id: doc.id,
              name: data.name || "N/A",
              description: data.description || "",
            });
          });
          setRoles(fetchedRoles);
        } catch (error) {
          console.error("Error fetching roles:", error);
          toast.error(t("Error al cargar roles disponibles", "Error loading available roles"));
        } finally {
          setLoadingRoles(false);
        }
      };

      fetchRoles();
      if (employee) {
        setSelectedRoleId(employee.roleId || "");
      }
    }
  }, [open, employee, t]);

  if (!employee) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      // If selectedRoleId is empty or "remove", set role field to empty string in db
      const newRoleValue = selectedRoleId === "remove" || !selectedRoleId ? "" : selectedRoleId;
      await assignUserRoleCallable({ userId: employee.id, roleId: newRoleValue });
      toast.success(t("Rol actualizado con éxito", "Role updated successfully"));
      onUpdate();
      onClose();
    } catch (error) {
      console.error("Error updating employee role:", error);
      toast.error(
        formatFriendlyError(
          error,
          t("Ocurrió un error al actualizar el rol", "An error occurred while updating the role"),
          isEn
        )
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("Gestionar Rol de Empleado", "Manage Employee Role")}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5, mt: 2 }}>
          <TextField
            label={t("Nombre", "Name")}
            value={`${employee.firstName} ${employee.lastName}`}
            InputProps={{ readOnly: true }}
            variant="filled"
            fullWidth
          />
          <TextField
            label={t("Email", "Email")}
            value={employee.email}
            InputProps={{ readOnly: true }}
            variant="filled"
            fullWidth
          />
          <TextField
            label={t("Teléfono", "Phone")}
            value={employee.phone}
            InputProps={{ readOnly: true }}
            variant="filled"
            fullWidth
          />

          <FormControl fullWidth variant="outlined">
            <InputLabel id="role-select-label">{t("Rol del Empleado", "Employee Role")}</InputLabel>
            {loadingRoles ? (
              <Box sx={{ display: "flex", alignItems: "center", p: 1.5 }}>
                <CircularProgress size={20} sx={{ mr: 1 }} />
                <Typography variant="body2">{t("Cargando roles...", "Loading roles...")}</Typography>
              </Box>
            ) : (
              <Select
                labelId="role-select-label"
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                label={t("Rol del Empleado", "Employee Role")}
              >
                <MenuItem value="remove">
                  <em>{t("Sin Rol (Remover)", "No Role (Remove)")}</em>
                </MenuItem>
                {roles.map((r) => {
                  const desc = getRoleDescription(r);
                  return (
                    <MenuItem key={r.id} value={r.id}>
                      {getRoleLabel(r)} {desc ? `(${desc})` : ""}
                    </MenuItem>
                  );
                })}
              </Select>
            )}
          </FormControl>
        </Box>
      </DialogContent>
      <DialogActions sx={{ p: 2.5 }}>
        <Button onClick={onClose} disabled={saving} variant="outlined">
          {t("Cancelar", "Cancel")}
        </Button>
        <Button
          onClick={handleSave}
          variant="contained"
          color="primary"
          disabled={saving || loadingRoles}
        >
          {saving ? t("Guardando...", "Saving...") : t("Guardar Cambios", "Save Changes")}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default EditEmployeeModal;
