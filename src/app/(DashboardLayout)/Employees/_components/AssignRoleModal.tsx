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
  Autocomplete,
} from "@mui/material";
import { assignUserRoleCallable } from "@/utils/functions";
import { getFirestore, collection, getDocs } from "firebase/firestore";
import { firebaseApp } from "@/utils/firebase";
import { queryScopedCollection } from "@/utils/adminCheck";
import { formatFriendlyError } from "@/utils/friendlyError";
import toast from "react-hot-toast";
import { useLanguage } from "@/contexts/LanguageContext";

interface AssignRoleModalProps {
  open: boolean;
  onClose: () => void;
  onUpdate: () => void;
}

interface UserOption {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  role?: string;
}

interface RoleDoc {
  id: string;
  name: string;
  description: string;
}

const AssignRoleModal: React.FC<AssignRoleModalProps> = ({
  open,
  onClose,
  onUpdate,
}) => {
  const { isEn, t } = useLanguage();
  const [users, setUsers] = useState<UserOption[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserOption | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [roles, setRoles] = useState<RoleDoc[]>([]);
  const [loading, setLoading] = useState(false);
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
      const fetchData = async () => {
        setLoading(true);
        setSelectedUser(null);
        setSelectedRoleId("");
        try {
          const db = getFirestore(firebaseApp);
          
          // 1. Fetch all roles (with fallback if restricted by firestore.rules - CF-09)
          const fetchedRoles: RoleDoc[] = [];
          const rolesMap: Record<string, boolean> = {};
          try {
            const rolesSnap = await getDocs(collection(db, "roles"));
            rolesSnap.forEach((docSnap) => {
              const data = docSnap.data();
              const roleId = docSnap.id;
              fetchedRoles.push({
                id: roleId,
                name: data.name || "N/A",
                description: data.description || "",
              });
              rolesMap[roleId] = true;
            });
          } catch {
            [
              { id: "admin", name: "admin", description: "Administrador General" },
              { id: "operaciones", name: "operaciones", description: "Operaciones y Despacho" },
              { id: "atencion_cliente", name: "atencion_cliente", description: "Atención al Cliente" },
            ].forEach((r) => {
              fetchedRoles.push(r);
              rolesMap[r.id] = true;
            });
          }
          setRoles(fetchedRoles);

          // 2. Fetch country-scoped users (CF-05)
          const usersDocs = await queryScopedCollection("users");
          const fetchedUsers: UserOption[] = [];
          
          usersDocs.forEach((data: any) => {
            const userRole = data.role || "";
            
            // Exclude users who already have an active employee role (present in rolesMap)
            const hasEmployeeRole = rolesMap[userRole] && userRole !== "passenger";
            
            if (!hasEmployeeRole) {
              fetchedUsers.push({
                id: data.id,
                email: data.email || "N/A",
                firstName: data.firstName || "N/A",
                lastName: data.lastName || "N/A",
                phone: data.phone || "N/A",
                role: userRole,
              });
            }
          });
          
          // Sort users by first name
          fetchedUsers.sort((a, b) => a.firstName.localeCompare(b.firstName));
          setUsers(fetchedUsers);
        } catch (error) {
          console.error("Error loading data for assignment:", error);
          toast.error(
            t(
              "Error al cargar los datos de asignación",
              "Error loading assignment data"
            )
          );
        } finally {
          setLoading(false);
        }
      };

      fetchData();
    }
  }, [open, t]);

  const handleAssign = async () => {
    if (!selectedUser) {
      toast.error(t("Por favor, seleccione un usuario.", "Please select a user."));
      return;
    }
    if (!selectedRoleId) {
      toast.error(t("Por favor, seleccione un rol.", "Please select a role."));
      return;
    }

    setSaving(true);
    try {
      await assignUserRoleCallable({ userId: selectedUser.id, roleId: selectedRoleId });
      toast.success(t("Rol asignado exitosamente", "Role assigned successfully"));
      onUpdate();
      onClose();
    } catch (error) {
      console.error("Error assigning role:", error);
      toast.error(
        formatFriendlyError(
          error,
          t("Ocurrió un error al asignar el rol", "An error occurred while assigning the role"),
          isEn
        )
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("Asignar Rol a un Usuario", "Assign Role to User")}</DialogTitle>
      <DialogContent>
        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4, gap: 1.5, alignItems: "center" }}>
            <CircularProgress size={24} />
            <Typography variant="body2">
              {t("Cargando usuarios y roles...", "Loading users and roles...")}
            </Typography>
          </Box>
        ) : (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 3, mt: 2 }}>
            <Autocomplete
              options={users}
              getOptionLabel={(option) =>
                `${option.firstName} ${option.lastName} (${option.email})`
              }
              value={selectedUser}
              onChange={(event, newValue) => setSelectedUser(newValue)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={t("Buscar Usuario por Nombre o Email", "Search User by Name or Email")}
                  placeholder={t("Escribe para buscar...", "Type to search...")}
                  variant="outlined"
                  fullWidth
                />
              )}
              noOptionsText={t("No se encontraron usuarios elegibles", "No eligible users found")}
            />

            {selectedUser && (
              <Box
                sx={{
                  p: 2,
                  borderRadius: 1,
                  bgcolor: "action.hover",
                  border: "1px solid",
                  borderColor: "divider",
                }}
              >
                <Typography variant="subtitle2" fontWeight={600} gutterBottom>
                  {t("Detalles del Usuario Seleccionado", "Selected User Details")}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  <strong>{t("Nombre completo:", "Full name:")}</strong> {selectedUser.firstName} {selectedUser.lastName}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  <strong>{t("Email:", "Email:")}</strong> {selectedUser.email}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  <strong>{t("Teléfono:", "Phone:")}</strong> {selectedUser.phone}
                </Typography>
                {selectedUser.role && selectedUser.role !== "" && (
                  <Typography variant="body2" color="text.secondary">
                    <strong>{t("Rol actual:", "Current role:")}</strong> {selectedUser.role}
                  </Typography>
                )}
              </Box>
            )}

            <FormControl fullWidth variant="outlined">
              <InputLabel id="assign-role-select-label">{t("Rol a Asignar", "Role to Assign")}</InputLabel>
              <Select
                labelId="assign-role-select-label"
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                label={t("Rol a Asignar", "Role to Assign")}
                disabled={!selectedUser}
              >
                {roles.map((r) => {
                  const desc = getRoleDescription(r);
                  return (
                    <MenuItem key={r.id} value={r.id}>
                      {getRoleLabel(r)} {desc ? `(${desc})` : ""}
                    </MenuItem>
                  );
                })}
              </Select>
            </FormControl>
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 2.5 }}>
        <Button onClick={onClose} disabled={saving} variant="outlined">
          {t("Cancelar", "Cancel")}
        </Button>
        <Button
          onClick={handleAssign}
          variant="contained"
          color="primary"
          disabled={saving || loading || !selectedUser || !selectedRoleId}
        >
          {saving ? t("Asignando...", "Assigning...") : t("Asignar Rol", "Assign Role")}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default AssignRoleModal;
