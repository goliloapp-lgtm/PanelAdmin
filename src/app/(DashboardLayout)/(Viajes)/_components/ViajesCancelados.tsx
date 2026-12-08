'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { getFirestore, collection, query, where, onSnapshot } from 'firebase/firestore';
import { firebaseApp } from '@/utils/firebase';
import { getUser } from '@/utils/user';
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
    Avatar,
    TextField,
    InputAdornment
} from '@mui/material';
import { IconSearch } from '@tabler/icons-react';
import DashboardCard from '@/app/(DashboardLayout)//components/shared/DashboardCard';
import { useLanguage } from '@/contexts/LanguageContext';

export interface Trip {
    address: string;
    latitude: number;
    longitude: number;
    driverId: string;
    etaMinutes: number;
    farePriceCents: number;
    id: string;
    origin: {
        address: string;
        latitude: number;
        longitude: number;
    };
    paymentIntentId: string;
    paymentMethod: string;
    paymentStatus: string;
    serviceType: string;
    status: string;
    updatedAt: number;
    userId: string;
}

export interface TripWithCustomerInfo extends Trip {
    customerName?: string;
    customerLastName?: string;
}

type Order = 'asc' | 'desc';

const ViajesCanceladosTable = () => {
    const { isEn, t } = useLanguage();
    const [trips, setTrips] = useState<TripWithCustomerInfo[]>([]);
    const [loading, setLoading] = useState(true);
    const [order, setOrder] = useState<Order>('desc');
    const [orderBy, setOrderBy] = useState<keyof Trip>('updatedAt');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);
    const [searchTerm, setSearchTerm] = useState('');

    const handleRequestSort = (property: keyof Trip) => {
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

    useEffect(() => {
        const db = getFirestore(firebaseApp);
        // Scope historyTrips query by countryId per CF-05
        const tripsQuery = query(collection(db, 'historyTrips'), where('countryId', '==', 'sv'));

        const unsubscribe = onSnapshot(tripsQuery, (snapshot) => {
            setLoading(true);
            const processTrips = async () => {
                const fetchedTrips: any[] = [];
                snapshot.forEach((doc) => {
                    fetchedTrips.push({ id: doc.id, ...doc.data() });
                });

                // Filter for cancelled trips: status is 'cancelled' or 'canceled'
                const cancelledTrips = fetchedTrips.filter((trip) => {
                    const status = trip.status?.toLowerCase();
                    return status === 'cancelled' || status === 'canceled';
                });

                const tripsWithCustomerInfo = await Promise.all(
                    cancelledTrips.map(async (trip) => {
                        const userId = trip.passengerId || trip.userId;
                        const userData = userId ? await getUser(userId) : null;
                        
                        const farePriceCents = trip.originalPrice !== undefined 
                            ? Math.round(Number(trip.originalPrice) * 100) 
                            : (trip.farePriceCents !== undefined ? Number(trip.farePriceCents) : 0);

                        const paymentStatus = trip.paymentStatus || (trip.paid ? 'succeeded' : 'pending');

                        const getTimestamp = (t: any) => {
                            const rawDate = t.createdAt || t.updatedAt || t.completedAt || t.startedAt || t.reviewTimestamp;
                            if (!rawDate) return Date.now();
                            if (rawDate.toDate && typeof rawDate.toDate === 'function') {
                                return rawDate.toDate().getTime();
                            }
                            if (rawDate.seconds !== undefined) {
                                return rawDate.seconds * 1000;
                            }
                            if (typeof rawDate === 'string') {
                                return new Date(rawDate).getTime();
                            }
                            return Number(rawDate);
                        };

                        return {
                            ...trip,
                            farePriceCents,
                            paymentStatus,
                            updatedAt: getTimestamp(trip),
                            customerName: userData?.firstName || trip.passengerName || '',
                            customerLastName: userData?.lastName || '',
                        };
                    })
                );

                console.log("Filtered cancelled trips from Firestore:", tripsWithCustomerInfo);
                setTrips(tripsWithCustomerInfo);
                setLoading(false);
            };
            processTrips();
        }, (error) => {
            console.error("Error fetching trips from Firestore:", error);
            setLoading(false);
        });

        // Cleanup subscription on unmount
        return () => unsubscribe();
    }, []);

    const filteredTrips = useMemo(() => {
        if (!searchTerm.trim()) return trips;
        const lowerSearch = searchTerm.toLowerCase();
        return trips.filter(trip => {
            const customerFullName = `${trip.customerName || ''} ${trip.customerLastName || ''}`.toLowerCase();
            return trip.id.toLowerCase().includes(lowerSearch) ||
                customerFullName.includes(lowerSearch) ||
                (trip.paymentMethod && trip.paymentMethod.toLowerCase().includes(lowerSearch));
        });
    }, [trips, searchTerm]);

    const sortedTrips = useMemo(() => {
        const comparator = (a: Trip, b: Trip) => {
            const valA = a[orderBy];
            const valB = b[orderBy];

            if (typeof valA === 'number' && typeof valB === 'number') {
                return order === 'asc' ? valA - valB : valB - valA;
            }
            if (String(valB) < String(valA)) {
                return order === 'asc' ? 1 : -1;
            }
            if (String(valB) > String(valA)) {
                return order === 'asc' ? -1 : 1;
            }
            return 0;
        };
        return [...filteredTrips].sort(comparator);
    }, [filteredTrips, order, orderBy]);

    const visibleRows = useMemo(
        () =>
            sortedTrips.slice(
                page * rowsPerPage,
                page * rowsPerPage + rowsPerPage,
            ),
        [sortedTrips, page, rowsPerPage],
    );

    if (loading) {
        return <Typography>{t("Cargando viajes...", "Loading trips...")}</Typography>;
    }

    return (
        <>
            <DashboardCard 
                title={t("Historial de Viajes Cancelados", "Cancelled Trips History")}
                action={
                    <TextField
                        placeholder={t("Buscar por ID o cliente...", "Search by ID or client...")}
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
                        aria-label={t("tabla de viajes cancelados", "cancelled trips table")}
                        sx={{
                            whiteSpace: "nowrap",
                            mt: 2
                        }}
                    >
                        <TableHead>
                            <TableRow>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("ID del Viaje", "Trip ID")}
                                    </Typography>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("Cliente", "Client")}
                                    </Typography>
                                </TableCell>
                                <TableCell>
                                     <TableSortLabel
                                        active={orderBy === 'farePriceCents'}
                                        direction={orderBy === 'farePriceCents' ? order : 'asc'}
                                        onClick={() => handleRequestSort('farePriceCents')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Precio", "Price")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                                <TableCell>
                                     <Typography variant="subtitle2" fontWeight={600}>
                                         {t("Método de Pago", "Payment Method")}
                                     </Typography>
                                 </TableCell>
                                <TableCell>
                                    <TableSortLabel
                                        active={orderBy === 'updatedAt'}
                                        direction={orderBy === 'updatedAt' ? order : 'asc'}
                                        onClick={() => handleRequestSort('updatedAt')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Fecha", "Date")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {visibleRows.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                                        <Typography color="textSecondary" variant="body2">
                                            {searchTerm
                                                ? t("No se encontraron viajes que coincidan con la búsqueda.", "No trips found matching your search.")
                                                : t("No hay viajes cancelados registrados.", "No cancelled trips recorded.")}
                                        </Typography>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                visibleRows.map((trip) => (
                                    <TableRow key={trip.id}>
                                        <TableCell>
                                            <Typography variant="subtitle2" fontWeight={400}>
                                                {trip.id}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography color="textSecondary" variant="subtitle2" fontWeight={400}>
                                                {trip.customerName
                                                    ? `${trip.customerName} ${trip.customerLastName || ''}`.trim()
                                                    : t("Pasajero", "Passenger")}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="subtitle2" fontWeight={600}>
                                                ${(trip.farePriceCents / 100).toFixed(2)}
                                            </Typography>
                                        </TableCell>
                                         <TableCell>
                                             {trip.paymentMethod ? (
                                                 <Chip
                                                     label={trip.paymentMethod.toLowerCase() === 'cash' ? t('EFECTIVO', 'CASH') : t('TARJETA', 'CARD')}
                                                     color={trip.paymentMethod.toLowerCase() === 'cash' ? 'success' : 'primary'}
                                                     size="small"
                                                     sx={{
                                                         fontWeight: 600,
                                                         borderRadius: '6px',
                                                     }}
                                                 />
                                             ) : (
                                                 <Chip
                                                     label="N/A"
                                                     variant="outlined"
                                                     size="small"
                                                     sx={{
                                                         color: 'text.secondary',
                                                         borderColor: 'divider',
                                                     }}
                                                 />
                                             )}
                                         </TableCell>
                                         <TableCell>
                                            <Typography variant="subtitle2">
                                                {new Date(trip.updatedAt).toLocaleString(isEn ? 'en-US' : 'es-SV')}
                                            </Typography>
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
                    count={filteredTrips.length}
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
        </>
    );
};

export default ViajesCanceladosTable;
