export interface IndianPlace {
  id: string;
  name: string;
  label: string;
  state: string;
  district: string;
  lat: number;
  lon: number;
}
export function normalizePlaceText(value: string) {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}
