import {
  addDoc,
  collection,
  doc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/utils/firebase";
import { queryScopedCollection } from "@/utils/adminCheck";

export interface DriverVehicleRecord {
  id: string;
  driverId: string;
  countryId?: string;
  brand?: string;
  model?: string;
  plate?: string;
  plateKey?: string;
  color?: string;
  year?: number;
  categoryId?: string;
  maxPassengers?: number;
  isPrimary?: boolean;
  active?: boolean;
}

export function normalizePlateKey(plate: string): string {
  return plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function pickPrimaryActiveVehicle(
  vehicles: DriverVehicleRecord[]
): DriverVehicleRecord | null {
  const active = vehicles.filter((v) => v.active !== false);
  if (active.length === 0) return null;
  return active.find((v) => v.isPrimary) ?? active[0];
}

export async function fetchDriverVehiclesForAdmin(driverId: string): Promise<{
  vehicles: DriverVehicleRecord[];
  primaryVehicle: DriverVehicleRecord | null;
}> {
  if (!driverId) return { vehicles: [], primaryVehicle: null };
  const raw = await queryScopedCollection("vehicles", [
    where("driverId", "==", driverId),
  ]);
  const vehicles = raw
    .map((item: any) => ({ ...item, id: item.id } as DriverVehicleRecord))
    .filter((v) => v.active !== false);
  return {
    vehicles,
    primaryVehicle: pickPrimaryActiveVehicle(vehicles),
  };
}

export async function syncDriverPrimaryVehicle(params: {
  driverId: string;
  countryId: string;
  primaryVehicle: DriverVehicleRecord | null;
  plate?: string;
  brand?: string;
  model?: string;
  color?: string;
  year?: number;
}): Promise<void> {
  const cleanPlate = (params.plate ?? "").trim().toUpperCase();
  const cleanBrand = (params.brand ?? "").trim();
  const cleanModel = (params.model ?? "").trim();
  const cleanColor = (params.color ?? "").trim();
  const plateKey = cleanPlate ? normalizePlateKey(cleanPlate) : "";

  if (!cleanPlate && !cleanBrand && !cleanModel) return;

  if (params.primaryVehicle?.id) {
    const updatePayload: Record<string, any> = {
      updatedAt: new Date(),
    };
    if (cleanPlate) {
      updatePayload.plate = cleanPlate;
      updatePayload.plateKey = plateKey;
    }
    if (cleanBrand) {
      updatePayload.brand = cleanBrand;
    }
    if (cleanModel) {
      updatePayload.model = cleanModel;
    }
    if (cleanColor) {
      updatePayload.color = cleanColor;
    }
    if (typeof params.year === "number" && Number.isInteger(params.year)) {
      updatePayload.year = params.year;
    }
    await updateDoc(doc(db, "vehicles", params.primaryVehicle.id), updatePayload);
    return;
  }

  // Si el conductor aún no tenía documento en `vehicles` y el admin completa placa/marca/modelo, lo creamos.
  if (cleanPlate && cleanBrand && cleanModel) {
    const countryCode = (params.countryId || "sv").trim().toLowerCase();
    await addDoc(collection(db, "vehicles"), {
      driverId: params.driverId,
      countryId: countryCode,
      brand: cleanBrand,
      model: cleanModel,
      plate: cleanPlate,
      plateKey,
      ...(cleanColor ? { color: cleanColor } : {}),
      ...(typeof params.year === "number" && Number.isInteger(params.year)
        ? { year: params.year }
        : {}),
      categoryId: "sin-categoria",
      isPrimary: true,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
}
