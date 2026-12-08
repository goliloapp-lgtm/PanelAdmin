'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { getFirestore, collection, getDocs } from 'firebase/firestore';
import { firebaseApp } from '@/utils/firebase';
import { queryScopedCollection } from '@/utils/adminCheck';
import {
    Typography, Box,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Button,
    TableSortLabel,
    TablePagination,
    Chip,
    TextField,
    InputAdornment
} from '@mui/material';
import DashboardCard from '@/app/(DashboardLayout)//components/shared/DashboardCard';
import EditEmployeeModal from './EditEmployeeModal';
import AssignRoleModal from './AssignRoleModal';
import { IconUserPlus, IconSearch } from '@tabler/icons-react';
import { useLanguage } from '@/contexts/LanguageContext';

export interface Employee {
    id: string;
    email: string;
    firstName: string;
    isActive: boolean;
    lastName: string;
    phone: string;
    roleId: string;
    roleName: string;
}

type Order = 'asc' | 'desc';

const ListEmployees = () => {
    const { isEn, t } = useLanguage();
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
    const [order, setOrder] = useState<Order>('asc');
    const [orderBy, setOrderBy] = useState<keyof Employee>('firstName');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);
    const [searchTerm, setSearchTerm] = useState('');

    const handleOpenModal = (employee: Employee) => {
        setSelectedEmployee(employee);
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setSelectedEmployee(null);
        setIsModalOpen(false);
    };

    const handleRequestSort = (property: keyof Employee) => {
        const isAsc = orderBy === property && order === 'asc';
        setOrder(isAsc ? 'desc' : 'asc');
        setOrderBy(property);
    };

    const handleChangePage = (event: unknown, newPage: number) => {
        setPage(newPage);
    };

    const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
        setRowsPerPage(parseInt(event.target.value, 10));
        setPage(0);
    };

    const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        setSearchTerm(event.target.value);
        setPage(0);
    };

    const fetchEmployees = async () => {
        setLoading(true);
        try {
            const db = getFirestore(firebaseApp);
            
            // 1. Fetch all roles to create a mapping of roleId -> roleName (with fallback - CF-09)
            const rolesMap: Record<string, string> = {
                admin: "admin",
                operaciones: "operaciones",
                atencion_cliente: "atencion_cliente",
            };
            try {
                const rolesSnapshot = await getDocs(collection(db, "roles"));
                rolesSnapshot.forEach((doc) => {
                    const data = doc.data();
                    rolesMap[doc.id] = data.name || doc.id;
                });
            } catch {
                // Non-admins use fallback role names
            }

            // 2. Fetch country-scoped users (CF-05)
            const usersDocs = await queryScopedCollection("users");
            const fetchedEmployees: Employee[] = [];

            usersDocs.forEach((data: any) => {
                const roleValue = data.role;

                // Only include users who have a role assigned
                if (roleValue && roleValue !== "" && roleValue !== "N/A" && roleValue !== "passenger") {
                    const resolvedRoleName = rolesMap[roleValue] || roleValue;
                    
                    fetchedEmployees.push({
                        id: data.id,
                        email: data.email || "N/A",
                        firstName: data.firstName || "N/A",
                        isActive: data.isActive || false,
                        lastName: data.lastName || "N/A",
                        phone: data.phone || "N/A",
                        roleId: roleValue,
                        roleName: resolvedRoleName,
                    });
                }
            });

            setEmployees(fetchedEmployees);
        } catch (error) {
            console.error("Error fetching employees:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    const handleUpdateList = () => {
        fetchEmployees();
    };

    const filteredEmployees = useMemo(() => {
        if (!searchTerm.trim()) return employees;
        const lowerSearch = searchTerm.toLowerCase();
        return employees.filter(emp => {
            const fullName = `${emp.firstName || ''} ${emp.lastName || ''}`.toLowerCase();
            return fullName.includes(lowerSearch) ||
                (emp.email && emp.email.toLowerCase().includes(lowerSearch)) ||
                (emp.phone && emp.phone.includes(lowerSearch)) ||
                (emp.roleName && emp.roleName.toLowerCase().includes(lowerSearch));
        });
    }, [employees, searchTerm]);

    const sortedEmployees = useMemo(() => {
        const comparator = (a: Employee, b: Employee) => {
            const valA = a[orderBy] || '';
            const valB = b[orderBy] || '';

            if (valB < valA) {
                return order === 'asc' ? 1 : -1;
            }
            if (valB > valA) {
                return order === 'asc' ? -1 : 1;
            }
            return 0;
        };
        return [...filteredEmployees].sort(comparator);
    }, [filteredEmployees, order, orderBy]);

    const visibleRows = useMemo(
        () =>
            sortedEmployees.slice(
                page * rowsPerPage,
                page * rowsPerPage + rowsPerPage,
            ),
        [sortedEmployees, page, rowsPerPage],
    );

    const getRoleLabel = (roleId: string, roleName: string) => {
        const key = (roleId || roleName || '').toLowerCase();
        if (key === 'admin') return 'ADMIN';
        if (key === 'operaciones') return t('OPERACIONES', 'OPERATIONS');
        if (key === 'atencion_cliente') return t('ATENCIÓN AL CLIENTE', 'CUSTOMER SUPPORT');
        return roleName.toUpperCase();
    };

    if (loading) {
        return <Typography sx={{ p: 2 }}>{t("Cargando empleados...", "Loading employees...")}</Typography>;
    }

    return (
        <>
            <DashboardCard 
                title={t("Empleados Registrados", "Registered Employees")}
                action={
                    <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                        <TextField
                            placeholder={t("Buscar por nombre o email...", "Search by name or email...")}
                            size="small"
                            value={searchTerm}
                            onChange={handleSearchChange}
                            InputProps={{
                                startAdornment: (
                                    <InputAdornment position="start">
                                        <IconSearch size="1.1rem" />
                                    </InputAdornment>
                                ),
                            }}
                            sx={{
                                width: { xs: '100%', sm: '250px' }
                            }}
                        />
                        <Button
                            variant="contained"
                            color="primary"
                            startIcon={<IconUserPlus size="1.2rem" />}
                            onClick={() => setIsAssignModalOpen(true)}
                        >
                            {t("Asignar Rol", "Assign Role")}
                        </Button>
                    </Box>
                }
            >
                <Box sx={{ overflow: 'auto', width: { xs: '280px', sm: 'auto' } }}>
                    <Table
                        aria-label={t("tabla de empleados", "employees table")}
                        sx={{
                            whiteSpace: "nowrap",
                            mt: 2
                        }}
                    >
                        <TableHead>
                            <TableRow>
                                <TableCell>
                                    <TableSortLabel
                                        active={orderBy === 'firstName'}
                                        direction={orderBy === 'firstName' ? order : 'asc'}
                                        onClick={() => handleRequestSort('firstName')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Nombre", "Name")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                                <TableCell>
                                    <TableSortLabel
                                        active={orderBy === 'email'}
                                        direction={orderBy === 'email' ? order : 'asc'}
                                        onClick={() => handleRequestSort('email')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Email", "Email")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("Teléfono", "Phone")}
                                    </Typography>
                                </TableCell>
                                <TableCell>
                                    <TableSortLabel
                                        active={orderBy === 'roleName'}
                                        direction={orderBy === 'roleName' ? order : 'asc'}
                                        onClick={() => handleRequestSort('roleName')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Rol", "Role")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("Estado", "Status")}
                                    </Typography>
                                </TableCell>
                                <TableCell align="right">
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("Acción", "Action")}
                                    </Typography>
                                </TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {visibleRows.map((employee) => (
                                <TableRow key={employee.id}>
                                    <TableCell>
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {employee.firstName} {employee.lastName}
                                        </Typography>
                                    </TableCell>
                                    <TableCell>
                                        <Typography color="textSecondary" variant="subtitle2" fontWeight={400}>
                                            {employee.email}
                                        </Typography>
                                    </TableCell>
                                    <TableCell>
                                        <Typography variant="subtitle2">
                                            {employee.phone}
                                        </Typography>
                                    </TableCell>
                                    <TableCell>
                                        <Chip
                                            label={getRoleLabel(employee.roleId, employee.roleName)}
                                            color="secondary"
                                            size="small"
                                        />
                                    </TableCell>
                                    <TableCell>
                                        <Chip
                                            label={employee.isActive ? t("ACTIVO", "ACTIVE") : t("INACTIVO", "INACTIVE")}
                                            color={employee.isActive ? "success" : "default"}
                                            size="small"
                                        />
                                    </TableCell>
                                    <TableCell align="right">
                                        <Button 
                                            variant="contained" 
                                            color="primary" 
                                            onClick={() => handleOpenModal(employee)}
                                        >
                                            {t("Editar", "Edit")}
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                            {visibleRows.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={6} align="center">
                                        <Typography sx={{ py: 3 }} color="textSecondary">
                                            {searchTerm
                                                ? t("No se encontraron empleados que coincidan con la búsqueda.", "No employees found matching your search.")
                                                : t("No hay empleados registrados en el sistema.", "No employees registered in the system.")}
                                        </Typography>
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </Box>
                <TablePagination
                    rowsPerPageOptions={[5, 10, 25]}
                    component="div"
                    count={filteredEmployees.length}
                    rowsPerPage={rowsPerPage}
                    page={page}
                    onPageChange={handleChangePage}
                    onRowsPerPageChange={handleChangeRowsPerPage}
                    labelRowsPerPage={t("Filas por página:", "Rows per page:")}
                    labelDisplayedRows={({ from, to, count }) =>
                        isEn
                            ? `${from}–${to} of ${count !== -1 ? count : `more than ${to}`}`
                            : `${from}–${to} de ${count !== -1 ? count : `más de ${to}`}`
                    }
                />
            </DashboardCard>
            <EditEmployeeModal
                open={isModalOpen}
                onClose={handleCloseModal}
                employee={selectedEmployee}
                onUpdate={handleUpdateList}
            />
            <AssignRoleModal
                open={isAssignModalOpen}
                onClose={() => setIsAssignModalOpen(false)}
                onUpdate={handleUpdateList}
            />
        </>
    );
};

export default ListEmployees;
