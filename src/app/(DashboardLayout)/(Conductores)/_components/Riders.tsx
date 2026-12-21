import React, { useState, useEffect, useMemo } from 'react';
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
import EditDriverModal from './EditDriverModal';
import { useLanguage } from '@/contexts/LanguageContext';

export interface Driver {
    uid: string;
    criminalRecordImageUrl: string;
    dniImageUrl: string;
    dniNumber: string;
    isConductor: boolean;
    isConductorActive: boolean;
    isUserVerified?: boolean;
    verificationStatus?: 'pending' | 'verified' | 'rejected';
    verifiedBy?: string;
    verificationUpdatedAt?: string;
    rejectionReason?: string;
    licenseImageUrl: string;
    licenseNumber: string;
    licensePlate: string;
    pendingVerified: boolean;
    phoneNumber: string;
    phoneVerified: boolean;
    profileImageUrl: string;
    updatedAt: any; // Using 'any' for Firestore Timestamp for simplicity
    userId: string;
    vehicleBrand: string;
    vehicleModel: string;
    insuranceCardImageUrl?: string;
    vehicleRegistrationImageUrl?: string;
    countryId?: string;
}

type Order = 'asc' | 'desc';

const Riders = () => {
    const { t } = useLanguage();
    const [drivers, setDrivers] = useState<Driver[]>([]);
    const [usersDict, setUsersDict] = useState<Record<string, any>>({});
    const [loading, setLoading] = useState(true);
    const [selectedDriver, setSelectedDriver] = useState<Driver | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [order, setOrder] = useState<'asc' | 'desc'>('asc');
    const [orderBy, setOrderBy] = useState<string>('fullName');
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);
    const [searchTerm, setSearchTerm] = useState('');

    const handleOpenModal = (driver: Driver) => {
        setSelectedDriver(driver);
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setSelectedDriver(null);
        setIsModalOpen(false);
    };

    const handleRequestSort = (property: string) => {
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

    const [vehiclesDict, setVehiclesDict] = useState<Record<string, any>>({});
    const fetchDrivers = async () => {
        setLoading(true);
        try {
            const db = getFirestore(firebaseApp);
            // CF-37 & MIGRACION §6-bis: Consulta estricta por verificationStatus == 'pending'
            const [driverDocs, vehicleDocs] = await Promise.all([
                queryScopedCollection("drivers", [where("verificationStatus", "==", "pending")]),
                queryScopedCollection("vehicles", []).catch(() => [])
            ]);

            const fetchedDrivers: Driver[] = [];
            const userPromises: Promise<any>[] = [];

            driverDocs.forEach((d: any) => {
                const driverData = { uid: d.id, ...d } as Driver;
                fetchedDrivers.push(driverData);
                if (driverData.userId) {
                    userPromises.push(
                        getDoc(doc(db, "users", driverData.userId)).catch(() => null)
                    );
                } else {
                    userPromises.push(Promise.resolve(null));
                }
            });

            const userSnaps = await Promise.all(userPromises);
            const newUsersDict: Record<string, any> = {};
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
            });

            setDrivers(fetchedDrivers);
            setUsersDict(newUsersDict);
            setVehiclesDict(newVehiclesDict);
        } catch (error) {
            console.error("Error fetching drivers:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchDrivers();
    }, []);

    const handleUpdateList = () => {
        fetchDrivers();
    };

    const ridersWithNames = useMemo(() => {
        return drivers.map(driver => {
            const userData = usersDict[driver.userId];
            const veh = vehiclesDict[driver.uid];
            return {
                ...driver,
                vehicleBrand: veh?.brand || driver.vehicleBrand || "",
                vehicleModel: veh?.model || driver.vehicleModel || "",
                licensePlate: veh?.plate || driver.licensePlate || "",
                firstName: userData?.firstName || t("Cargando...", "Loading..."),
                lastName: userData?.lastName || "",
                fullName: `${userData?.firstName || ""} ${userData?.lastName || ""}`.trim() || t("Cargando...", "Loading...")
            };
        });
    }, [drivers, usersDict, vehiclesDict, t]);

    const filteredDrivers = useMemo(() => {
        if (!searchTerm.trim()) return ridersWithNames;
        const lowerSearch = searchTerm.toLowerCase();
        return ridersWithNames.filter(driver => 
            driver.fullName.toLowerCase().includes(lowerSearch) ||
            (driver.phoneNumber && driver.phoneNumber.includes(lowerSearch)) ||
            (driver.licensePlate && driver.licensePlate.toLowerCase().includes(lowerSearch))
        );
    }, [ridersWithNames, searchTerm]);

    const sortedDrivers = useMemo(() => {
        const comparator = (a: any, b: any) => {
            const valA = a[orderBy] || "";
            const valB = b[orderBy] || "";
            if (valB < valA) {
                return order === 'asc' ? 1 : -1;
            }
            if (valB > valA) {
                return order === 'asc' ? -1 : 1;
            }
            return 0;
        };
        return [...filteredDrivers].sort(comparator);
    }, [filteredDrivers, order, orderBy]);

    const visibleRows = useMemo(
        () =>
            sortedDrivers.slice(
                page * rowsPerPage,
                page * rowsPerPage + rowsPerPage,
            ),
        [sortedDrivers, page, rowsPerPage],
    );

    if (loading) {
        return <Typography>{t("Cargando conductores...", "Loading drivers...")}</Typography>;
    }

    return (
        <>
            <DashboardCard 
                title={t("Conductores sin verificar", "Unverified Drivers")}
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
                        aria-label={t("tabla de conductores sin verificar", "unverified drivers table")}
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
                                        active={orderBy === 'fullName'}
                                        direction={orderBy === 'fullName' ? order : 'asc'}
                                        onClick={() => handleRequestSort('fullName')}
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
                                    <Typography variant="subtitle2" fontWeight={600}>
                                        {t("Verificado", "Verified")}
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
                                    <TableCell colSpan={6} align="center">
                                        <Typography variant="subtitle1" sx={{ py: 3, color: 'text.secondary' }}>
                                            {searchTerm.trim()
                                                ? t("No se encontraron conductores con ese criterio", "No drivers found matching that search")
                                                : t("No hay conductores pendientes de verificación", "No drivers pending verification")}
                                        </Typography>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                visibleRows.map((driver) => (
                                    <TableRow key={driver.uid}>
                                        <TableCell>
                                            <Avatar src={driver.profileImageUrl} alt={driver.fullName} />
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="subtitle2" fontWeight={600}>
                                                {driver.fullName}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography color="textSecondary" variant="subtitle2" fontWeight={400}>
                                                {driver.vehicleBrand} {driver.vehicleModel}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Typography variant="subtitle2">
                                                {driver.licensePlate}
                                            </Typography>
                                        </TableCell>
                                        <TableCell>
                                            <Chip
                                                color={driver.verificationStatus === 'verified' ? 'success' : driver.verificationStatus === 'rejected' ? 'error' : 'warning'}
                                                size="small"
                                                label={
                                                    driver.verificationStatus === 'verified'
                                                        ? t('Verificado', 'Verified')
                                                        : driver.verificationStatus === 'rejected'
                                                        ? t('Rechazado', 'Rejected')
                                                        : t('Pendiente', 'Pending')
                                                }
                                            ></Chip>
                                        </TableCell>
                                        <TableCell align="right">
                                            <Button variant="contained" color="primary" onClick={() => handleOpenModal(driver)}>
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
                    count={filteredDrivers.length}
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
            {selectedDriver && (
                <EditDriverModal
                    open={isModalOpen}
                    onClose={handleCloseModal}
                    driver={selectedDriver}
                    onUpdate={handleUpdateList}
                />
            )}
        </>
    );
};

export default Riders;
