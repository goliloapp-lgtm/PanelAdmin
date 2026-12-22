'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { getFirestore, collection, query, where, onSnapshot } from 'firebase/firestore';
import { firebaseApp } from '@/utils/firebase';
import { getUser } from '@/utils/user';
import { listPlatformTripsCallable } from '@/utils/functions';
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

const ViajesTable = () => {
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
        let isMounted = true;
        // Scope historyTrips query by countryId per CF-05
        const tripsQuery = query(collection(db, 'historyTrips'), where('countryId', '==', 'sv'));

        const parseTimestamp = (rawDate: any): number => {
            if (!rawDate) return Date.now();
            if (rawDate.toDate && typeof rawDate.toDate === 'function') {
                return rawDate.toDate().getTime();
            }
            if (rawDate.seconds !== undefined) {
                return rawDate.seconds * 1000;
            }
            if (typeof rawDate === 'string') {
                const parsed = new Date(rawDate).getTime();
                return Number.isNaN(parsed) ? Date.now() : parsed;
            }
            const num = Number(rawDate);
            return Number.isFinite(num) ? num : Date.now();
        };

        const unsubscribe = onSnapshot(tripsQuery, (snapshot) => {
            setLoading(true);
            const processTrips = async () => {
                const fetchedTrips: any[] = [];
                const seenIds = new Set<string>();

                snapshot.forEach((doc) => {
                    const data = doc.data();
                    fetchedTrips.push({ id: doc.id, ...data });
                    seenIds.add(doc.id);
                    if (typeof data.tripId === 'string') seenIds.add(data.tripId);
                    if (typeof data.rideId === 'string') seenIds.add(data.rideId);
                });

                // También consultar viajes completados en `trips` (incluye B2B cerrados por admin vía platformAdvanceTrip)
                try {
                    const platformRes = await listPlatformTripsCallable({
                        countryId: 'sv',
                        status: 'completed',
                        limit: 100,
                    });
                    const platformTrips = platformRes.data?.trips || [];
                    for (const pt of platformTrips) {
                        const tid = pt.tripId || pt.id;
                        if (!tid || seenIds.has(tid)) continue;
                        seenIds.add(tid);
                        const fareAmount =
                            typeof pt.farePrice === 'number'
                                ? pt.farePrice
                                : typeof pt.totalAmount === 'number'
                                ? pt.totalAmount
                                : typeof pt.quote?.totalAmount === 'number'
                                ? pt.quote.totalAmount
                                : 0;
                        fetchedTrips.push({
                            id: tid,
                            tripId: tid,
                            rideId: tid,
                            driverId: pt.driverId || '',
                            userId: pt.userId || pt.travellerId || '',
                            passengerId: pt.userId || pt.travellerId || '',
                            passengerName: pt.passengerName || pt.customerName || '',
                            address: pt.destinationAddress || pt.destination?.address || '',
                            origin: {
                                address: pt.originAddress || pt.origin?.address || '',
                                latitude: pt.origin?.latitude || 0,
                                longitude: pt.origin?.longitude || 0,
                            },
                            originalPrice: fareAmount,
                            paymentMethod: pt.paymentMethod || (pt.companyId ? 'company_account' : 'card'),
                            paymentStatus: pt.paymentStatus || 'pending',
                            status: 'completed',
                            completedAt: pt.completedAt || pt.updatedAt || pt.requestedAt || pt.createdAt,
                            updatedAt: pt.completedAt || pt.updatedAt || pt.requestedAt || pt.createdAt,
                        });
                    }
                } catch (platformErr) {
                    console.warn("Could not merge completed platform trips:", platformErr);
                }

                // Filter for completed trips: status is 'completed' or no status at all
                const completedTrips = fetchedTrips.filter((trip) => {
                    const status = trip.status?.toLowerCase();
                    return !status || status === 'completed';
                });

                const tripsWithCustomerInfo = await Promise.all(
                    completedTrips.map(async (trip) => {
                        const userId = trip.passengerId || trip.userId;
                        const userData = userId ? await getUser(userId) : null;

                        const farePriceCents = trip.originalPrice !== undefined
                            ? Math.round(Number(trip.originalPrice) * 100)
                            : (trip.farePriceCents !== undefined ? Number(trip.farePriceCents) : 0);

                        const paymentStatus = trip.paymentStatus || (trip.paid ? 'succeeded' : 'pending');

                        return {
                            ...trip,
                            farePriceCents,
                            paymentStatus,
                            updatedAt: parseTimestamp(
                                trip.completedAt || trip.createdAt || trip.updatedAt || trip.startedAt || trip.reviewTimestamp
                            ),
                            customerName: userData?.firstName || trip.passengerName || '',
                            customerLastName: userData?.lastName || '',
                        };
                    })
                );

                if (isMounted) {
                    setTrips(tripsWithCustomerInfo);
                    setLoading(false);
                }
            };
            processTrips();
        }, (error) => {
            console.error("Error fetching trips from Firestore:", error);
            if (isMounted) setLoading(false);
        });

        // Cleanup subscription on unmount
        return () => {
            isMounted = false;
            unsubscribe();
        };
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
                title={t("Historial de Viajes Completados", "Completed Trips History")}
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
                        aria-label={t("tabla de viajes completados", "completed trips table")}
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
                                                : t("No hay viajes completados registrados.", "No completed trips recorded.")}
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
                                            {trip.paymentMethod ? (() => {
                                                const pm = trip.paymentMethod.toLowerCase();
                                                const isCash = pm === 'cash';
                                                const isCorporate = pm === 'company_account' || pm === 'corporate';
                                                return (
                                                    <Chip
                                                        label={
                                                            isCash
                                                                ? t('EFECTIVO', 'CASH')
                                                                : isCorporate
                                                                ? t('CORPORATIVO B2B', 'CORPORATE B2B')
                                                                : t('TARJETA', 'CARD')
                                                        }
                                                        color={isCash ? 'success' : isCorporate ? 'info' : 'primary'}
                                                        size="small"
                                                        sx={{
                                                            fontWeight: 600,
                                                            borderRadius: '6px',
                                                        }}
                                                    />
                                                );
                                            })() : (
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

export default ViajesTable;
