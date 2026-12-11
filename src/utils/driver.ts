import { getFirestore, doc, updateDoc } from "firebase/firestore";
import { firebaseApp } from "./firebase";
import { adminDeleteUserCallable } from "./functions";
import { Driver } from "../app/(DashboardLayout)/(Conductores)/_components/Riders";

export async function updateDriver(uid: string, data: Partial<Driver>) {
  const db = getFirestore(firebaseApp);
  const driverRef = doc(db, "drivers", uid);
  await updateDoc(driverRef, data);
}

/**
 * Elimina al conductor de forma integral vía Cloud Function `adminDeleteUser`
 * (Firebase Auth + users + drivers + wallets + reactivationTokens + RTDB)
 * para evitar cuentas huérfanas en Auth.
 */
export async function deleteDriver(uid: string) {
  await adminDeleteUserCallable({ userId: uid });
}
