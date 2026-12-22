import { getDatabase, ref, remove } from "firebase/database";
import { firebaseApp } from "./firebase";

export async function deleteRider(driverId: string) {
  const db = getDatabase(firebaseApp);
  const riderRef = ref(db, `conductores_activos/${driverId}`);
  await remove(riderRef);
}
