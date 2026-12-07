import { currencyDigits, fixed, money } from "../../../shared/truecost";
import type { RoutePlan } from "../../../shared/saferoute";

export const duration = (seconds: number | null) => {
  if (seconds === null) return "Unknown";
  const minutes = Math.ceil(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
export const km = (metres: number) => `${(metres / 1000).toFixed(1)} km`;
export const placeName = (label: string) => label.split(",")[0].trim() || label;
export const statusLabel = {
  FEASIBLE: "Battery-feasible",
  UNCERTAIN: "Needs verification",
  NOT_FEASIBLE: "No feasible plan found",
};
export const price = (plan: RoutePlan) =>
  plan.charging_costs.length
    ? plan.charging_costs
        .map(
          (p) =>
            `${p.currency} ${p.currency in currencyDigits ? money(fixed(p.amount), p.currency as keyof typeof currencyDigits) : p.amount}`,
        )
        .join(" + ") +
      (plan.charging_cost_complete ? "" : " (partial subtotal)")
    : plan.stops.length
      ? "Unknown"
      : plan.battery_feasible
        ? "No charging required"
        : "Unknown";

export type JourneyResultsTab = "chargers" | "details" | "save" | "saved";
