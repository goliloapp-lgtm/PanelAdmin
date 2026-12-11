import { getFirestore, doc, getDoc, updateDoc } from "firebase/firestore";
import { firebaseApp } from "@/utils/firebase";
import { adminDeleteUserCallable } from "@/utils/functions";

export async function getUserRole(uid: string): Promise<string | null> {
  const db = getFirestore(firebaseApp);
  const userRef = doc(db, "users", uid);
  const userSnap = await getDoc(userRef);

  if (userSnap.exists()) {
    const data = userSnap.data();
    return data.role || null;
  }
  return null;
}

export async function updateUser(uid: string, data: any) {
  const db = getFirestore(firebaseApp);
  const userRef = doc(db, "users", uid);
  await updateDoc(userRef, data);
}

/**
 * Elimina al usuario de forma integral vía Cloud Function `adminDeleteUser`
 * (Firebase Auth + registros asociados en Firestore/RTDB).
 */
export async function deleteUser(uid: string) {
  await adminDeleteUserCallable({ userId: uid });
}

export async function getUser(uid: string) {
    const db = getFirestore(firebaseApp);
    const userRef = doc(db, "users", uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
        return userSnap.data();
    }
    return null;
}