import type { IndianPlace } from "../../../shared/places";
import { readStations } from "./data";
/** Explicit Search/Enter only; no per-keystroke provider requests. */
export async function searchIndianPlaces(
  value: string,
): Promise<IndianPlace[]> {
  if (value.trim().length < 3) return [];
  return readStations<IndianPlace[]>(
    "/stations/places?q=" + encodeURIComponent(value.trim()),
  );
}
