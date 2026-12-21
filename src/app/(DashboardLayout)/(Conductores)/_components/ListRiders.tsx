import React, { useState, useEffect, useMemo } from 'react';
import { getDatabase, ref, onValue } from 'firebase/database';
import { getFirestore, doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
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
    Avatar,
    TextField,
    InputAdornment
} from '@mui/material';
import { IconSearch } from '@tabler/icons-react';
import DashboardCard from '@/app/(DashboardLayout)//components/shared/DashboardCard';
import EditRiderModal from './EditRiderModal'; 
import EditDriverModal from './EditDriverModal';
import PaymentModal from './PaymentModal';
import { Driver } from './Riders'; 
import { useLanguage } from '@/contexts/LanguageContext';

export interface Rider {
    driverId: string;
    userId?: string;
    driverName: string;
    isActive: boolean;
    lastStatusUpdate: number;
    lat: number;
    licensePlate: string;
    lng: number;
    phoneNumber: string;
    profilePhoto: string;
    seatsAvailable: number;
    status: string;
    timestamp: number;
    vehicleBrand: string;
    vehicleModel: string;
    isConductorActive?: boolean;
    hasStripeAccount?: boolean;
}

type Order = 'asc' | 'desc';

const ListRiders = () => {
    const { t } = useLanguage();
    const [verifiedDrivers, setVerifiedDrivers] = useState<Driver[]>([]);
    const [usersDict, setUsersDict] = useState<Record<string, any>>({});
    const [vehiclesDict, setVehiclesDict] = useState<Record<string, any>>({});
    const [activeRidersDict, setActiveRidersDict] = useState<Record<string, any>>({});
    const [driverAccountsDict, setDriverAccountsDict] = useState<Record<string, any>>({});
    const [loading, setLoading] = useState(true);
    const [selectedRider, setSelectedRider] = useState<Rider | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedDriverDetail, setSelectedDriverDetail] = useState<Driver | null>(null);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [selectedRiderForPayment, setSelectedRiderForPayment] = useState<Rider | null>(null);
    const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

    const handleOpenPaymentModal = (rider: Rider) => {
        setSelectedRiderForPayment(rider);
        setIsPaymentModalOpen(true);
    };

    const handleClosePaymentModal = () => {
        setSelectedRiderForPayment(null);
        setIsPaymentModalOpen(false);
    };
    const [order, setOrder] = useState<Order>('asc');
    const [orderBy, setOrderBy] = useState<keyof Rider>('driverName');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);
    const [searchTerm, setSearchTerm] = useState('');

    const handleOpenModal = (rider: Rider) => {
        setSelectedRider(rider);
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setSelectedRider(null);
        setIsModalOpen(false);
    };

    const handleRiderNameClick = async (riderId: string) => {
        setLoading(true);
        try {
            const db = getFirestore(firebaseApp);
            const docRef = doc(db, "drivers", riderId);
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                const driverData = { uid: docSnap.id, ...docSnap.data() } as Driver;
                setSelectedDriverDetail(driverData);
                setIsDetailModalOpen(true);
            } else {
                console.log("No such document!");
            }
        } catch (error) {
            console.error("Error fetching driver details:", error);
        } finally {
            setLoading(false);
        }
    };

    const handleCloseDetailModal = () => {
        setSelectedDriverDetail(null);
        setIsDetailModalOpen(false);
    };

    const handleRequestSort = (property: keyof Rider) => {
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

    const fetchFirestoreData = async () => {
        setLoading(true);
        try {
            const db = getFirestore(firebaseApp);
            // CF-37 & MIGRACION §6-bis: Consulta estricta por verificationStatus == 'verified'
            const [driverDocs, vehicleDocs] = await Promise.all([
                queryScopedCollection("drivers", [where("verificationStatus", "==", "verified")]),
                queryScopedCollection("vehicles", []).catch(() => [])
            ]);
            
            const fetchedDrivers: Driver[] = [];
            const userPromises: Promise<any>[] = [];
            const accountPromises: Promise<any>[] = [];

            driverDocs.forEach((docData: any) => {
                const driverData = { uid: docData.id, ...docData } as Driver;
                fetchedDrivers.push(driverData);
                if (driverData.userId) {
                    userPromises.push(
                        getDoc(doc(db, "users", driverData.userId)).catch(() => null)
                    );
                } else {
                    userPromises.push(Promise.resolve(null));
                }
                accountPromises.push(
                    getDoc(doc(db, "driverAccounts", docData.id)).catch(() => null)
                );
            });

            const [userSnaps, accountSnaps] = await Promise.all([
                Promise.all(userPromises),
                Promise.all(accountPromises)
            ]);

            const newUsersDict: Record<string, any> = {};
            const newAccountsDict: Record<string, any> = {};
            const newVehiclesDict: Record<string, any> = {};

            vehicleDocs.forEach((veh: any) => {
                if (veh.active === false) return;
                if (veh.driverId && (veh.isPrimary || !newVehiclesDict[veh.driverId])) {
                    newVehiclesDict[veh.driverId] = veh;
                }
            });
            
            fetchedDrivers.forEach((driver, index) => {
                const uSnap = userSnaps[index];
                if (uSnap && typeof uSnap.exists === 'function' && uSnap.exists()) {
                    newUsersDict[driver.userId] = uSnap.data();
                }

                const aSnap = accountSnaps[index];
                if (aSnap && typeof aSnap.exists === 'function' && aSnap.exists()) {
                    newAccountsDict[driver.uid] = aSnap.data();
                }
            });

            setVerifiedDrivers(fetchedDrivers);
            setUsersDict(newUsersDict);
            setVehiclesDict(newVehiclesDict);
            setDriverAccountsDict(newAccountsDict);
        } catch (error) {
            console.error("Error fetching Firestore data:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchFirestoreData();
    }, []);

    useEffect(() => {
        const db = getDatabase(firebaseApp);
        const ridersRef = ref(db, 'conductores_activos');

        const unsubscribe = onValue(ridersRef, (snapshot) => {
            const data = snapshot.val();
            if (data) {
                setActiveRidersDict(data);
            } else {
                setActiveRidersDict({});
            }
        }, (error) => {
            console.error("Error fetching riders from RTDB:", error);
        });

        // Cleanup subscription on unmount
        return () => unsubscribe();
    }, []);

    const riders: Rider[] = useMemo(() => {
        return verifiedDrivers.map(driver => {
            const activeData = activeRidersDict[driver.uid];
            const userData = usersDict[driver.userId];
            const driverName = userData ? `${userData.firstName || ''} ${userData.lastName || ''}`.trim() : t("Desconocido", "Unknown");
            const hasStripeAccount = !!driverAccountsDict[driver.uid]?.stripeAccountId;
            const veh = vehiclesDict[driver.uid];
            const vehicleBrand = veh?.brand || driver.vehicleBrand || "N/A";
            const vehicleModel = veh?.model || driver.vehicleModel || "N/A";
            const licensePlate = veh?.plate || driver.licensePlate || "N/A";

            if (activeData) {
                return {
                    ...activeData,
                    driverId: driver.uid,
                    userId: driver.userId,
                    driverName: activeData.driverName || driverName,
                    profilePhoto: activeData.profilePhoto || driver.profileImageUrl || "",
                    vehicleBrand,
                    vehicleModel,
                    licensePlate,
                    phoneNumber: activeData.phoneNumber || driver.phoneNumber || "N/A",
                    isConductorActive: driver.isConductorActive ?? false,
                    hasStripeAccount,
                } as Rider;
            } else {
                return {
                    driverId: driver.uid,
                    userId: driver.userId,
                    driverName: driverName,
                    isActive: false,
                    lastStatusUpdate: 0,
                    lat: 0,
                    lng: 0,
                    licensePlate,
                    phoneNumber: driver.phoneNumber || "N/A",
                    profilePhoto: driver.profileImageUrl || "",
                    seatsAvailable: 0,
                    status: "No disponible",
                    timestamp: 0,
                    vehicleBrand,
                    vehicleModel,
                    isConductorActive: driver.isConductorActive ?? false,
                    hasStripeAccount,
                } as Rider;
            }
        });
    }, [verifiedDrivers, usersDict, activeRidersDict, driverAccountsDict, vehiclesDict, t]);

    const filteredRiders = useMemo(() => {
        if (!searchTerm.trim()) return riders;
        const lowerSearch = searchTerm.toLowerCase();
        return riders.filter(rider => 
            rider.driverName.toLowerCase().includes(lowerSearch)
        );
    }, [riders, searchTerm]);

    const sortedRiders = useMemo(() => {
        const comparator = (a: Rider, b: Rider) => {
            // Handle numeric and string comparisons
            const valA = a[orderBy];
            const valB = b[orderBy];

            if (typeof valA === 'number' && typeof valB === 'number') {
                return order === 'asc' ? valA - valB : valB - valA;
            }
            if (typeof valA === 'boolean' && typeof valB === 'boolean') {
                return order === 'asc' 
                    ? (valA === valB ? 0 : valA ? 1 : -1)
                    : (valA === valB ? 0 : valA ? -1 : 1);
            }
            if (String(valB) < String(valA)) {
                return order === 'asc' ? 1 : -1;
            }
            if (String(valB) > String(valA)) {
                return order === 'asc' ? -1 : 1;
            }
            return 0;
        };
        return [...filteredRiders].sort(comparator);
    }, [filteredRiders, order, orderBy]);

    const visibleRows = useMemo(
        () =>
            sortedRiders.slice(
                page * rowsPerPage,
                page * rowsPerPage + rowsPerPage,
            ),
        [sortedRiders, page, rowsPerPage],
    );

    const getStatusLabel = (status: string) => {
        const normalized = (status || '').trim().toLowerCase();
        if (normalized === 'disponible' || normalized === 'available') {
            return t('Disponible', 'Available');
        }
        if (normalized === 'no disponible' || normalized === 'unavailable') {
            return t('No disponible', 'Unavailable');
        }
        if (normalized === 'ocupado' || normalized === 'busy') {
            return t('Ocupado', 'Busy');
        }
        if (normalized === 'en viaje' || normalized === 'en_viaje' || normalized === 'on trip') {
            return t('En viaje', 'On trip');
        }
        return status || t('No disponible', 'Unavailable');
    };

    if (loading) {
        return <Typography>{t("Cargando conductores...", "Loading drivers...")}</Typography>;
    }

    return (
        <>
            <DashboardCard 
                title={t("Conductores Verificados", "Verified Drivers")}
                action={
                    <TextField
                        placeholder={t("Buscar por nombre...", "Search by name...")}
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
                        aria-label={t("tabla de conductores verificados", "verified drivers table")}
                        sx={{
                            whiteSpace: "nowrap",
                            mt: 2
                        }}
                    >
                        <TableHead>
                            <TableRow>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("Foto", "Photo")}
                                    </Typography>
                                </TableCell>
                                <TableCell>
                                    <TableSortLabel
                                        active={orderBy === 'driverName'}
                                        direction={orderBy === 'driverName' ? order : 'asc'}
                                        onClick={() => handleRequestSort('driverName')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Nombre", "Name")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                                <TableCell>
                                    <TableSortLabel
                                        active={orderBy === 'vehicleBrand'}
                                        direction={orderBy === 'vehicleBrand' ? order : 'asc'}
                                        onClick={() => handleRequestSort('vehicleBrand')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Vehículo", "Vehicle")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                                <TableCell>
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("Placa", "Plate")}
                                    </Typography>
                                </TableCell>
                                <TableCell>
                                    <TableSortLabel
                                        active={orderBy === 'hasStripeAccount'}
                                        direction={orderBy === 'hasStripeAccount' ? order : 'asc'}
                                        onClick={() => handleRequestSort('hasStripeAccount')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Cuenta", "Account")}
                                        </Typography>
                                    </TableSortLabel>
                                </TableCell>
                                <TableCell>
                                    <TableSortLabel
                                        active={orderBy === 'status'}
                                        direction={orderBy === 'status' ? order : 'asc'}
                                        onClick={() => handleRequestSort('status')}
                                    >
                                        <Typography variant="subtitle2" fontWeight={600}>
                                            {t("Estado", "Status")}
                                        </Typography>
                                    </TableSortLabel>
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
                                    <TableCell colSpan={7} align="center">
                                        <Typography variant="subtitle1" sx={{ py: 3, color: 'text.secondary' }}>
                                            {searchTerm.trim()
                                                ? t("No se encontraron conductores con ese nombre", "No drivers found with that name")
                                                : t("No hay conductores verificados", "No verified drivers")}
                                        </Typography>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                visibleRows.map((rider) => (
                                    <TableRow key={rider.driverId}>
                                        <TableCell>
                                            <Avatar src={rider.profilePhoto} alt={rider.driverName} />
                                        </TableCell>
                                        <TableCell>
                                            <Typography 
                                                variant="subtitle2" 
                                                fontWeight={600}
                                                sx={{ cursor: 'pointer', textDecoration: 'underline', color: 'primary.main' }}
                                                onClick={() => handleRiderNameClick(rider.driverId)}
                                            >
                                                {rider.driverName}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography color="textSecondary" variant="subtitle2" fontWeight={400}>
                                                {rider.vehicleBrand} {rider.vehicleModel}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="subtitle2">
                                                {rider.licensePlate}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Chip
                                                color={rider.hasStripeAccount ? 'success' : 'error'}
                                                size="small"
                                                label={rider.hasStripeAccount ? t('Sí', 'Yes') : t('No', 'No')}
                                            />
                                        </TableCell>
                                        <TableCell>
                                            <Chip
                                                color={
                                                    rider.status === 'disponible' ? 'success' :
                                                    rider.status === 'No disponible' ? 'default' : 'warning'
                                                }
                                                size="small"
                                                label={getStatusLabel(rider.status)}
                                            ></Chip>
                                        </TableCell>
                                        <TableCell align="right">
                                            <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
                                                <Button variant="contained" color="primary" onClick={() => handleOpenModal(rider)}>
                                                    {t("Editar", "Edit")}
                                                </Button>
                                                <Button 
                                                    variant="contained" 
                                                    color="success" 
                                                    onClick={() => handleOpenPaymentModal(rider)}
                                                >
                                                    {t("Pagar", "Pay")}
                                                </Button>
                                            </Box>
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
                    count={filteredRiders.length}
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
            {selectedRider && (
                <EditRiderModal
                    open={isModalOpen}
                    onClose={handleCloseModal}
                    rider={selectedRider}
                    onUpdate={fetchFirestoreData}
                />
            )}
            {selectedDriverDetail && (
                <EditDriverModal
                    open={isDetailModalOpen}
                    onClose={handleCloseDetailModal}
                    driver={selectedDriverDetail}
                    onUpdate={fetchFirestoreData}
                    readOnly={true}
                />
            )}
            {selectedRiderForPayment && (
                <PaymentModal
                    open={isPaymentModalOpen}
                    onClose={handleClosePaymentModal}
                    driver={{ 
                        uid: selectedRiderForPayment.driverId, 
                        driverName: selectedRiderForPayment.driverName, 
                        phoneNumber: selectedRiderForPayment.phoneNumber,
                        stripeAccountId: driverAccountsDict[selectedRiderForPayment.driverId]?.stripeAccountId,
                        stripeEmail: driverAccountsDict[selectedRiderForPayment.driverId]?.stripeEmail,
                    }}
                    onUpdate={fetchFirestoreData}
                />
            )}
        </>
    );
};

export default ListRiders;
