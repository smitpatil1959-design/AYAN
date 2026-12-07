import {
  Bike,
  Bus,
  Car,
  CarFront,
  CarTaxiFront,
  CircleHelp,
  Forklift,
  Motorbike,
  TruckElectric,
  Van,
  createLucideIcon,
} from "lucide-react";
import type { LucideIcon, LucideProps } from "lucide-react";

const ElectricScooter = createLucideIcon("ElectricScooter", [
  [
    "path",
    { d: "M3 10h6M5 10v4h3l2 2h5l2-10h3M17 6l2 9", key: "seat-body-handlebar" },
  ],
  ["path", { d: "M2 15h5M17 15h5", key: "fenders" }],
  ["circle", { cx: "5", cy: "18", r: "2.5", key: "rear-wheel" }],
  ["circle", { cx: "19", cy: "18", r: "2.5", key: "front-wheel" }],
]);

// Three-wheelers need their own silhouette rather than a passenger-car symbol.
const AutoRickshaw = createLucideIcon("AutoRickshaw", [
  ["path", { d: "M5 10 7 4h10l2 6v8H5Z", key: "body" }],
  ["path", { d: "M7 4v6h10V4M5 14h14M12 14v4", key: "windows" }],
  ["path", { d: "M4 18v3h3v-3m10 0v3h3v-3", key: "rear-wheels" }],
  ["circle", { cx: "12", cy: "20", r: "2", key: "front-wheel" }],
]);
const CargoThreeWheeler = createLucideIcon("CargoThreeWheeler", [
  ["path", { d: "M2 7h11v10H2ZM13 10h5l3 4v3h-8M16 10v4h5", key: "body" }],
  ["circle", { cx: "5", cy: "19", r: "2", key: "rear-wheel" }],
  ["circle", { cx: "18", cy: "19", r: "2", key: "front-wheel" }],
  ["path", { d: "M3 4h9M5 4v3M10 4v3", key: "cargo" }],
]);
const Suv = createLucideIcon("Suv", [
  [
    "path",
    {
      d: "M2 11 5 5h11l4 6 2 2v5h-3M2 11v7h3m4 0h6M5 5h11M8 5v6h12M2 11h6M14 5v6",
      key: "body",
    },
  ],
  ["circle", { cx: "7", cy: "18", r: "2", key: "rear-wheel" }],
  ["circle", { cx: "17", cy: "18", r: "2", key: "front-wheel" }],
]);
const icons: Record<string, LucideIcon> = {
  bicycle: Bike,
  scooter: ElectricScooter,
  motorcycle: Motorbike,
  rickshaw: AutoRickshaw,
  passenger_auto: AutoRickshaw,
  cargo_three_wheeler: CargoThreeWheeler,
  hatchback: CarFront,
  sedan: Car,
  suv: Suv,
  taxi: CarTaxiFront,
  mpv: Van,
  van: Van,
  delivery_van: Van,
  bus: Bus,
  truck: TruckElectric,
  other_commercial: Forklift,
};

export function VehicleIcon({
  category,
  ...props
}: LucideProps & { category: string }) {
  const Icon = icons[category] ?? CircleHelp;
  return (
    <Icon
      {...props}
      aria-hidden="true"
      focusable="false"
      data-vehicle-category={category}
    />
  );
}
