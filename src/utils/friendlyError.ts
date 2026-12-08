/**
 * Convierte cualquier error técnico (Firebase Auth, Cloud Functions HttpsError,
 * Firestore, red o validaciones) en un mensaje claro, amable y en español
 * comprensible para cualquier usuario no técnico.
 */
/**
 * La negativa P4: la reserva no entra en el techo del centro de costo.
 *
 * El servidor la cuenta entera —techo, consumido, retenido y lo que pide la
 * reserva— en inglés y con el vocabulario del dominio. El operador necesita esos
 * cuatro números para decidir qué hacer, así que se leen del texto y se devuelven
 * en una frase: cuánto hay, cuánto se gastó, cuánto queda y cuánto pide este viaje.
 *
 * @param {string} combined El texto del servidor en minúsculas.
 * @return {string | undefined} La frase, o `undefined` si no es esta negativa.
 */
function resolveDashboardIsEn(explicit?: boolean): boolean {
  if (typeof explicit === "boolean") return explicit;
  try {
    if (typeof window !== "undefined") {
      return window.localStorage?.getItem("lilo_dashboard_lang") === "en";
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

function readCeilingRefusal(combined: string, isEn = false): string | undefined {
  if (!combined.includes("would be occupied against it")) return undefined;

  const number = "([0-9]+(?:\\.[0-9]+)?)";
  const pick = (pattern: string): number | undefined => {
    const match = new RegExp(pattern.replace("%s", number)).exec(combined);
    return match ? Number(match[1]) : undefined;
  };

  const needs = pick("needs %s");
  const ceiling = pick("ceiling is %s");
  const realised = pick("%s is realised") ?? 0;
  const reserved = pick("%s is reserved") ?? 0;
  const money = (value: number): string => `$${value.toFixed(2)}`;

  const head = isEn
    ? "This booking cannot be registered: it exceeds the cost center's spending cap"
    : "No se puede registrar esta reserva: supera el techo de consumo del centro de costo";

  if (needs === undefined || ceiling === undefined) {
    return `${head}.`;
  }

  const available = ceiling - realised - reserved;
  if (isEn) {
    return (
      `${head}. Cap ${money(ceiling)}, spent ${money(realised)}, ` +
      `reserved ${money(reserved)} — available ${money(available)} — and this ` +
      `booking requires ${money(needs)}. Raise the cost center cap, release a ` +
      "reservation, or choose a lower-cost service."
    );
  }
  return (
    `${head}. Techo ${money(ceiling)}, consumido ${money(realised)}, ` +
    `retenido ${money(reserved)} — disponibles ${money(available)} — y esta ` +
    `reserva pide ${money(needs)}. Subí el techo del centro de costo, liberá una ` +
    "reserva o elegí un servicio más económico."
  );
}

export function formatFriendlyError(
  err: unknown,
  fallbackMessage?: string,
  explicitIsEn?: boolean
): string {
  const isEn = resolveDashboardIsEn(explicitIsEn);
  const t = (es: string, en: string) => (isEn ? en : es);
  const resolvedFallback =
    fallbackMessage ||
    t(
      "No pudimos completar la operación en este momento. Por favor intenta nuevamente.",
      "We could not complete the operation right now. Please try again."
    );

  if (!err) return resolvedFallback;

  const serverDetail = readServerDetail((err as any)?.details);

  const rawMessage =
    typeof err === "string"
      ? err
      : typeof (err as any)?.message === "string"
      ? (err as any).message
      : "";
  const rawCode =
    typeof (err as any)?.code === "string" ? (err as any).code : "";
  const combined = `${rawCode} ${serverDetail} ${rawMessage}`.toLowerCase();

  // 0. Techo de consumo (P4)
  const ceilingRefusal = readCeilingRefusal(combined, isEn);
  if (ceilingRefusal !== undefined) return ceilingRefusal;

  // 1. Anticipación mínima de reserva
  if (
    combined.includes("minimumbookingleadminutes") ||
    combined.includes("leaves ") ||
    combined.includes("requires at least")
  ) {
    const reqMatch = rawMessage.match(/requires at least\s+(\d+)/i);
    const reqMinutes = reqMatch ? Number(reqMatch[1]) : 180;
    const hours = Math.round((reqMinutes / 60) * 10) / 10;
    const timeLabel =
      reqMinutes >= 60 && reqMinutes % 60 === 0
        ? isEn
          ? `${hours} ${hours === 1 ? "hour" : "hours"}`
          : `${hours} ${hours === 1 ? "hora" : "horas"}`
        : isEn
        ? `${reqMinutes} minutes`
        : `${reqMinutes} minutos`;
    return t(
      `La hora de salida seleccionada es muy próxima. Las reservas para esta empresa deben programarse con al menos ${timeLabel} de anticipación. Por favor elige una hora más tarde.`,
      `The selected departure time is too soon. Bookings for this company must be scheduled at least ${timeLabel} in advance. Please choose a later time.`
    );
  }

  // 2. Viajes inmediatos deshabilitados
  if (
    combined.includes("allowsimmediatetrips") ||
    combined.includes("immediate trip") ||
    combined.includes("inmediatos inhabilitados")
  ) {
    return t(
      "Esta empresa tiene habilitadas únicamente las reservas programadas. Por favor selecciona una fecha y hora de salida.",
      "This company only allows scheduled bookings. Please select a departure date and time."
    );
  }

  // 3. Presupuesto / Techo del centro de costo agotado
  if (
    combined.includes("resource-exhausted") ||
    combined.includes("budgetlimit") ||
    combined.includes("raise the ceiling") ||
    combined.includes("techo de consumo")
  ) {
    return t(
      "El centro de costo seleccionado ha alcanzado su presupuesto máximo disponible para este periodo.",
      "The selected cost center has reached its maximum budget for this period."
    );
  }

  // 4. Capacidad máxima de pasajeros (> 12)
  if (
    combined.includes("12 pasajeros") ||
    combined.includes("12 passengers") ||
    combined.includes("passengercount")
  ) {
    return t(
      "Para viajes de más de 12 pasajeros se requiere coordinación directa de flota especial.",
      "Trips for more than 12 passengers require direct special fleet coordination."
    );
  }

  // 5. Centro de costo requerido o inválido
  if (
    combined.includes("costcentre") ||
    combined.includes("costcenter") ||
    combined.includes("cost centre")
  ) {
    if (combined.includes("cost-centre-not-found") || combined.includes("does not hold")) {
      return t(
        `El centro de costo seleccionado no existe en la empresa: ${rawMessage.replace(/Nothing was written\.?/gi, "").trim()}`,
        `The selected cost center does not exist in the company: ${rawMessage.replace(/Nothing was written\.?/gi, "").trim()}`
      );
    }
    if (combined.includes("cost-centre-id-required") || (combined.includes("holds") && combined.includes("documents"))) {
      return t(
        "La empresa posee múltiples centros de costo. Por favor selecciona uno específico de la lista desplegable.",
        "The company has multiple cost centers. Please select a specific one from the dropdown."
      );
    }
    if (combined.includes("window-not-current") || combined.includes("budgetwindowstart")) {
      return t(
        `La ventana de facturación del centro de costo no está vigente para esta fecha: ${rawMessage.replace(/Nothing was written\.?/gi, "").trim()}`,
        `The cost center billing window is not active for this date: ${rawMessage.replace(/Nothing was written\.?/gi, "").trim()}`
      );
    }
    if (combined.includes("cost-centre-inactive")) {
      return t(
        "El centro de costo seleccionado está inactivo o retirado.",
        "The selected cost center is inactive or retired."
      );
    }
    if (combined.includes("no-cost-centre") || combined.includes("no document")) {
      return t(
        "La empresa seleccionada no tiene ningún centro de costo registrado en su expediente corporativo.",
        "The selected company does not have any registered cost center."
      );
    }
    return t(
      `Centro de costo inválido: ${rawMessage.replace(/Nothing was written\.?/gi, "").trim()}`,
      `Invalid cost center: ${rawMessage.replace(/Nothing was written\.?/gi, "").trim()}`
    );
  }

  // 6. Viajero corporativo requerido o inactivo
  if (combined.includes("traveller")) {
    return t(
      "Por favor selecciona un pasajero corporativo activo de la empresa.",
      "Please select an active corporate traveler from the company."
    );
  }

  // 6b. Flota vehicular y distancia de ruta
  if (combined.includes("no active vehicle") || combined.includes("load fleet first")) {
    return t(
      "No hay vehículos activos registrados en la flota de El Salvador para atender este traslado corporativo.",
      "There are no active vehicles in the El Salvador fleet to serve this corporate ride."
    );
  }
  if (combined.includes("summed distance") || combined.includes("not above zero") || combined.includes("zero-distance")) {
    return t(
      "La distancia total de la ruta debe ser mayor a 0 km. Por favor verifica las coordenadas de origen y destino.",
      "Total route distance must be greater than 0 km. Please verify origin and destination coordinates."
    );
  }
  if (combined.includes("do not fit in any vehicle")) {
    return t(
      "La cantidad de pasajeros seleccionada excede la capacidad de la flota vehicular disponible en El Salvador.",
      "The selected passenger count exceeds the available vehicle fleet capacity in El Salvador."
    );
  }

  // 7. Tarifas y categorías vehiculares
  if (
    combined.includes("object keyed by categoryid") ||
    combined.includes('requires "farerates"')
  ) {
    return t(
      "El formato de tarifas por categoría (fareRates) es inválido: debe enviarse como un mapa por categoría.",
      "The category rate map (fareRates) is invalid: it must be sent as an object keyed by category."
    );
  }

  const invalidB2BCategoryMatch = rawMessage.match(
    /fareRates\.([^\s]+)\s+is not a b2b-enabled category/i
  );
  if (invalidB2BCategoryMatch || combined.includes("not a b2b-enabled category")) {
    const categoryName = invalidB2BCategoryMatch?.[1];
    return categoryName
      ? t(
          `La categoría "${categoryName}" no está habilitada para operación corporativa B2B.`,
          `Category "${categoryName}" is not enabled for B2B corporate operations.`
        )
      : t(
          "La categoría seleccionada no está habilitada para operación corporativa B2B.",
          "The selected category is not enabled for B2B corporate operations."
        );
  }

  const invalidRateMatch = rawMessage.match(/fareRates\.([^\s]+)\s+is\b/i);
  if (
    combined.includes("not a rate greater than zero") ||
    (combined.includes("farerates.") && combined.includes("greater than zero"))
  ) {
    const categoryName = invalidRateMatch?.[1];
    return categoryName
      ? t(
          `La tarifa por km para "${categoryName}" debe ser un número mayor a $0.00.`,
          `The per-km rate for "${categoryName}" must be a number greater than $0.00.`
        )
      : t(
          "La tarifa por km debe ser un número mayor a $0.00.",
          "The per-km rate must be a number greater than $0.00."
        );
  }

  if (
    combined.includes("categoryid") ||
    combined.includes("vehicle category") ||
    combined.includes("farerate")
  ) {
    return t(
      "No se pudo calcular la tarifa para la categoría de vehículo seleccionada.",
      "Could not calculate the fare for the selected vehicle category."
    );
  }

  // 8. Cancelación no permitida por estado del viaje
  if (
    combined.includes("cannot be cancelled") ||
    combined.includes("cannot be canceled") ||
    combined.includes("already in progress") ||
    combined.includes("already completed") ||
    combined.includes("is cancelled by the trip path") ||
    combined.includes("nothing left to cancel")
  ) {
    return t(
      "No es posible cancelar este traslado porque ya se encuentra en curso o ya fue finalizado.",
      "This ride cannot be cancelled because it is already in progress or completed."
    );
  }

  // 8b. Compuerta de documentos de membresía y verificación
  if (combined.includes("has documents that are not accepted")) {
    const unacceptedMatch = rawMessage.match(
      /has documents that are not accepted:\s*([^.]+)\./i
    );
    const docsList = unacceptedMatch?.[1]?.trim();
    return docsList
      ? t(
          `No se puede aprobar al conductor mientras queden documentos sin aceptar: ${docsList}. Revisa y acepta cada documento uno por uno antes de verificar.`,
          `Driver cannot be approved while documents remain unaccepted: ${docsList}. Review and accept each document individually before verifying.`
        )
      : t(
          "No se puede aprobar al conductor mientras queden documentos sin aceptar. Revisa y acepta cada documento uno por uno.",
          "Driver cannot be approved while documents remain unaccepted. Review and accept each document individually."
        );
  }

  if (combined.includes("missing") && combined.includes("required document")) {
    const missingMatch = rawMessage.match(
      /missing\s+\d+\s+required document\(s\)\s+for\s+[^:]+:\s*([^.]+)\./i
    );
    const docsList = missingMatch?.[1]?.trim();
    return docsList
      ? t(
          `Faltan documentos obligatorios aceptados en la membresía del conductor: ${docsList}. Revisa y acepta cada documento antes de aprobar.`,
          `Missing required accepted documents in driver membership: ${docsList}. Review and accept each document before approving.`
        )
      : t(
          "Faltan documentos obligatorios aceptados en la membresía del conductor. Revisa y acepta cada documento antes de aprobar.",
          "Missing required accepted documents in driver membership. Review and accept each document before approving."
        );
  }

  // 8c. Circuito Hito 4
  if (
    (combined.includes("already decided") ||
      combined.includes("already approved") ||
      combined.includes("already rejected") ||
      combined.includes("already paid")) &&
    (combined.includes("payment") || combined.includes("transfer") || combined.includes("invoice"))
  ) {
    return t(
      "Esta transferencia o factura ya fue decidida por otro administrador. Refrescando bandeja...",
      "This transfer or invoice has already been decided by another administrator. Refreshing queue..."
    );
  }

  if (combined.includes("weekstartms") || (combined.includes("monday") && combined.includes("utc"))) {
    return t(
      "La semana de liquidación debe iniciar exactamente en lunes 00:00 UTC.",
      "The settlement week must start exactly on Monday 00:00 UTC."
    );
  }

  if (
    combined.includes("slash") ||
    (combined.includes("reference") && combined.includes("contain"))
  ) {
    return t(
      "La referencia de pago es obligatoria y no puede contener barras ('/').",
      "The payment reference is required and cannot contain slashes ('/')."
    );
  }

  if (
    (combined.includes("exceeds") || combined.includes("remaining")) &&
    (combined.includes("settlement") || combined.includes("disbursement") || combined.includes("liquidac"))
  ) {
    return t(
      "El monto ingresado supera el saldo pendiente de liquidar al conductor o la semana cambió. Refrescando fila...",
      "The entered amount exceeds the driver's remaining settlement balance or the week changed. Refreshing row..."
    );
  }

  // 9. Conductor o vehículo no disponible
  if (
    combined.includes("vehicle") ||
    combined.includes("driver") ||
    combined.includes("conductor")
  ) {
    if (
      combined.includes("not available") ||
      combined.includes("already assigned") ||
      combined.includes("eligible")
    ) {
      return t(
        "El conductor o vehículo seleccionado no está disponible en este momento. Por favor elige otra unidad.",
        "The selected driver or vehicle is currently unavailable. Please choose another unit."
      );
    }
  }

  // 10. Errores de inicio de sesión y autenticación
  if (
    combined.includes("auth/invalid-credential") ||
    combined.includes("auth/wrong-password") ||
    combined.includes("auth/user-not-found")
  ) {
    return t(
      "El correo electrónico o la contraseña no son correctos. Por favor verifica tus datos.",
      "The email or password is incorrect. Please check your credentials."
    );
  }

  if (combined.includes("unauthenticated") || combined.includes("authenticated caller")) {
    return t(
      "Tu sesión ha expirado. Por favor vuelve a iniciar sesión.",
      "Your session has expired. Please sign in again."
    );
  }

  // 11. Permisos y Doble Validación
  if (
    combined.includes("countryids") ||
    combined.includes("token declares none (countryids)")
  ) {
    return t(
      "Tu cuenta de administrador no tiene asignado ningún país de operación ('countryIds'). Solicita a un Super Administrador que configure tus países autorizados.",
      "Your administrator account has no assigned operating country ('countryIds'). Ask a Super Admin to configure your authorized countries."
    );
  }

  if (combined.includes("does not operate in the country")) {
    return t(
      "No tienes autorización para gestionar conductores o membresías fuera de tus países asignados en plataforma.",
      "You are not authorized to manage drivers or memberships outside your assigned platform countries."
    );
  }

  if (
    combined.includes("four eyes") ||
    combined.includes("different administrator must approve") ||
    combined.includes("cuatro ojos")
  ) {
    return t(
      "Por política de doble validación (cuatro ojos), esta reserva de plataforma debe ser aprobada por otro administrador diferente a quien la creó.",
      "Under four-eyes validation policy, this platform booking must be approved by a different administrator than the one who created it."
    );
  }

  if (
    combined.includes("only the assigned driver") ||
    combined.includes("assigned driver only")
  ) {
    return t(
      "Solo el conductor asignado desde la App Driver puede ejecutar esta acción.",
      "Only the assigned driver from the Driver App can perform this action."
    );
  }

  if (
    combined.includes("only a super-admin may verify") ||
    combined.includes("only a super-admin may approve") ||
    combined.includes("only a super-admin may review")
  ) {
    return t(
      "Esta acción requiere permisos de Super Administrador de plataforma. Tu cuenta tiene rol Admin de país pero no el permiso superAdmin necesario.",
      "This action requires platform Super Admin permissions. Your account has a Country Admin role without superAdmin privileges."
    );
  }

  if (
    combined.includes("permission-denied") ||
    combined.includes("insufficient permissions") ||
    combined.includes("[403]")
  ) {
    return t(
      "No tienes permisos suficientes para realizar esta acción.",
      "You do not have sufficient permissions to perform this action."
    );
  }

  // 12. Registro no encontrado
  if (
    (combined.includes("riderequests") || combined.includes("rideRequests")) &&
    (combined.includes("does not exist") || combined.includes("not-found"))
  ) {
    return t(
      "El viaje aún no existe en tiempo real (la reserva programada aún debe ser despachada por el conductor desde la App Driver).",
      "The live trip does not exist yet (the scheduled booking still needs to be dispatched by the driver from the Driver App)."
    );
  }

  if (
    combined.includes("not-found") ||
    combined.includes("does not exist") ||
    combined.includes("disappeared") ||
    combined.includes("[404]")
  ) {
    return t(
      "No encontramos el registro solicitado o fue modificado recientemente.",
      "We could not find the requested record or it was recently modified."
    );
  }

  // 13. Red / Conexión
  if (
    combined.includes("network-request-failed") ||
    combined.includes("failed to fetch") ||
    combined.includes("networkerror") ||
    combined.includes("deadline-exceeded") ||
    combined.includes("unavailable")
  ) {
    return t(
      "Hay un problema temporal de conexión a internet. Intenta nuevamente en unos segundos.",
      "There is a temporary internet connection issue. Please try again in a few seconds."
    );
  }

  if (serverDetail) return serverDetail;

  const cleanedSpanish = rawMessage
    .replace(/\[4\d\d\]|\[5\d\d\]/g, "")
    .replace(/\((?:CF|LO|D)-\d+(?:\.\d+)?\)/gi, "")
    .replace(/Nothing was written\.?/gi, "")
    .replace(/Firebase:\s*Error\s*\([^)]+\)\.?/gi, "")
    .trim();

  const looksTechnicalOrEnglish =
    /requires|must be|nothing was written|httpserror|firebase|invalid-argument|failed-precondition|already-exists|undefined|null|uid|callable|collection|document|\[4\d\d\]|\[5\d\d\]/i.test(
      rawMessage
    );

  if (!isEn && !looksTechnicalOrEnglish && cleanedSpanish.length > 4) {
    return cleanedSpanish;
  }

  if (rawMessage && rawMessage.length > 5) {
    const compact = rawMessage
      .replace(/Nothing was written\.?/gi, "")
      .replace(/Firebase:\s*Error\s*\([^)]+\)\.?/gi, "")
      .trim();
    return `${resolvedFallback}: ${compact}`;
  }

  return resolvedFallback;
}

/**
 * Texto accionable que un callable adjuntó en `HttpsError.details`.
 *
 * El backend nombra el motivo ahí y no en `message`: `no-cost-centre`,
 * `ceiling-reached`, `realise-exceeds-reserved`, o el campo que el rechazo
 * nombra (`invalid-argument`). Antes este helper sólo miraba `message` y `code`,
 * así que ese motivo se perdía y la pantalla mostraba un texto genérico.
 *
 * Acepta la cadena tal cual o el objeto que traiga el servidor, y devuelve el
 * primer valor de texto útil: `message` (el texto largo que nombra el documento
 * y el campo), `reason` (el código de la negativa) o `field` (el campo
 * rechazado). No traduce ni resume: el texto del servidor se usa tal cual.
 */
function readServerDetail(details: unknown): string {
  if (typeof details === "string") return details.trim();
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return "";
  }
  const record = details as Record<string, unknown>;
  for (const key of ["message", "reason", "field"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return "";
}
