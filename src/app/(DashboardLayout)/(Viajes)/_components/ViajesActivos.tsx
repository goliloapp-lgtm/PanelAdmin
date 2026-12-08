'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { ref, onValue } from 'firebase/database';
import { rtdb } from '@/utils/firebase';
import { queryScopedCollection } from '@/utils/adminCheck';
import { listPlatformTripsCallable, cancelTripCallable } from '@/utils/functions';
import {
    Typography,
    Box,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    Chip,
    Button,
    TablePagination,
    TextField,
    InputAdornment,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogContentText,
    DialogActions,
    CircularProgress,
    Alert,
    Skeleton,
} from '@mui/material';
import { IconSearch, IconX } from '@tabler/icons-react';
import DashboardCard from '@/app/(DashboardLayout)//components/shared/DashboardCard';
import toast from 'react-hot-toast';
import { formatFriendlyError } from '@/utils/friendlyError';
import { useLanguage } from '@/contexts/LanguageContext';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ActiveRide {
    id: string;
    driverId?: string;
    passengerId?: string;
    userId?: string;
    driverName?: string;
    passengerName?: string;
    paymentMethod?: string;
    farePriceCents?: number;
    originalPrice?: number;
    serviceType?: string;
    status?: string;
    createdAt?: number | string | object;
    updatedAt?: number | string | object;
    origin?: { address?: string };
    destination?: { address?: string };
    address?: string;
}

export interface ActiveRideEnriched extends ActiveRide {
    driverEmail?: string;
    passengerEmail?: string;
    displayDriverName?: string;
    displayPassengerName?: string;
    priceDisplay: string;
    startedAt: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseTimestamp(raw: any): number {
    if (!raw) return Date.now();
    if (typeof raw === 'number') return raw;
    if (raw.toDate && typeof raw.toDate === 'function') return raw.toDate().getTime();
    if (raw.seconds !== undefined) return raw.seconds * 1000;
    if (typeof raw === 'string') return new Date(raw).getTime();
    return Date.now();
}

function formatPrice(ride: ActiveRide): string {
    const cents =
        ride.farePriceCents !== undefined
            ? Number(ride.farePriceCents)
            : ride.originalPrice !== undefined
            ? Math.round(Number(ride.originalPrice) * 100)
            : 0;
    return `$${(cents / 100).toFixed(2)}`;
}

// ─── Component ────────────────────────────────────────────────────────────────

const ViajesActivos = () => {
    const { isEn, t } = useLanguage();
    const [rawRides, setRawRides] = useState<ActiveRide[]>([]);
    const [enrichedRides, setEnrichedRides] = useState<ActiveRideEnriched[]>([]);
    const [loadingRTDB, setLoadingRTDB] = useState(true);
    const [loadingEnrich, setLoadingEnrich] = useState(false);
    const [searchEmail, setSearchEmail] = useState('');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);

    // Cancel dialog state
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [selectedRide, setSelectedRide] = useState<ActiveRideEnriched | null>(null);
    const [cancelling, setCancelling] = useState(false);

    const TERMINAL_TRIP_STATUSES = useMemo(
        () => new Set(['completed', 'cancelled', 'cancelled_by_company', 'expired', 'rejected', 'invoiced']),
        []
    );
    const fetchingRef = useRef(false);

    const fetchActiveRides = useCallback(async () => {
        if (fetchingRef.current) return;
        fetchingRef.current = true;
        try {
            const res = await listPlatformTripsCallable({ countryId: 'sv', limit: 100 });
            const trips = Array.isArray(res.data?.trips) ? res.data.trips : [];
            const activeList: ActiveRide[] = trips
                .filter((t) => !TERMINAL_TRIP_STATUSES.has(String(t.status || '').trim()))
                .map((t) => ({
                    id: t.tripId,
                    status: t.status,
                    driverId: t.driverId || undefined,
                    passengerId: t.userId || t.passengerId || t.travellerId || undefined,
                    userId: t.userId || undefined,
                    driverName: t.driverName || undefined,
                    passengerName: t.passengerName || t.travellerName || undefined,
                    paymentMethod: t.paymentMethod || undefined,
                    farePriceCents:
                        typeof t.farePriceCents === 'number'
                            ? t.farePriceCents
                            : typeof t.totalAmount === 'number'
                            ? Math.round(t.totalAmount * 100)
                            : undefined,
                    originalPrice: typeof t.totalAmount === 'number' ? t.totalAmount : t.originalPrice,
                    serviceType: t.companyId ? 'B2B' : t.serviceType || 'Retail',
                    createdAt: t.requestedAt || t.createdAt,
                    updatedAt: t.updatedAt || t.requestedAt,
                    origin: t.origin || (t.originAddress ? { address: t.originAddress } : undefined),
                    destination: t.destination || (t.destinationAddress ? { address: t.destinationAddress } : undefined),
                    address: t.originAddress || t.address,
                }));
            setRawRides(activeList);
        } catch (err) {
            console.error('[ViajesActivos] Error cargando viajes activos vía listPlatformTrips:', err);
        } finally {
            fetchingRef.current = false;
            setLoadingRTDB(false);
        }
    }, [TERMINAL_TRIP_STATUSES]);

    // ── 1. Sincronización por callable oficial + señal reactiva RTDB conductores_activos ──
    useEffect(() => {
        void fetchActiveRides();

        const refreshIfVisible = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            void fetchActiveRides();
        };
        const intervalId = setInterval(refreshIfVisible, 15000);
        const onFocus = () => void fetchActiveRides();
        const onVisibility = () => {
            if (document.visibilityState === 'visible') {
                void fetchActiveRides();
            }
        };
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onVisibility);

        let lastDriverStateSig: string | null = null;
        let debounceTimer: ReturnType<typeof setTimeout> | null = null;
        const driversRef = ref(rtdb, 'conductores_activos');
        const unsubDrivers = onValue(
            driversRef,
            (snapshot) => {
                const raw = snapshot.val();
                const nextSig =
                    raw && typeof raw === 'object'
                        ? Object.entries(raw)
                              .map(([id, v]: [string, any]) => `${id}:${v?.status || ''}:${v?.currentRideId || ''}:${v?.lastStatusUpdate || ''}`)
                              .sort()
                              .join('|')
                        : '__empty__';
                if (lastDriverStateSig !== null && lastDriverStateSig !== nextSig) {
                    if (debounceTimer) clearTimeout(debounceTimer);
                    debounceTimer = setTimeout(() => {
                        void fetchActiveRides();
                    }, 300);
                }
                lastDriverStateSig = nextSig;
            },
            (err) => {
                console.warn('[ViajesActivos RTDB] Listener conductores_activos:', err);
            }
        );

        return () => {
            clearInterval(intervalId);
            if (debounceTimer) clearTimeout(debounceTimer);
            window.removeEventListener('focus', onFocus);
            document.removeEventListener('visibilitychange', onVisibility);
            unsubDrivers();
        };
    }, [fetchActiveRides]);

    // ── 2. Enrich rides with user/driver emails from Firestore ────────────────
    useEffect(() => {
        if (loadingRTDB || rawRides.length === 0) {
            setEnrichedRides([]);
            return;
        }

        const enrich = async () => {
            setLoadingEnrich(true);
            try {

                // Fetch country-scoped users and drivers once, build lookup maps (CF-05)
                const [usersDocs, driversDocs] = await Promise.all([
                    queryScopedCollection('users'),
                    queryScopedCollection('drivers'),
                ]);

                const usersMap: Record<string, any> = {};
                usersDocs.forEach((d) => { usersMap[d.id] = d; });

                const driversMap: Record<string, any> = {};
                driversDocs.forEach((d) => { driversMap[d.id] = d; });

                // Build userId → user email map from drivers collection
                // drivers documents have a 'userId' field pointing to the users collection
                const driverUserIdToEmail: Record<string, string> = {};
                driversDocs.forEach((driverData: any) => {
                    const userId = driverData.userId;
                    if (userId && usersMap[userId]?.email) {
                        driverUserIdToEmail[driverData.id] = usersMap[userId].email;
                    }
                });

                const enriched: ActiveRideEnriched[] = rawRides.map((ride) => {
                    // Passenger
                    const passengerId = ride.passengerId || ride.userId || '';
                    const passengerUser = usersMap[passengerId];
                    const passengerEmail = passengerUser?.email || '';
                    const displayPassengerName =
                        ride.passengerName ||
                        (passengerUser
                            ? `${passengerUser.firstName || ''} ${passengerUser.lastName || ''}`.trim()
                            : '');

                    // Driver
                    const driverId = ride.driverId || '';
                    const driverEmail = driverUserIdToEmail[driverId] || '';
                    const driverUserId = driversMap[driverId]?.userId || '';
                    const driverUser = usersMap[driverUserId];
                    const displayDriverName =
                        ride.driverName ||
                        (driverUser
                            ? `${driverUser.firstName || ''} ${driverUser.lastName || ''}`.trim()
                            : '');

                    return {
                        ...ride,
                        driverEmail,
                        passengerEmail,
                        displayDriverName,
                        displayPassengerName,
                        priceDisplay: formatPrice(ride),
                        startedAt: parseTimestamp(ride.createdAt || ride.updatedAt),
                    };
                });

                // Sort by startedAt descending (most recent first)
                enriched.sort((a, b) => b.startedAt - a.startedAt);
                setEnrichedRides(enriched);
            } catch (err) {
                console.error('Error enriching rides:', err);
            } finally {
                setLoadingEnrich(false);
            }
        };

        enrich();
    }, [rawRides, loadingRTDB]);

    // ── 3. Filter by email ────────────────────────────────────────────────────
    const filteredRides = useMemo(() => {
        if (!searchEmail.trim()) return enrichedRides;
        const q = searchEmail.trim().toLowerCase();
        return enrichedRides.filter(
            (r) =>
                r.driverEmail?.toLowerCase().includes(q) ||
                r.passengerEmail?.toLowerCase().includes(q)
        );
    }, [enrichedRides, searchEmail]);

    const visibleRows = useMemo(
        () => filteredRides.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
        [filteredRides, page, rowsPerPage]
    );

    // ── 4. Pagination handlers ────────────────────────────────────────────────
    const handleChangePage = (_: unknown, newPage: number) => setPage(newPage);
    const handleChangeRowsPerPage = (e: React.ChangeEvent<HTMLInputElement>) => {
        setRowsPerPage(parseInt(e.target.value, 10));
        setPage(0);
    };

    // ── 5. Cancel trip ────────────────────────────────────────────────────────
    const handleCancelClick = useCallback((ride: ActiveRideEnriched) => {
        setSelectedRide(ride);
        setConfirmOpen(true);
    }, []);

    const handleConfirmCancel = async () => {
        if (!selectedRide) return;
        setCancelling(true);
        try {
            await cancelTripCallable({
                rideId: selectedRide.id,
                reason: t(
                    'Cancelado por el administrador desde el panel de control',
                    'Cancelled by administrator from the dashboard'
                ),
            });

            toast.success(
                t(
                    `Viaje ${selectedRide.id} cancelado correctamente.`,
                    `Trip ${selectedRide.id} cancelled successfully.`
                )
            );
            setConfirmOpen(false);
            setSelectedRide(null);
            await fetchActiveRides();
        } catch (err: any) {
            console.error('Error cancelling ride:', err);
            toast.error(
                formatFriendlyError(
                    err,
                    t(
                        'No se pudo cancelar el viaje. Verifica su estado actual.',
                        'Could not cancel the trip. Please check its current status.'
                    )
                )
            );
        } finally {
            setCancelling(false);
        }
    };

    const handleCloseDialog = () => {
        if (cancelling) return;
        setConfirmOpen(false);
        setSelectedRide(null);
    };

    // ── Render ────────────────────────────────────────────────────────────────
    const isLoading = loadingRTDB || loadingEnrich;

    return (
        <>
            <DashboardCard 
                title={t("Viajes Activos", "Active Trips")}
                action={
                    <TextField
                        placeholder={t("Buscar por email...", "Search by email...")}
                        size="small"
                        value={searchEmail}
                        onChange={(e) => {
                            setSearchEmail(e.target.value);
                            setPage(0);
                        }}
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
                {/* Table */}
                <Box sx={{ overflow: 'auto', width: { xs: '280px', sm: 'auto' } }}>
                    <Table aria-label={t("viajes activos", "active trips")} sx={{ whiteSpace: 'nowrap', mt: 1 }}>
                        <TableHead>
                            <TableRow>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>{t("ID del Viaje", "Trip ID")}</Typography>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>{t("Conductor", "Driver")}</Typography>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>{t("Pasajero", "Passenger")}</Typography>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>{t("Método de Pago", "Payment Method")}</Typography>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>{t("Precio", "Price")}</Typography>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>{t("Inicio", "Started")}</Typography>
                                </TableCell>
                                <TableCell align="center">
                                    <Typography variant="subtitle2" fontWeight={600}>{t("Acción", "Action")}</Typography>
                                </TableCell>
                            </TableRow>
                        </TableHead>

                        <TableBody>
                            {isLoading ? (
                                // Skeleton rows while loading
                                Array.from({ length: 5 }).map((_, i) => (
                                    <TableRow key={i}>
                                        {Array.from({ length: 7 }).map((__, j) => (
                                            <TableCell key={j}>
                                                <Skeleton variant="text" width="80%" />
                                            </TableCell>
                                        ))}
                                    </TableRow>
                                ))
                            ) : filteredRides.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                                        <Typography color="textSecondary" variant="body2">
                                            {searchEmail
                                                ? t('No se encontraron viajes con ese email.', 'No trips found with that email.')
                                                : t('No hay viajes activos en este momento.', 'There are no active trips at this time.')}
                                        </Typography>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                visibleRows.map((ride) => (
                                    <TableRow key={ride.id} hover>
                                        <TableCell>
                                            <Typography variant="subtitle2" fontWeight={400} sx={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                {ride.id}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="subtitle2" fontWeight={500}>
                                                {ride.displayDriverName || t('Conductor desconocido', 'Unknown driver')}
                                            </Typography>
                                            {ride.driverEmail && (
                                                <Typography variant="caption" color="textSecondary">
                                                    {ride.driverEmail}
                                                </Typography>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="subtitle2" fontWeight={500}>
                                                {ride.displayPassengerName || t('Pasajero desconocido', 'Unknown passenger')}
                                            </Typography>
                                            {ride.passengerEmail && (
                                                <Typography variant="caption" color="textSecondary">
                                                    {ride.passengerEmail}
                                                </Typography>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            {ride.paymentMethod ? (
                                                <Chip
                                                    label={
                                                        ride.paymentMethod.toLowerCase() === 'cash'
                                                            ? t('EFECTIVO', 'CASH')
                                                            : t('TARJETA', 'CARD')
                                                    }
                                                    color={
                                                        ride.paymentMethod.toLowerCase() === 'cash'
                                                            ? 'success'
                                                            : 'primary'
                                                    }
                                                    size="small"
                                                    sx={{ fontWeight: 600, borderRadius: '6px' }}
                                                />
                                            ) : (
                                                <Chip
                                                    label="N/A"
                                                    variant="outlined"
                                                    size="small"
                                                    sx={{ color: 'text.secondary', borderColor: 'divider' }}
                                                />
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="subtitle2" fontWeight={600}>
                                                {ride.priceDisplay}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="subtitle2">
                                                {new Date(ride.startedAt).toLocaleString(isEn ? 'en-US' : 'es-SV')}
                                            </Typography>
                                        </TableCell>
                                        <TableCell align="center">
                                            <Button
                                                variant="contained"
                                                color="error"
                                                size="small"
                                                onClick={() => handleCancelClick(ride)}
                                                sx={{
                                                    borderRadius: '8px',
                                                    textTransform: 'none',
                                                    fontWeight: 600,
                                                    fontSize: '0.75rem',
                                                    px: 2,
                                                }}
                                            >
                                                {t("Cancelar Viaje", "Cancel Trip")}
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </Box>

                {!isLoading && filteredRides.length > 0 && (
                    <TablePagination
                        rowsPerPageOptions={[5, 10, 25]}
                        component="div"
                        count={filteredRides.length}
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
                )}
            </DashboardCard>

            {/* Confirmation Dialog */}
            <Dialog
                open={confirmOpen}
                onClose={handleCloseDialog}
                maxWidth="xs"
                fullWidth
                PaperProps={{ sx: { borderRadius: '12px' } }}
            >
                <DialogTitle sx={{ fontWeight: 700 }}>
                    {t("Confirmar Cancelación de Viaje", "Confirm Trip Cancellation")}
                </DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {isEn ? (
                            <>
                                Are you sure you want to cancel trip{' '}
                                <strong>{selectedRide?.id}</strong>?
                                <br /><br />
                                <strong>Driver:</strong> {selectedRide?.displayDriverName || 'Unknown driver'}{selectedRide?.driverEmail ? ` (${selectedRide.driverEmail})` : ''}<br />
                                <strong>Passenger:</strong> {selectedRide?.displayPassengerName || 'Unknown passenger'}{selectedRide?.passengerEmail ? ` (${selectedRide.passengerEmail})` : ''}
                                <br /><br />
                                This action cannot be undone. The trip will be moved to the cancelled trips history.
                            </>
                        ) : (
                            <>
                                ¿Estás seguro de que deseas cancelar el viaje{' '}
                                <strong>{selectedRide?.id}</strong>?
                                <br /><br />
                                <strong>Conductor:</strong> {selectedRide?.displayDriverName || 'Conductor desconocido'}{selectedRide?.driverEmail ? ` (${selectedRide.driverEmail})` : ''}<br />
                                <strong>Pasajero:</strong> {selectedRide?.displayPassengerName || 'Pasajero desconocido'}{selectedRide?.passengerEmail ? ` (${selectedRide.passengerEmail})` : ''}
                                <br /><br />
                                Esta acción no se puede deshacer. El viaje pasará al historial de viajes cancelados.
                            </>
                        )}
                    </DialogContentText>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
                    <Button
                        onClick={handleCloseDialog}
                        disabled={cancelling}
                        variant="outlined"
                        sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600 }}
                    >
                        {t("Volver", "Back")}
                    </Button>
                    <Button
                        onClick={handleConfirmCancel}
                        disabled={cancelling}
                        variant="contained"
                        color="error"
                        sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 600, minWidth: 120 }}
                    >
                        {cancelling ? (
                            <CircularProgress size={18} color="inherit" />
                        ) : (
                            t('Cancelar Viaje', 'Cancel Trip')
                        )}
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    );
};

export default ViajesActivos;
