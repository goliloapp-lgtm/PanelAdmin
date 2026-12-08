import React, { useState, useEffect, useMemo } from 'react';
import { getFirestore, collection, query, where, getDocs } from 'firebase/firestore';
import { firebaseApp } from '@/utils/firebase';
import { queryScopedCollection } from '@/utils/adminCheck';
import {
    Typography, Box,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Chip,
    Button,
    TableSortLabel,
    TablePagination,
    TextField,
    InputAdornment
} from '@mui/material';
import { IconSearch } from '@tabler/icons-react';
import DashboardCard from '@/app/(DashboardLayout)//components/shared/DashboardCard';
import EditPassengerModal from '../../components/dashboard/EditPassengerModal';
import { useLanguage } from '@/contexts/LanguageContext';

export interface Passenger {
    id: string;
    email: string;
    firstName: string;
    isActive: boolean;
    lastName: string;
    phone: string;
    role: string;
}

type Order = 'asc' | 'desc';

const ListOffPassengers = () => {
    const { t } = useLanguage();
    const [passengers, setPassengers] = useState<Passenger[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedPassenger, setSelectedPassenger] = useState<Passenger | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [order, setOrder] = useState<Order>('asc');
    const [orderBy, setOrderBy] = useState<keyof Passenger>('firstName');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);
    const [searchTerm, setSearchTerm] = useState('');

    const handleOpenModal = (passenger: Passenger) => {
        setSelectedPassenger(passenger);
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setSelectedPassenger(null);
        setIsModalOpen(false);
    };

    const handleRequestSort = (property: keyof Passenger) => {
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

    const fetchPassengers = async () => {
        setLoading(true);
        try {
            const usersDocs = await queryScopedCollection("users", [where("isActive", "==", false)]);

            const fetchedPassengers: Passenger[] = [];
            usersDocs.forEach((data: any) => {
                fetchedPassengers.push({
                    id: data.id,
                    email: data.email || "N/A",
                    firstName: data.firstName || "N/A",
                    isActive: data.isActive || false,
                    lastName: data.lastName || "N/A",
                    phone: data.phone || "N/A",
                    role: data.role || "N/A",
                });
            });
            setPassengers(fetchedPassengers);
        } catch (error) {
            console.error("Error fetching passengers:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPassengers();
    }, []);

    const handleUpdateList = () => {
        fetchPassengers();
    };

    const filteredPassengers = useMemo(() => {
        if (!searchTerm.trim()) return passengers;
        const lowerSearch = searchTerm.toLowerCase();
        return passengers.filter(passenger => {
            const fullName = `${passenger.firstName || ''} ${passenger.lastName || ''}`.toLowerCase();
            const email = (passenger.email || '').toLowerCase();
            return fullName.includes(lowerSearch) || email.includes(lowerSearch);
        });
    }, [passengers, searchTerm]);

    const sortedPassengers = useMemo(() => {
        const comparator = (a: Passenger, b: Passenger) => {
            const valA = a[orderBy];
            const valB = b[orderBy];
            if (typeof valA === 'string' && typeof valB === 'string') {
                if (valB.toLowerCase() < valA.toLowerCase()) {
                    return order === 'asc' ? 1 : -1;
                }
                if (valB.toLowerCase() > valA.toLowerCase()) {
                    return order === 'asc' ? -1 : 1;
                }
                return 0;
            }
            if (valB < valA) {
                return order === 'asc' ? 1 : -1;
            }
            if (valB > valA) {
                return order === 'asc' ? -1 : 1;
            }
            return 0;
        };
        return [...filteredPassengers].sort(comparator);
    }, [filteredPassengers, order, orderBy]);

    const visibleRows = useMemo(
        () =>
            sortedPassengers.slice(
                page * rowsPerPage,
                page * rowsPerPage + rowsPerPage,
            ),
        [sortedPassengers, page, rowsPerPage],
    );

    if (loading) {
        return <Typography>{t("Cargando pasajeros...", "Loading passengers...")}</Typography>;
    }


    return (
        <>
            <DashboardCard 
                title={t("Pasajeros no activos", "Inactive Passengers")}
                action={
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
                }
            >
                <Box sx={{ overflow: 'auto', width: { xs: '280px', sm: 'auto' } }}>
                    <Table
                        aria-label={t("tabla de pasajeros inactivos", "inactive passengers table")}
                        sx={{
                            whiteSpace: "nowrap",
                            mt: 2
                        }}
                    >
                        <TableHead>
                            <TableRow>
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
                                    <TableSortLabel
                                        active={orderBy === 'firstName'}
                                        direction={orderBy === 'firstName' ? order : 'asc'}
                                        onClick={() => handleRequestSort('firstName')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Nombre", "First Name")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                                <TableCell>
                                    <TableSortLabel
                                        active={orderBy === 'lastName'}
                                        direction={orderBy === 'lastName' ? order : 'asc'}
                                        onClick={() => handleRequestSort('lastName')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Apellido", "Last Name")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("Teléfono", "Phone")}
                                    </Typography>
                                </TableCell>
                                <TableCell align="right">
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("Acciones", "Actions")}
                                    </Typography>
                                </TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {visibleRows.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} align="center">
                                        <Typography variant="subtitle1" sx={{ py: 3, color: 'text.secondary' }}>
                                            {searchTerm.trim()
                                                ? t("No se encontraron pasajeros con ese criterio", "No passengers found matching that search")
                                                : t("No hay pasajeros inactivos registrados", "No inactive passengers registered")}
                                        </Typography>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                visibleRows.map((passenger) => (
                                    <TableRow key={passenger.id}>
                                        <TableCell>
                                            <Typography color="textSecondary" variant="subtitle2" fontWeight={400}>
                                                {passenger.email}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Box
                                                sx={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                }}
                                            >
                                                <Box>
                                                    <Typography variant="subtitle2" fontWeight={600}>
                                                        {passenger.firstName}
                                                    </Typography>

                                                </Box>
                                            </Box>
                                        </TableCell>
                                        <TableCell>
                                            <Typography color="textSecondary" variant="subtitle2" fontWeight={400}>
                                                {passenger.lastName}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography color="textSecondary" variant="subtitle2" fontWeight={400}>
                                                {passenger.phone}
                                            </Typography>
                                        </TableCell>
                                        <TableCell align="right">
                                            <Button variant="contained" color="primary" onClick={() => handleOpenModal(passenger)}>
                                                {t("Editar", "Edit")}
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </Box>
                <TablePagination
                    rowsPerPageOptions={[5, 10, 25]}
                    component="div"
                    count={filteredPassengers.length}
                    rowsPerPage={rowsPerPage}
                    page={page}
                    onPageChange={handleChangePage}
                    onRowsPerPageChange={handleChangeRowsPerPage}
                    labelRowsPerPage={t("Filas por página:", "Rows per page:")}
                    labelDisplayedRows={({ from, to, count }) =>
                        t(`${from}-${to} de ${count}`, `${from}-${to} of ${count}`)
                    }
                />
            </DashboardCard>
            {selectedPassenger && (
                <EditPassengerModal
                    open={isModalOpen}
                    onClose={handleCloseModal}
                    passenger={selectedPassenger}
                    onUpdate={handleUpdateList}
                />
            )}
        </>
    );
};

export default ListOffPassengers;
