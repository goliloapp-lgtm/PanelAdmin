import { getFunctions, httpsCallable } from "firebase/functions";
import { firebaseApp } from "./firebase";

// Initialize functions instance for the us-central1 region
export const functions = getFunctions(firebaseApp, "us-central1");

// --- Interfaces for Inputs and Responses ---

export interface CleanupResponse {
  success: boolean;
  tripsCleaned: number;
  driversCleaned: number;
  message: string;
}

export interface DeactivateDriverParams {
  driverId: string;
}

export interface DeactivateDriverResponse {
  success: boolean;
  driverId: string;
  message: string;
}

export interface RequestEmailVerificationCodeParams {
  email: string;
}

export interface RequestEmailVerificationCodeResponse {
  success: boolean;
  message: string;
}

export interface VerifyEmailCodeParams {
  email: string;
  code: string;
}

export interface VerifyEmailCodeResponse {
  success: boolean;
  message: string;
}

export interface GetEmailVerificationStatusParams {
  userId: string;
}

export interface GetEmailVerificationStatusResponse {
  isVerified: boolean;
  verifiedAt?: string | null;
}

export interface SendWelcomeEmailParams {
  displayName?: string;
}

export interface SendWelcomeEmailResponse {
  success: boolean;
  message: string;
}

export interface RequestPasswordResetCodeParams {
  email: string;
}

export interface RequestPasswordResetCodeResponse {
  success: boolean;
  message: string;
}

export interface VerifyPasswordResetCodeAndUpdatePasswordParams {
  email: string;
  code: string;
  newPassword?: string;
}

export interface VerifyPasswordResetCodeAndUpdatePasswordResponse {
  success: boolean;
  message: string;
}

export interface RequestAccountDeletionCodeParams {}

export interface RequestAccountDeletionCodeResponse {
  success: boolean;
  message: string;
}

export interface ConfirmAccountDeletionParams {
  userId: string;
  code: string;
}

export interface ConfirmAccountDeletionResponse {
  success: boolean;
  message: string;
}



// --- Callable Export Definitions ---

// Cleanup Functions
export const runCleanupOnDemandCallable = httpsCallable<void, CleanupResponse>(
  functions,
  "runCleanupOnDemand"
);

export const cleanupRideRequestsOnlyCallable = httpsCallable<void, CleanupResponse>(
  functions,
  "cleanupRideRequestsOnly"
);

export const cleanupInactiveDriversOnlyCallable = httpsCallable<void, CleanupResponse>(
  functions,
  "cleanupInactiveDriversOnly"
);

export const deactivateDriverCallable = httpsCallable<DeactivateDriverParams, DeactivateDriverResponse>(
  functions,
  "deactivateDriver"
);

// Email Verification Functions
export const requestEmailVerificationCodeCallable = httpsCallable<RequestEmailVerificationCodeParams, RequestEmailVerificationCodeResponse>(
  functions,
  "requestEmailVerificationCode"
);

export const verifyEmailCodeCallable = httpsCallable<VerifyEmailCodeParams, VerifyEmailCodeResponse>(
  functions,
  "verifyEmailCode"
);

export const getEmailVerificationStatusCallable = httpsCallable<GetEmailVerificationStatusParams, GetEmailVerificationStatusResponse>(
  functions,
  "getEmailVerificationStatus"
);

// Welcome and Password/Account Flow Functions
export const sendWelcomeEmailCallable = httpsCallable<SendWelcomeEmailParams, SendWelcomeEmailResponse>(
  functions,
  "sendWelcomeEmail"
);

export const requestPasswordResetCodeCallable = httpsCallable<RequestPasswordResetCodeParams, RequestPasswordResetCodeResponse>(
  functions,
  "requestPasswordResetCode"
);

export const verifyPasswordResetCodeAndUpdatePasswordCallable = httpsCallable<VerifyPasswordResetCodeAndUpdatePasswordParams, VerifyPasswordResetCodeAndUpdatePasswordResponse>(
  functions,
  "verifyPasswordResetCodeAndUpdatePassword"
);

export const requestAccountDeletionCodeCallable = httpsCallable<RequestAccountDeletionCodeParams, RequestAccountDeletionCodeResponse>(
  functions,
  "requestAccountDeletionCode"
);

export interface AdminDeleteUserParams {
  userId: string;
}

export interface AdminDeleteUserResponse {
  success: boolean;
  message: string;
}

export const adminDeleteUserCallable = httpsCallable<
  AdminDeleteUserParams,
  AdminDeleteUserResponse
>(functions, "adminDeleteUser");

export const confirmAccountDeletionCallable = httpsCallable<ConfirmAccountDeletionParams, ConfirmAccountDeletionResponse>(
  functions,
  "confirmAccountDeletion"
);

// --- Hito 2 Trips, B2B & History Callables (CF-08, CF-13, CF-19, CF-22, CF-23) ---

// --- CF-38: getFareQuote ---
export interface GetFareQuoteLegInput {
  distance: number;
  durationMinutes: number;
}

export interface GetFareQuoteParams {
  legs: GetFareQuoteLegInput[];
  categoryId?: string;
  /**
   * La empresa por la que cotiza la plataforma (CF-98). Sin esto el backend cotiza
   * como DIRECTA —tarifa del país— aunque la reserva se cree para una empresa, y el
   * precio que ve el operador no es el que se cobra.
   */
  companyId?: string;
}

export interface FareQuote {
  totalAmount: number;
  farePrice: number;
  driverEarning: number;
  platformEarning: number;
  driverShareRate: number;
  taxAmount: number;
  taxRate: number;
  discountAmount: number;
  discountRate: number;
  baseAmount: number;
  commissionAmount: number;
  commissionRate: number;
  appliedFareRate: number;
  chargedDistance: number;
  minimumDistance: number;
  minimumApplied: boolean;
  currency: string;
  distanceUnit: string;
  [key: string]: any;
}

export interface GetFareQuoteResult {
  quote: FareQuote;
  countryId: string;
  flow: "direct" | "b2b";
}

export const getFareQuoteCallable = httpsCallable<GetFareQuoteParams, GetFareQuoteResult>(
  functions,
  "getFareQuote"
);

export interface CreateTripLegInput {
  distance: number;
  durationMinutes: number;
}

export interface CreateTripParams {
  countryId?: string;
  categoryId?: string;
  vehicleCategory?: "suv" | "pickup" | "microbus" | "standard" | string;
  distance?: number;
  durationMinutes?: number;
  rideTimeMinutes?: number;
  legs?: CreateTripLegInput[];
  travellerId?: string;
  costCentreId?: string;
  originAddress?: string;
  originLatitude?: number;
  originLongitude?: number;
  destinationAddress?: string;
  destinationLatitude?: number;
  destinationLongitude?: number;
  origin?: Record<string, unknown>;
  destination?: Record<string, unknown>;
  paymentMethod?: string;
}

export interface CreateTripLegResult {
  index: number;
  distance: number;
  durationMinutes: number;
  farePrice: number;
  driverEarning: number;
  commissionAmount: number;
  minimumApplied: boolean;
}

export interface CreateTripResponse {
  tripId: string;
  fareBreakdown: {
    countryId: string;
    currency: string;
    distanceUnit: "km" | "mi";
    chargedDistance: number;
    farePrice: number;
    driverEarning: number;
    commissionRate: number;
    commissionAmount: number;
    minimumApplied: boolean;
    pricingFormulaVersion: string;
  };
  legBreakdown: CreateTripLegResult[];
}

export interface ListTripsForUserParams {
  limit?: number;
  cursor?: string;
  role?: "passenger" | "driver";
}

export interface ListTripsForUserResponse {
  trips: Array<Record<string, any>>;
  nextCursor: string | null;
}

export interface WriteTripHistoryParams {
  tripId: string;
  rideId?: string;
  driverId: string;
  passengerName: string;
  passengerPhone?: string;
  origin: string | { address: string; latitude?: number; longitude?: number };
  destination: string | { address: string; latitude?: number; longitude?: number };
  distance?: number;
  etaMinutes: number;
  startedAt: number;
  completedAt: number;
  paymentMethod?: string;
}

export interface WriteTripHistoryResponse {
  historyId: string;
  alreadyExisted: boolean;
}

export interface CancelCompanyReservationParams {
  tripId: string;
}

export interface CancelCompanyReservationResponse {
  tripId: string;
  status: "cancelled";
  releasedAmount: number;
  alreadyCancelled: boolean;
}

export interface MarkDriverUnavailableParams {
  tripId: string;
  driverId?: string;
}

export interface MarkDriverUnavailableResponse {
  tripId: string;
  status: "seeking_driver";
  previousDriverId: string | null;
  alreadySeeking: boolean;
}

export const createTripCallable = httpsCallable<CreateTripParams, CreateTripResponse>(
  functions,
  "createTrip"
);

export const listTripsForUserCallable = httpsCallable<ListTripsForUserParams, ListTripsForUserResponse>(
  functions,
  "listTripsForUser"
);

export const writeTripHistoryCallable = httpsCallable<WriteTripHistoryParams, WriteTripHistoryResponse>(
  functions,
  "writeTripHistory"
);

export const cancelCompanyReservationCallable = httpsCallable<
  CancelCompanyReservationParams,
  CancelCompanyReservationResponse
>(functions, "cancelCompanyReservation");

export const markDriverUnavailableCallable = httpsCallable<
  MarkDriverUnavailableParams,
  MarkDriverUnavailableResponse
>(functions, "markDriverUnavailable");

// --- CF-30: Fleet Summary Callable ---
export interface GetFleetSummaryParams {
  includeInactive?: boolean;
  countryId?: string;
}

export interface GetFleetSummaryResponse {
  drivers: number;
  vehicles: number;
  byCategory: Array<{ categoryId: string; count: number }>;
  unclassified: number;
  unresolved: number;
}

export const getFleetSummaryCallable = httpsCallable<
  GetFleetSummaryParams,
  GetFleetSummaryResponse
>(functions, "getFleetSummary");

// --- CF-34: Country Membership Approval Callable ---
export interface ApproveCountryMembershipParams {
  userId: string;
  code: string;
}

export interface ApproveCountryMembershipResponse {
  success: boolean;
  userId: string;
  code: string;
  status: "active";
}

export const approveCountryMembershipCallable = httpsCallable<
  ApproveCountryMembershipParams,
  ApproveCountryMembershipResponse
>(functions, "approveCountryMembership");

// --- CF-36: Review Membership Document Callable ---
export interface ReviewMembershipDocumentParams {
  userId: string;
  code: string;
  type: string;
  decision: "accepted" | "rejected";
  rejectionReason?: string;
}

export interface ReviewMembershipDocumentResponse {
  userId: string;
  code: string;
  type: string;
  status: "accepted" | "rejected";
}

export const reviewMembershipDocumentCallable = httpsCallable<
  ReviewMembershipDocumentParams,
  ReviewMembershipDocumentResponse
>(functions, "reviewMembershipDocument");

// --- CF-37: Set Driver Verification Callable ---
export interface SetDriverVerificationParams {
  driverId: string;
  verified: boolean;
  reason?: string;
}

export interface SetDriverVerificationResponse {
  driverId: string;
  verificationStatus: "verified" | "rejected";
}

export const setDriverVerificationCallable = httpsCallable<
  SetDriverVerificationParams,
  SetDriverVerificationResponse
>(functions, "setDriverVerification");

// --- CF-31: Register Vehicle Callable ---
export interface RegisterVehicleParams {
  brand: string;
  model: string;
  plate: string;
  color?: string;
}

export interface RegisterVehicleResponse {
  vehicleId: string;
  categoryId: string;
  maxPassengers?: number;
}

export const registerVehicleCallable = httpsCallable<
  RegisterVehicleParams,
  RegisterVehicleResponse
>(functions, "registerVehicle");

// --- CF-32: List Company Trips Callable ---
export interface ListCompanyTripsParams {
  status?: string;
  limit?: number;
}

export interface ListCompanyTripsResponse {
  trips: Array<{
    tripId: string;
    status: string;
    requestedAt: string;
    totalAmount: number;
    categoryId?: string;
    originAddress?: string;
    destinationAddress?: string;
    driverId?: string;
    [key: string]: any;
  }>;
}

export const listCompanyTripsCallable = httpsCallable<
  ListCompanyTripsParams,
  ListCompanyTripsResponse
>(functions, "listCompanyTrips");

// --- CF-33: Get Company Period Summary Callable ---
export interface GetCompanyPeriodSummaryParams {
  at?: string;
}

export interface GetCompanyPeriodSummaryResponse {
  period: string;
  startsOn: string;
  endsOn: string;
  tripCount: number;
  excludedCount: number;
  billableTotal: number;
  taxTotal: number;
  commissionTotal: number;
  driverEarnings: Array<{ driverId: string; amount: number; tripCount: number }>;
}

export const getCompanyPeriodSummaryCallable = httpsCallable<
  GetCompanyPeriodSummaryParams,
  GetCompanyPeriodSummaryResponse
>(functions, "getCompanyPeriodSummary");

// --- CF-40: Reference Data and Future Rates Callables ---
export interface ScheduleReferenceChangeParams {
  path: string;
  field: string;
  newValue: any;
  effectiveFrom: string;
  reason: string;
}

export interface ScheduleReferenceChangeResponse {
  changeId: string;
  state: "pending";
  path: string;
  field: string;
  effectiveFrom: string;
}

export const scheduleReferenceChangeCallable = httpsCallable<
  ScheduleReferenceChangeParams,
  ScheduleReferenceChangeResponse
>(functions, "scheduleReferenceChange");

export interface CancelReferenceChangeParams {
  changeId: string;
}

export interface CancelReferenceChangeResponse {
  changeId: string;
  state: "cancelled";
}

export const cancelReferenceChangeCallable = httpsCallable<
  CancelReferenceChangeParams,
  CancelReferenceChangeResponse
>(functions, "cancelReferenceChange");

export interface ListReferenceChangesParams {
  state?: "pending" | "applied" | "cancelled";
  path?: string;
  limit?: number;
}

export interface ListReferenceChangesResponse {
  changes: Array<{
    id: string;
    path: string;
    field: string;
    newValue: any;
    previousValue?: any;
    effectiveFrom: string;
    state: "pending" | "applied" | "cancelled";
    reason: string;
    scheduledBy: string;
    scheduledAt: string;
    appliedAt?: string;
  }>;
}

export const listReferenceChangesCallable = httpsCallable<
  ListReferenceChangesParams,
  ListReferenceChangesResponse
>(functions, "listReferenceChanges");

// --- CF-42: listPlatformTrips ---
export interface ListPlatformTripsParams {
  countryId?: string;
  companyId?: string;
  status?: string;
  limit?: number;
}

export interface ListPlatformTripsResponse {
  trips: Array<{
    tripId: string;
    countryId: string;
    companyId?: string;
    status: string;
    requestedAt: string;
    totalAmount: number;
    categoryId?: string;
    originAddress?: string;
    destinationAddress?: string;
    driverId?: string;
    [key: string]: any;
  }>;
  count?: number;
}

export const listPlatformTripsCallable = httpsCallable<
  ListPlatformTripsParams,
  ListPlatformTripsResponse
>(functions, "listPlatformTrips");

// --- CF-43: createCompany ---
export interface CreateCompanyParams {
  countryId?: string;
  name: string;
  legalName?: string;
  nit: string;
  nrc?: string;
  billingPeriod: string;
  paymentCondition?: string;
  requiresCCF?: boolean;
  minimumBookingLeadMinutes: number;
  costCentre: {
    name: string;
    budgetLimit?: number;
  };
  fareRates?: Record<string, number>;
  admin: {
    email: string;
    firstName?: string;
    lastName?: string;
  };
}

export interface CreateCompanyResponse {
  countryId: string;
  companyId: string;
  costCentreId: string;
  fareRates: number;
  adminUid: string;
}

export const createCompanyCallable = httpsCallable<
  CreateCompanyParams,
  CreateCompanyResponse
>(functions, "createCompany");

// --- CF-39: createCompanyUser ---
export interface CreateCompanyUserParams {
  email: string;
  roleId: string;
  companyId?: string;
  countryId?: string;
  operatesInCountries?: string[];
  firstName?: string;
  lastName?: string;
}

export interface CreateCompanyUserResponse {
  uid: string;
  email: string;
  roleId: string;
  roleScope: "company" | "platform";
  companyId?: string;
  countryId?: string;
}

export const createCompanyUserCallable = httpsCallable<
  CreateCompanyUserParams,
  CreateCompanyUserResponse
>(functions, "createCompanyUser");

// --- CF-44: updateCompanyUser ---
export interface UpdateCompanyUserParams {
  userId: string;
  firstName?: string;
  lastName?: string;
  roleId?: string;
  companyId?: string | null;
  operatesInCountries?: string[];
  isActive?: boolean;
}

export interface UpdateCompanyUserResponse {
  userId: string;
  updated: string[];
}

export const updateCompanyUserCallable = httpsCallable<
  UpdateCompanyUserParams,
  UpdateCompanyUserResponse
>(functions, "updateCompanyUser");

// --- CF-45: listCompanyRates ---
export interface CompanyRateRow {
  categoryId: string;
  categoryName: string;
  fareRate: number;
  source: "negotiated" | "country";
  hasNegotiatedRate: boolean;
}

export interface ListCompanyRatesResponse {
  companyId: string;
  countryId: string;
  rates: CompanyRateRow[];
  counts: {
    negotiated: number;
    inherited: number;
    missing: number;
    total: number;
  };
}

export const listCompanyRatesCallable = httpsCallable<
  { companyId?: string; countryId?: string },
  ListCompanyRatesResponse
>(functions, "listCompanyRates");

// --- CF-46: createCostCentre, updateCostCentre, listCostCentres ---
export interface CostCentreRow {
  costCentreId: string;
  name: string;
  budgetLimit?: number;
  budgetPeriod?: string;
  reserved: number;
  spent: number;
  active: boolean;
  budgetWindowStartAt?: number;
  budgetWindowPeriod?: string;
  budgetPeriodPending?: {
    budgetPeriod: string;
    effectiveFromMs: number;
  };
}

export const createCostCentreCallable = httpsCallable<
  {
    companyId?: string;
    countryId?: string;
    name: string;
    budgetLimit?: number;
    budgetPeriod?: string;
  },
  CostCentreRow
>(functions, "createCostCentre");

export const updateCostCentreCallable = httpsCallable<
  {
    companyId?: string;
    countryId?: string;
    costCentreId: string;
    name?: string;
    budgetLimit?: number | null;
    budgetPeriod?: string;
    active?: boolean;
    reason?: string;
  },
  CostCentreRow
>(functions, "updateCostCentre");

export const listCostCentresCallable = httpsCallable<
  { companyId?: string; countryId?: string },
  { costCentres: CostCentreRow[]; count: number }
>(functions, "listCostCentres");

// --- CF-47: createTraveller, updateTraveller, listTravellers ---
export interface TravellerRow {
  travellerId: string;
  name: string;
  documentNumber?: string;
  phone?: string;
  email?: string;
  active: boolean;
}

export const createTravellerCallable = httpsCallable<
  {
    companyId?: string;
    countryId?: string;
    name: string;
    documentNumber?: string;
    phone?: string;
    email?: string;
  },
  { travellerId: string }
>(functions, "createTraveller");

export const updateTravellerCallable = httpsCallable<
  {
    companyId?: string;
    countryId?: string;
    travellerId: string;
    name?: string;
    documentNumber?: string;
    phone?: string;
    email?: string;
    active?: boolean;
  },
  { travellerId: string }
>(functions, "updateTraveller");

export const listTravellersCallable = httpsCallable<
  { companyId?: string; countryId?: string },
  { travellers: TravellerRow[]; count: number }
>(functions, "listTravellers");

// --- CF-48 / CF-54 / CF-86: createScheduledTrip, createScheduledTripForCompany, cancelScheduledTrip ---
export const createScheduledTripCallable = httpsCallable<
  {
    travellerId: string;
    passengerCount: number;
    scheduledPickupAt: string;
    originAddress: string;
    originLatitude: number;
    originLongitude: number;
    destinationAddress: string;
    destinationLatitude: number;
    destinationLongitude: number;
    legs: Array<{ distance: number; durationMinutes: number }>;
    rideTimeMinutes: number;
    etaMinutes: number;
    paymentMethod: string;
    countryId?: string;
    companyId?: string;
    costCentreId?: string;
    vehicleCategory?: string;
    passengerName?: string;
    passengerPhone?: string;
  },
  {
    scheduledTripId: string;
    folio: string;
    status: "available";
    countryId: string;
    companyId: string;
    travellerId: string;
    scheduledPickupAt: string;
    passengerCount: number;
    categoryId: string;
    quote: FareQuote;
    ceilingReservedAt: string;
    ceilingReservedAmount: number;
    costCentreId: string;
  }
>(functions, "createScheduledTrip");

// S4: las categorías que la reserva puede asignar de verdad —capacidad y parque
// activo del país, resueltos por el backend—, no una tabla fija en la pantalla.
export interface AssignableCategoryRow {
  categoryId: string;
  name: string;
  /**
   * Techo de la categoría según los vehículos ACTIVOS de la flota del país, con el
   * catálogo como respaldo. NO depende de la cantidad de pasajeros pedida.
   * `null` = techo desconocido.
   */
  maximumPassengers: number | null;
  sortOrder: number;
}

export interface ListScheduledTripCategoriesResponse {
  countryId: string;
  passengerCount: number;
  /** De la más ajustada a la más amplia. */
  categories: AssignableCategoryRow[];
  /** La que el alta asigna cuando no se manda `categoryId`. */
  assignedCategoryId: string;
}

export const listScheduledTripCategoriesCallable = (data: {
  passengerCount: number;
}) =>
  httpsCallable<{ passengerCount: number }, ListScheduledTripCategoriesResponse>(
    functions,
    "listScheduledTripCategories"
  )(data);

// CF-86: Operaciones de plataforma sobre reservas B2B (SuperAdmin / Admin)
export const createScheduledTripForCompanyCallable = httpsCallable<
  {
    companyId: string;
    countryId?: string;
    travellerId: string;
    costCentreId?: string;
    passengerCount: number;
    /** S4: la categoría elegida por el operador; el servidor la valida contra las
     * asignables para esa cantidad y, si falta, deriva la más ajustada. */
    categoryId?: string;
    scheduledPickupAt: string;
    originAddress?: string;
    originLatitude?: number;
    originLongitude?: number;
    destinationAddress?: string;
    destinationLatitude?: number;
    destinationLongitude?: number;
    legs: Array<{ distance: number; durationMinutes: number }>;
    rideTimeMinutes?: number;
    etaMinutes?: number;
    paymentMethod?: string;
    reason: string;
  },
  {
    scheduledTripId: string;
    folio: string;
    status: "available";
    countryId: string;
    companyId: string;
    travellerId: string;
    scheduledPickupAt: string;
    passengerCount: number;
    categoryId: string;
    quote: FareQuote;
    ceilingReservedAt: string;
    ceilingReservedAmount: number;
    costCentreId: string;
  }
>(functions, "createScheduledTripForCompany");

export const assignScheduledTripDriverCallable = httpsCallable<
  {
    scheduledTripId: string;
    driverId: string;
    vehicleId: string;
    reason: string;
  },
  {
    scheduledTripId: string;
    status: "driver_assigned";
    driverId: string;
    vehicleId: string;
  }
>(functions, "assignScheduledTripDriver");

export const releaseScheduledTripByPlatformCallable = httpsCallable<
  {
    scheduledTripId: string;
    reason: string;
  },
  {
    scheduledTripId: string;
    status: "available";
  }
>(functions, "releaseScheduledTripByPlatform");

export const cancelScheduledTripCallable = httpsCallable<
  { scheduledTripId: string; reason?: string },
  {
    scheduledTripId: string;
    status: "cancelled";
    costCentreId: string;
    releasedAmount: number;
  }
>(functions, "cancelScheduledTrip");

// --- CF-49: updateOperationsConfig ---
export const updateOperationsConfigCallable = httpsCallable<
  {
    deadTimeMinutes: number;
    reminderLeadMinutes: number;
    assignmentWaitMinutes: number;
    adminPortalUrl: string;
    companyPortalUrl: string;
    reason: string;
  },
  {
    operations: {
      deadTimeMinutes: number;
      reminderLeadMinutes: number;
      assignmentWaitMinutes: number;
      adminPortalUrl: string;
      companyPortalUrl: string;
    };
    changedFields: string[];
  }
>(functions, "updateOperationsConfig");

// --- CF-57: listEligibleDrivers ---
export interface EligibleDriverView {
  driverId: string;
  name: string;
  phone?: string;
  vehicleId: string;
  plate: string;
  categoryId: string;
  brand: string;
  model: string;
  verificationStatus: string;
  online: boolean;
  active: boolean;
  activeTrip: boolean;
}

export const listEligibleDriversCallable = httpsCallable<
  {
    categoryId: string;
    countryId?: string;
    tripId?: string;
    scheduledTripId?: string;
    limit?: number;
  },
  { drivers: EligibleDriverView[]; count: number }
>(functions, "listEligibleDrivers");

// --- CF-58: assignDriver ---
export const assignDriverCallable = httpsCallable<
  { tripId: string; driverId: string; reason?: string },
  {
    tripId: string;
    driverId: string;
    status: "offered";
    assignmentSequence: number;
    notified: boolean;
    idempotent?: boolean;
  }
>(functions, "assignDriver");

// --- CF-59: offerScheduledTrip ---
export const offerScheduledTripCallable = httpsCallable<
  { scheduledTripId: string; driverId: string },
  {
    scheduledTripId: string;
    status: "offered";
    offeredDriverId: string;
    notified: boolean;
  }
>(functions, "offerScheduledTrip");

// --- CF-60: reassignDriver ---
export const reassignDriverCallable = httpsCallable<
  { tripId: string; driverId?: string; newDriverId?: string; reason?: string },
  {
    tripId: string;
    driverId: string;
    previousDriverId: string;
    status: "offered";
    assignmentSequence: number;
    notified: boolean;
  }
>(functions, "reassignDriver");

// --- CF-61: listTripEvents ---
export interface TripEventRow {
  eventId: string;
  tripId?: string;
  scheduledTripId?: string;
  countryId: string;
  companyId?: string;
  driverId?: string;
  eventType: string;
  fromStatus?: string;
  toStatus?: string;
  actorType?: string;
  actorUid?: string;
  source?: string;
  reason?: string;
  at: string;
}

export const listTripEventsCallable = httpsCallable<
  {
    tripId?: string;
    countryId?: string;
    companyId?: string;
    driverId?: string;
    from?: string;
    to?: string;
    limit?: number;
  },
  { events: TripEventRow[]; count: number }
>(functions, "listTripEvents");

// --- CF-62, CF-63, CF-64: reportTripIncident, listTripIncidents, resolveTripIncident ---
export type IncidentType =
  | "accident"
  | "breakdown"
  | "route_deviation"
  | "passenger_no_show"
  | "driver_no_show"
  | "safety"
  | "payment"
  | "other";

export type IncidentSeverity = "low" | "medium" | "high" | "critical";

export const reportTripIncidentCallable = httpsCallable<
  {
    tripId: string;
    type: IncidentType;
    severity: IncidentSeverity;
    description: string;
    occurredAt?: string;
    attachments?: string[];
    requestId?: string;
  },
  {
    incidentId: string;
    tripId: string;
    status: "open";
    type: IncidentType;
    severity: IncidentSeverity;
    idempotent?: boolean;
  }
>(functions, "reportTripIncident");

export interface TripIncidentRow {
  incidentId: string;
  tripId: string;
  countryId: string;
  companyId?: string;
  driverId?: string;
  type: IncidentType;
  severity: IncidentSeverity;
  status: "open" | "under_review" | "resolved" | "dismissed";
  description: string;
  attachments?: string[];
  occurredAt: string;
  reportedAt: string;
  tripStatusAtReport?: string;
  resolvedAt?: string;
  resolutionCode?: string;
  resolutionNote?: string;
}

export const listTripIncidentsCallable = httpsCallable<
  {
    tripId?: string;
    countryId?: string;
    companyId?: string;
    status?: "open" | "under_review" | "resolved" | "dismissed";
    type?: IncidentType;
    limit?: number;
  },
  { incidents: TripIncidentRow[]; count: number }
>(functions, "listTripIncidents");

export const resolveTripIncidentCallable = httpsCallable<
  {
    incidentId: string;
    resolutionCode:
      | "no_action"
      | "driver_warning"
      | "company_credit"
      | "trip_cancelled"
      | "trip_refunded"
      | "other";
    resolutionNote?: string;
    moneyEffect?: {
      kind: "credit" | "refund" | "none";
      amount: number;
      currencyCode: string;
    };
  },
  {
    incidentId: string;
    tripId: string;
    status: "resolved" | "dismissed";
    resolutionCode: string;
    moneyEffectApplied: boolean;
  }
>(functions, "resolveTripIncident");

// --- CF-68: cancelTrip ---
export const cancelTripCallable = httpsCallable<
  { rideId: string; reason?: string },
  {
    rideId: string;
    status: "cancelled";
    cancelledBy: string;
    actor: string;
    cancelledAt: string;
    idempotent?: boolean;
  }
>(functions, "cancelTrip");

// --- CF-67: completeRide ---
export const completeRideCallable = httpsCallable<
  { rideId: string },
  {
    rideId: string;
    status: "completed";
    driverId: string;
    completedAt: string;
    idempotent?: boolean;
  }
>(functions, "completeRide");

// --- completeTrip ---
export const completeTripCallable = httpsCallable<
  { tripId: string },
  { tripId: string; status: "completed" }
>(functions, "completeTrip");

// --- dispatchScheduledTrip ---
export const dispatchScheduledTripCallable = httpsCallable<
  { scheduledTripId: string },
  { scheduledTripId: string; status: string; tripId: string; rideRequestId: string; driverId: string }
>(functions, "dispatchScheduledTrip");

// --- notifyClientDriverArrived ---
export const notifyClientDriverArrivedCallable = httpsCallable<
  { rideId: string; driverId: string; clientId: string; pickupAddress?: string; driverName?: string; driverVehicle?: string },
  { success: boolean }
>(functions, "notifyClientDriverArrived");

// --- startTrip ---
export const startTripCallable = httpsCallable<
  { rideId: string },
  { rideId: string; status: string; startedAt: string; idempotent?: boolean }
>(functions, "startTrip");

// --- listVehicleTypes ---
export interface VehicleTypeSummary {
  id: string;
  name: string;
  definition: string;
  hasCargoBed: boolean;
  b2bSuitable: boolean;
  selectable: boolean;
  sortOrder: number;
  models: Array<{ maxPassengers?: number; [key: string]: unknown }>;
}

export const listVehicleTypesCallable = httpsCallable<
  { b2bSuitable?: boolean; minPassengers?: number },
  { types: VehicleTypeSummary[]; modelsWithoutCapacity: unknown[] }
>(functions, "listVehicleTypes");

// --- CF-74: updateCompanyCapabilities ---
export interface UpdateCompanyCapabilitiesParams {
  companyId: string;
  /** El país de la empresa: sin él, un administrador multi-país no puede escribir. */
  countryId: string;
  allowsImmediateTrips: boolean;
  allowsScheduledTrips: boolean;
  minimumBookingLeadMinutes: number;
  reason?: string;
}

export interface UpdateCompanyCapabilitiesResponse {
  companyId: string;
  capabilities: {
    allowsImmediateTrips: boolean;
    allowsScheduledTrips: boolean;
    minimumBookingLeadMinutes: number;
  };
  changedFields: string[];
}

export const updateCompanyCapabilitiesCallable = httpsCallable<
  UpdateCompanyCapabilitiesParams,
  UpdateCompanyCapabilitiesResponse
>(functions, "updateCompanyCapabilities");

// --- CF-76: listPlatformScheduledTrips ---
export interface PlatformScheduledTripRow {
  scheduledTripId: string;
  status: string;
  scheduledPickupAt: string;
  categoryId: string;
  originAddress: string;
  destinationAddress: string;
  totalAmount: number;
  currencyCode: string;
  travellerId?: string;
  acceptedVehicleId?: string;
  companyId?: string;
  // CF-99: los hechos de la reserva. Opcionales: el que el documento no trae no
  // viaja, y la consola dice «sin dato» en vez de rellenarlo.
  passengerCount?: number;
  appliedFareRate?: number;
  farePrice?: number;
  chargedDistance?: number;
  billableDistance?: number;
  minimumDistance?: number;
  minimumApplied?: boolean;
  distanceUnit?: string;
  commissionRate?: number;
  commissionAmount?: number;
  driverEarning?: number;
  lastDispatchBlock: {
    code: string;
    vehicleId: string;
    at: string;
    source: string;
  } | null;
}

export interface ListPlatformScheduledTripsParams {
  countryId?: string;
  companyId?: string;
  status?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export const listPlatformScheduledTripsCallable = httpsCallable<
  ListPlatformScheduledTripsParams,
  { scheduledTrips: PlatformScheduledTripRow[]; count: number }
>(functions, "listPlatformScheduledTrips");

// --- CF-97: listCompanyStatuses (el maestro de estados de una empresa) ---
export interface CompanyStatusOption {
  status: string;
  label: string;
  isOperable: boolean;
  order: number;
}

export const listCompanyStatusesCallable = httpsCallable<
  Record<string, never>,
  { statuses: CompanyStatusOption[] }
>(functions, "listCompanyStatuses");

// --- CF-84: listCostCentreRequests y resolveCostCentreRequest ---
export interface CostCentreRequestRow {
  requestId: string;
  countryId: string;
  companyId: string;
  requestedBy: string;
  requestedAt: string;
  status: "pending" | "approved" | "rejected";
  proposedName: string;
  proposedBudgetLimit?: number;
  decidedBy: string | null;
  decidedAt: string | null;
  rejectionReason: string | null;
  createdCostCentreId: string | null;
}

export const listCostCentreRequestsCallable = httpsCallable<
  {
    countryId?: string;
    status?: "pending" | "approved" | "rejected";
    limit?: number;
  },
  { requests: CostCentreRequestRow[]; count: number }
>(functions, "listCostCentreRequests");

export const resolveCostCentreRequestCallable = httpsCallable<
  {
    requestId: string;
    companyId: string;
    countryId?: string;
    decision: "approved" | "rejected";
    rejectionReason?: string;
  },
  {
    requestId: string;
    status: "approved" | "rejected";
    createdCostCentreId: string | null;
  }
>(functions, "resolveCostCentreRequest");

// --- updateCompany (desplegado 2026-11-06) ---
export interface UpdateCompanyParams {
  companyId: string;
  countryId?: string;
  tradeName?: string;
  legalName?: string;
  nit?: string;
  nrc?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  contactWhatsapp?: string;
  address?: string;
  paymentCondition?: string;
  billingPeriod?: string;
  requiresCCF?: boolean;
  status?: "active" | "suspended";
  fareRates?: Record<string, number>;
  reason?: string;
}

export interface UpdateCompanyResponse {
  companyId: string;
  changedFields: string[];
}

export const updateCompanyCallable = httpsCallable<
  UpdateCompanyParams,
  UpdateCompanyResponse
>(functions, "updateCompany");

// --- CF-87: reportTripProblem y reassignTripDriver (2026-11-08) ---
export interface ReportTripProblemParams {
  tripId: string;
  reason: string;
  latitude?: number;
  longitude?: number;
}

export interface ReportTripProblemResponse {
  tripId: string;
  previousStatus: string | null;
  status: "seeking_driver";
  previousDriverId: string | null;
  reportedBy: "driver" | "platform";
  reason: string;
  ceilingTouched: false;
  reservationUntouched: true;
}

export const reportTripProblemCallable = httpsCallable<
  ReportTripProblemParams,
  ReportTripProblemResponse
>(functions, "reportTripProblem");

export interface ReassignTripDriverParams {
  tripId: string;
  driverId: string;
  reason: string;
}

export interface ReassignTripDriverResponse {
  tripId: string;
  status: "in_progress";
  driverId: string;
  previousDriverId: string | null;
  reason: string;
  ceilingTouched: false;
  reservationUntouched: true;
  startedAtUntouched: true;
}

export const reassignTripDriverCallable = httpsCallable<
  ReassignTripDriverParams,
  ReassignTripDriverResponse
>(functions, "reassignTripDriver");

// --- markDriverArrived (callable oficial 9731da6 para llegada a origen) ---
export interface MarkDriverArrivedParams {
  rideId: string;
}

export interface MarkDriverArrivedResponse {
  rideId: string;
  status: "driver_arrived";
  driverId: string;
  arrivedAt: string;
  idempotent?: boolean;
}

export const markDriverArrivedCallable = httpsCallable<
  MarkDriverArrivedParams,
  MarkDriverArrivedResponse
>(functions, "markDriverArrived");

// --- CF-88: platformAdvanceTrip (avanzar viaje atascado desde plataforma) ---
export interface PlatformAdvanceTripParams {
  tripId: string;
  targetStatus: "accepted" | "driver_arrived" | "in_progress" | "completed";
  reason: string;
}

export interface PlatformAdvanceTripResponse {
  tripId: string;
  status: string;
  changed: boolean;
  releasedLock: boolean;
}

export const platformAdvanceTripCallable = httpsCallable<
  PlatformAdvanceTripParams,
  PlatformAdvanceTripResponse
>(functions, "platformAdvanceTrip");

// --- CF-93: platformShiftScheduledPickup (mover la recogida al momento, reserva NO despachada) ---
export interface PlatformShiftScheduledPickupParams {
  scheduledTripId: string;
  /**
   * Minutos desde ahora, entero entre 0 y 1440. Omitido: `deadTimeMinutes` de
   * `platformConfig/operations`, que es lo que deja la ventana de despacho abierta en el acto.
   */
  minutesFromNow?: number;
  /** Obligatorio, no vacío, hasta 500 caracteres. */
  reason: string;
}

export interface PlatformShiftScheduledPickupResponse {
  scheduledTripId: string;
  /** El instante ISO que la reserva tenía antes del cambio. */
  previousScheduledPickupAt: string;
  /** El instante ISO que la reserva tiene ahora. */
  scheduledPickupAt: string;
  /** `scheduledPickupAt - deadTimeMinutes`: desde cuándo se puede despachar. */
  windowOpensAt: string;
  /** `false` es un éxito idempotente: la partida calculada ya era la de la reserva. */
  changed: boolean;
}

export const platformShiftScheduledPickupCallable = httpsCallable<
  PlatformShiftScheduledPickupParams,
  PlatformShiftScheduledPickupResponse
>(functions, "platformShiftScheduledPickup");

// --- platformDispatchScheduledTrip (la plataforma despacha por el conductor asignado) ---
export interface PlatformDispatchScheduledTripParams {
  /** La reserva que se despacha. El pais sale de la reserva, nunca del payload. */
  scheduledTripId: string;
  /** Obligatorio, no vacio, hasta 500 caracteres. */
  reason: string;
}

export interface PlatformDispatchScheduledTripResponse {
  /** La reserva despachada. */
  scheduledTripId: string;
  /** El estado nuevo de la reserva. */
  status: string;
  /** El id de `trips`, igual al de la reserva. */
  tripId: string;
  /** El id de `rideRequests`, igual al de la reserva. */
  rideRequestId: string;
  /** El conductor asignado, leido de la reserva. */
  driverId: string;
  /** El vehiculo aceptado. */
  acceptedVehicleId: string;
  /** El instante del despacho, en ISO 8601. */
  dispatchedAt: string;
}

export const platformDispatchScheduledTripCallable = httpsCallable<
  PlatformDispatchScheduledTripParams,
  PlatformDispatchScheduledTripResponse
>(functions, "platformDispatchScheduledTrip");

// --- CF-89: approveScheduledTripForCompany (aprobar reserva vía excepción S6) ---
export interface ApproveScheduledTripForCompanyParams {
  scheduledTripId: string;
}

export interface ApproveScheduledTripForCompanyResponse {
  scheduledTripId: string;
  status: string;
  approvedBy: string;
}

export const approveScheduledTripForCompanyCallable = httpsCallable<
  ApproveScheduledTripForCompanyParams,
  ApproveScheduledTripForCompanyResponse
>(functions, "approveScheduledTripForCompany");

// --- CF-90: rejectScheduledTripForCompany (rechazar reserva vía excepción S6) ---
export interface RejectScheduledTripForCompanyParams {
  scheduledTripId: string;
  reason: string;
}

export interface RejectScheduledTripForCompanyResponse {
  scheduledTripId: string;
  status: string;
  costCentreId: string;
  releasedAmount: number;
  budget: {
    spent: number;
    reserved: number;
    budgetLimit: number | null;
  };
  rejectedBy: string;
}

export const rejectScheduledTripForCompanyCallable = httpsCallable<
  RejectScheduledTripForCompanyParams,
  RejectScheduledTripForCompanyResponse
>(functions, "rejectScheduledTripForCompany");

// ========================================
// HITO 4: FACTURACIÓN, TRANSFERENCIAS Y LIQUIDACIONES (CF-105.8 – CF-105.10)
// ========================================

export type B2BInvoiceState = "emitida" | "anulada";
export type B2BInvoicePaymentStatus =
  | "pending"
  | "overdue"
  | "partially_paid"
  | "paid"
  | "anulled";

export interface PlatformB2BInvoiceRow {
  reference: string;
  costCentreId: string;
  costCentreName: string;
  periodStart: number;
  periodEnd: number;
  issuedAtMs: number;
  dueAtMs: number;
  total: number;
  currency: string;
  state: B2BInvoiceState;
  paidAmount: number;
  hasLiveLink: boolean;
  status: B2BInvoicePaymentStatus;
  paidAtMs: number | null;
}

export interface PlatformDebtSummary {
  currency: string | null;
  currencyDecimals: number | null;
  overdueTotal: number;
  pendingTotal: number;
  total: number;
  overdueCount: number;
  pendingCount: number;
  invoiceCount: number;
}

export interface ListCompanyInvoicesForPlatformResponse {
  companyId: string;
  invoices: PlatformB2BInvoiceRow[];
  count: number;
  outstanding: PlatformDebtSummary;
}

/** CF-105.10: Facturas y deuda (`outstanding`) de una empresa concreta desde Consola. */
export const listCompanyInvoicesForPlatformCallable = httpsCallable<
  { companyId: string; limit?: number },
  ListCompanyInvoicesForPlatformResponse
>(functions, "listCompanyInvoicesForPlatform");

export interface PendingBankTransferRow {
  paymentId: string;
  invoiceReference: string;
  companyId: string;
  countryId: string;
  amount: number;
  declaredReference: string;
  receiptUrl: string;
  reportedAtMs: number;
}

/** CF-105.9: Bandeja de transferencias pendientes de validación. */
export const listPendingBankTransfersCallable = httpsCallable<
  { limit?: number },
  { payments: PendingBankTransferRow[]; count: number }
>(functions, "listPendingBankTransfers");

export interface ApproveBankTransferResponse {
  paymentId: string;
  invoiceReference: string;
  status: "approved";
  invoiceStatus: B2BInvoicePaymentStatus;
}

/** CF-105.9: Aprueba una transferencia declarada y descuenta deuda de la factura. */
export const approveBankTransferPaymentCallable = httpsCallable<
  { paymentId: string; reason?: string },
  ApproveBankTransferResponse
>(functions, "approveBankTransferPayment");

export interface RejectBankTransferResponse {
  paymentId: string;
  invoiceReference: string;
  status: "rejected";
  invoiceStatus: B2BInvoicePaymentStatus;
  notice?: "queued" | "failed" | "unaddressed" | "not-queued";
}

/** CF-105.9: Rechaza una transferencia declarada con motivo obligatorio y encola aviso. */
export const rejectBankTransferPaymentCallable = httpsCallable<
  { paymentId: string; reason: string },
  RejectBankTransferResponse
>(functions, "rejectBankTransferPayment");

export interface SettlementDisbursementRow {
  method: "cash" | "transfer";
  amount: number;
  reference: string;
  paidBy: string;
  paidAtMs: number;
}

export interface WeeklyDriverSettlementRow {
  settlementId: string;
  driverId: string;
  countryId: string | null;
  periodStart: number;
  periodEnd: number;
  currency: string;
  currencyDecimals: number;
  tripCount: number;
  gross: number;
  commission: number;
  net: number;
  paidAmount: number;
  remaining: number;
  status: "pending" | "partially_paid" | "paid";
  paidAtMs: number | null;
  disbursements: SettlementDisbursementRow[];
}

/** CF-105.8: Liquidación semanal 70/30. `weekStartMs` debe ser lunes 00:00:00.000 UTC. */
export const listWeeklyDriverSettlementsCallable = httpsCallable<
  { weekStartMs: number; limit?: number },
  { settlements: WeeklyDriverSettlementRow[]; count: number }
>(functions, "listWeeklyDriverSettlements");

/** CF-105.8: Registra dispersión manual (`cash` | `transfer`) con referencia obligatoria sin `/`. */
export const recordDriverSettlementPaymentCallable = httpsCallable<
  {
    settlementId: string;
    method: "cash" | "transfer";
    amount: number;
    reference: string;
  },
  {
    settlementId: string;
    outcome: "recorded" | "unchanged";
    paidAmount: number;
    status: "partially_paid" | "paid";
  }
>(functions, "recordDriverSettlementPayment");

export interface DriverHistorySettlementRow {
  settlementId: string;
  periodStart: number;
  periodEnd: number;
  net: number;
  paidAmount: number;
  status: "partially_paid" | "paid";
  disbursements: SettlementDisbursementRow[];
}

export interface DriverSettlementHistoryResponse {
  settlements: DriverHistorySettlementRow[];
  count: number;
  totals: {
    currency: string | null;
    currencyDecimals: number | null;
    net: number;
    paidAmount: number;
  };
}

/** CF-105.10: Histórico continuo de semanas pagadas o parciales de un conductor. */
export const listDriverSettlementHistoryCallable = httpsCallable<
  { driverId: string; limit?: number },
  DriverSettlementHistoryResponse
>(functions, "listDriverSettlementHistory");


/** CF-110: la única puerta que escribe `users/{uid}.role` (reemplaza el updateDoc del panel). */
export interface AssignUserRoleParams {
  userId: string;
  roleId: string;
}

export interface AssignUserRoleResponse {
  userId: string;
  roleId: string | null;
  roleName: string | null;
}

export const assignUserRoleCallable = httpsCallable<
  AssignUserRoleParams,
  AssignUserRoleResponse
>(functions, "assignUserRole");
