import photoManifest from "./vehiclePhotoManifest.json" with { type: "json" };
/** Model-name picker only. Charging specifications come from the reviewed API catalogue.
 * Images are individually sourced reference photographs/product renders; never recolored substitutes.
 */
export type VehiclePhoto = {
  path: string;
  sourceUrl: string;
  sourcePage: string;
  credit: string;
  sha256: string;
  retrievedAt: string;
  width: number;
  height: number;
  reviewedModelLabel?: string;
};
export const vehiclePhotoFor = (id: string) =>
  (photoManifest as Record<string, VehiclePhoto>)[id];

export interface EVVehicleEntry {
  id: string;
  name: string;
  manufacturer: string;
  imageUrl: string;
  category: string; // maps to ev_categories: bicycle, scooter, motorcycle, rickshaw, hatchback, sedan, suv, etc.
  family: string; // two_wheeler | three_wheeler | four_wheeler | commercial
  region: string[];
}

export const manufacturerTabs = [
  "All",
  "Tata",
  "MG",
  "Hyundai",
  "Mahindra",
  "Ola Electric",
  "Ather",
  "Tesla",
  "BYD",
  "Mercedes",
  "BMW",
  "Audi",
  "Volvo",
  "Kia",
  "Mini",
  "Porsche",
  "Jaguar",
  "Rivian",
  "Bajaj",
  "TVS",
  "Hero Electric",
  "Revolt",
  "Piaggio",
  "Switch Mobility",
  "Euler Motors",
  "VinFast",
  "NIO",
  "Lucid",
  "Citroen",
  "Nissan",
  "Toyota",
  "Honda",
  "Peugeot",
  "Others",
] as const;

const img = (id: string) => vehiclePhotoFor(id)?.path ?? "";

export const vehicleDatabase: EVVehicleEntry[] = [
  // ═════════════════════════════════════════════════════════════
  // TATA MOTORS (India & Global) — Model-name choices
  // ═════════════════════════════════════════════════════════════
  {
    id: "tata-nexon-ev",
    name: "Tata Nexon EV",
    manufacturer: "Tata",
    imageUrl: img("tata-nexon-ev"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "tata-xpres-t-ev",
    name: "Tata Xpres-T EV",
    manufacturer: "Tata",
    imageUrl: img("tata-xpres-t-ev"),
    category: "sedan",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "tata-tigor-ev",
    name: "Tata Tigor EV",
    manufacturer: "Tata",
    imageUrl: img("tata-tigor-ev"),
    category: "sedan",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "tata-tiago-ev",
    name: "Tata Tiago EV",
    manufacturer: "Tata",
    imageUrl: img("tata-tiago-ev"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "tata-punch-ev",
    name: "Tata Punch EV",
    manufacturer: "Tata",
    imageUrl: img("tata-punch-ev"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "tata-curvv-ev",
    name: "Tata Curvv EV",
    manufacturer: "Tata",
    imageUrl: img("tata-curvv-ev"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "tata-harrier-ev",
    name: "Tata Harrier EV",
    manufacturer: "Tata",
    imageUrl: img("tata-harrier-ev"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "tata-ace-ev",
    name: "Tata Ace EV",
    manufacturer: "Tata",
    imageUrl: img("tata-ace-ev"),
    category: "delivery_van",
    family: "commercial",
    region: ["IN"],
  },
  {
    id: "tata-starbus-ev",
    name: "Tata Starbus EV",
    manufacturer: "Tata",
    imageUrl: img("tata-starbus-ev"),
    category: "bus",
    family: "commercial",
    region: ["IN"],
  },
  {
    id: "tata-prima-ev",
    name: "Tata Prima EV",
    manufacturer: "Tata",
    imageUrl: img("tata-prima-ev"),
    category: "truck",
    family: "commercial",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // MG (MORRIS GARAGES)
  // ═════════════════════════════════════════════════════════════
  {
    id: "mg-zs-ev",
    name: "MG ZS EV",
    manufacturer: "MG",
    imageUrl: img("mg-zs-ev"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN", "GLOBAL"],
  },
  {
    id: "mg-comet",
    name: "MG Comet EV",
    manufacturer: "MG",
    imageUrl: img("mg-comet"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "mg-windsor",
    name: "MG Windsor EV",
    manufacturer: "MG",
    imageUrl: img("mg-windsor"),
    category: "mpv",
    family: "four_wheeler",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // HYUNDAI
  // ═════════════════════════════════════════════════════════════
  {
    id: "hyundai-kona",
    name: "Hyundai Kona Electric",
    manufacturer: "Hyundai",
    imageUrl: img("hyundai-kona"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN", "GLOBAL"],
  },
  {
    id: "hyundai-ioniq-5",
    name: "Hyundai Ioniq 5",
    manufacturer: "Hyundai",
    imageUrl: img("hyundai-ioniq-5"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "hyundai-ioniq-6",
    name: "Hyundai Ioniq 6",
    manufacturer: "Hyundai",
    imageUrl: img("hyundai-ioniq-6"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "hyundai-creta-ev",
    name: "Hyundai Creta EV",
    manufacturer: "Hyundai",
    imageUrl: img("hyundai-creta-ev"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // MAHINDRA
  // ═════════════════════════════════════════════════════════════
  {
    id: "mahindra-e2o-plus",
    name: "Mahindra e2oPlus",
    manufacturer: "Mahindra",
    imageUrl: img("mahindra-e2o-plus"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "mahindra-e-verito",
    name: "Mahindra e-Verito",
    manufacturer: "Mahindra",
    imageUrl: img("mahindra-e-verito"),
    category: "sedan",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "mahindra-xuv400",
    name: "Mahindra XUV400",
    manufacturer: "Mahindra",
    imageUrl: img("mahindra-xuv400"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "mahindra-xev-9e",
    name: "Mahindra XEV 9e",
    manufacturer: "Mahindra",
    imageUrl: img("mahindra-xev-9e"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "mahindra-be-6e",
    name: "Mahindra BE 6e",
    manufacturer: "Mahindra",
    imageUrl: img("mahindra-be-6e"),
    category: "suv",
    family: "four_wheeler",
    region: ["IN"],
  },
  {
    id: "mahindra-treo",
    name: "Mahindra Treo",
    manufacturer: "Mahindra",
    imageUrl: img("mahindra-treo"),
    category: "rickshaw",
    family: "three_wheeler",
    region: ["IN"],
  },
  {
    id: "mahindra-treo-zor",
    name: "Mahindra Treo Zor",
    manufacturer: "Mahindra",
    imageUrl: img("mahindra-treo-zor"),
    category: "cargo_three_wheeler",
    family: "three_wheeler",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // OLA ELECTRIC — Real Authentic Photos
  // ═════════════════════════════════════════════════════════════
  {
    id: "ola-s1-pro",
    name: "Ola Electric S1 Pro",
    manufacturer: "Ola Electric",
    imageUrl: img("ola-s1-pro"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "ola-s1-air",
    name: "Ola Electric S1 Air",
    manufacturer: "Ola Electric",
    imageUrl: img("ola-s1-air"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "ola-s1-x-plus",
    name: "Ola Electric S1 X Plus",
    manufacturer: "Ola Electric",
    imageUrl: img("ola-s1-x-plus"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // ATHER ENERGY — Real Authentic Photos
  // ═════════════════════════════════════════════════════════════
  {
    id: "ather-450s",
    name: "Ather 450S",
    manufacturer: "Ather",
    imageUrl: img("ather-450s"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "ather-450x",
    name: "Ather 450X",
    manufacturer: "Ather",
    imageUrl: img("ather-450x"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "ather-rizta-s",
    name: "Ather Rizta S",
    manufacturer: "Ather",
    imageUrl: img("ather-rizta-s"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "ather-rizta",
    name: "Ather Rizta",
    manufacturer: "Ather",
    imageUrl: img("ather-rizta"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // TESLA
  // ═════════════════════════════════════════════════════════════
  {
    id: "tesla-model-y",
    name: "Tesla Model Y",
    manufacturer: "Tesla",
    imageUrl: img("tesla-model-y"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "tesla-model-3",
    name: "Tesla Model 3",
    manufacturer: "Tesla",
    imageUrl: img("tesla-model-3"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "tesla-model-s",
    name: "Tesla Model S",
    manufacturer: "Tesla",
    imageUrl: img("tesla-model-s"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "tesla-model-x",
    name: "Tesla Model X",
    manufacturer: "Tesla",
    imageUrl: img("tesla-model-x"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "tesla-cybertruck",
    name: "Tesla Cybertruck",
    manufacturer: "Tesla",
    imageUrl: img("tesla-cybertruck"),
    category: "truck",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "tesla-semi",
    name: "Tesla Semi",
    manufacturer: "Tesla",
    imageUrl: img("tesla-semi"),
    category: "truck",
    family: "commercial",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // BYD (BUILD YOUR DREAMS)
  // ═════════════════════════════════════════════════════════════
  {
    id: "byd-emax-7",
    name: "BYD eMax 7",
    manufacturer: "BYD",
    imageUrl: img("byd-emax-7"),
    category: "mpv",
    family: "four_wheeler",
    region: ["IN", "GLOBAL"],
  },
  {
    id: "byd-atto-3",
    name: "BYD Atto 3",
    manufacturer: "BYD",
    imageUrl: img("byd-atto-3"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "byd-seal",
    name: "BYD Seal",
    manufacturer: "BYD",
    imageUrl: img("byd-seal"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "byd-dolphin",
    name: "BYD Dolphin",
    manufacturer: "BYD",
    imageUrl: img("byd-dolphin"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "byd-han",
    name: "BYD Han",
    manufacturer: "BYD",
    imageUrl: img("byd-han"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "byd-tang",
    name: "BYD Tang",
    manufacturer: "BYD",
    imageUrl: img("byd-tang"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "byd-yuan-plus",
    name: "BYD Yuan Plus",
    manufacturer: "BYD",
    imageUrl: img("byd-yuan-plus"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "byd-atto-2",
    name: "BYD Atto 2",
    manufacturer: "BYD",
    imageUrl: img("byd-atto-2"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "byd-e6",
    name: "BYD e6 MPV",
    manufacturer: "BYD",
    imageUrl: img("byd-e6"),
    category: "mpv",
    family: "four_wheeler",
    region: ["IN", "GLOBAL"],
  },
  {
    id: "byd-k9",
    name: "BYD K9 Electric Bus",
    manufacturer: "BYD",
    imageUrl: img("byd-k9"),
    category: "bus",
    family: "commercial",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // MERCEDES-BENZ
  // ═════════════════════════════════════════════════════════════
  {
    id: "mercedes-eqs",
    name: "Mercedes-Benz EQS",
    manufacturer: "Mercedes",
    imageUrl: img("mercedes-eqs"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "mercedes-eqs-suv",
    name: "Mercedes-Benz EQS SUV",
    manufacturer: "Mercedes",
    imageUrl: img("mercedes-eqs-suv"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "mercedes-eqe",
    name: "Mercedes-Benz EQE",
    manufacturer: "Mercedes",
    imageUrl: img("mercedes-eqe"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "mercedes-eqb",
    name: "Mercedes-Benz EQB",
    manufacturer: "Mercedes",
    imageUrl: img("mercedes-eqb"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "mercedes-eqc",
    name: "Mercedes-Benz EQC",
    manufacturer: "Mercedes",
    imageUrl: img("mercedes-eqc"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "mercedes-eqv",
    name: "Mercedes-Benz EQV",
    manufacturer: "Mercedes",
    imageUrl: img("mercedes-eqv"),
    category: "mpv",
    family: "commercial",
    region: ["GLOBAL"],
  },
  {
    id: "mercedes-esprinter",
    name: "Mercedes-Benz eSprinter",
    manufacturer: "Mercedes",
    imageUrl: img("mercedes-esprinter"),
    category: "van",
    family: "commercial",
    region: ["GLOBAL"],
  },
  {
    id: "mercedes-evito",
    name: "Mercedes-Benz eVito",
    manufacturer: "Mercedes",
    imageUrl: img("mercedes-evito"),
    category: "van",
    family: "commercial",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // BMW
  // ═════════════════════════════════════════════════════════════
  {
    id: "bmw-i4",
    name: "BMW i4",
    manufacturer: "BMW",
    imageUrl: img("bmw-i4"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "bmw-ix",
    name: "BMW iX",
    manufacturer: "BMW",
    imageUrl: img("bmw-ix"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "bmw-ix3",
    name: "BMW iX3",
    manufacturer: "BMW",
    imageUrl: img("bmw-ix3"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "bmw-ix1",
    name: "BMW iX1",
    manufacturer: "BMW",
    imageUrl: img("bmw-ix1"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "bmw-ce-04",
    name: "BMW CE 04",
    manufacturer: "BMW",
    imageUrl: img("bmw-ce-04"),
    category: "scooter",
    family: "two_wheeler",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // AUDI
  // ═════════════════════════════════════════════════════════════
  {
    id: "audi-etron",
    name: "Audi e-tron",
    manufacturer: "Audi",
    imageUrl: img("audi-etron"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "audi-etron-gt",
    name: "Audi e-tron GT",
    manufacturer: "Audi",
    imageUrl: img("audi-etron-gt"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "audi-q4-etron",
    name: "Audi Q4 e-tron",
    manufacturer: "Audi",
    imageUrl: img("audi-q4-etron"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "audi-q8-etron",
    name: "Audi Q8 e-tron",
    manufacturer: "Audi",
    imageUrl: img("audi-q8-etron"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // VOLVO & POLESTAR
  // ═════════════════════════════════════════════════════════════
  {
    id: "volvo-xc40-recharge",
    name: "Volvo XC40 Recharge",
    manufacturer: "Volvo",
    imageUrl: img("volvo-xc40-recharge"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "volvo-c40-recharge",
    name: "Volvo C40 Recharge",
    manufacturer: "Volvo",
    imageUrl: img("volvo-c40-recharge"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "volvo-ex30",
    name: "Volvo EX30",
    manufacturer: "Volvo",
    imageUrl: img("volvo-ex30"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "volvo-ex90",
    name: "Volvo EX90",
    manufacturer: "Volvo",
    imageUrl: img("volvo-ex90"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "polestar-2",
    name: "Polestar 2",
    manufacturer: "Volvo",
    imageUrl: img("polestar-2"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // KIA
  // ═════════════════════════════════════════════════════════════
  {
    id: "kia-ev6",
    name: "Kia EV6",
    manufacturer: "Kia",
    imageUrl: img("kia-ev6"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "kia-ev9",
    name: "Kia EV9",
    manufacturer: "Kia",
    imageUrl: img("kia-ev9"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "kia-niro-ev",
    name: "Kia Niro EV",
    manufacturer: "Kia",
    imageUrl: img("kia-niro-ev"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "kia-ev5",
    name: "Kia EV5",
    manufacturer: "Kia",
    imageUrl: img("kia-ev5"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // MINI, PORSCHE & JAGUAR
  // ═════════════════════════════════════════════════════════════
  {
    id: "mini-cooper-se",
    name: "Mini Cooper SE",
    manufacturer: "Mini",
    imageUrl: img("mini-cooper-se"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "porsche-taycan",
    name: "Porsche Taycan",
    manufacturer: "Porsche",
    imageUrl: img("porsche-taycan"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "porsche-macan-ev",
    name: "Porsche Macan Electric",
    manufacturer: "Porsche",
    imageUrl: img("porsche-macan-ev"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "jaguar-i-pace",
    name: "Jaguar I-PACE",
    manufacturer: "Jaguar",
    imageUrl: img("jaguar-i-pace"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // RIVIAN
  // ═════════════════════════════════════════════════════════════
  {
    id: "rivian-r1s",
    name: "Rivian R1S",
    manufacturer: "Rivian",
    imageUrl: img("rivian-r1s"),
    category: "suv",
    family: "four_wheeler",
    region: ["US"],
  },
  {
    id: "rivian-r1t",
    name: "Rivian R1T",
    manufacturer: "Rivian",
    imageUrl: img("rivian-r1t"),
    category: "truck",
    family: "four_wheeler",
    region: ["US"],
  },
  {
    id: "rivian-edv",
    name: "Rivian Commercial EDV",
    manufacturer: "Rivian",
    imageUrl: img("rivian-edv"),
    category: "delivery_van",
    family: "commercial",
    region: ["US"],
  },

  // ═════════════════════════════════════════════════════════════
  // BAJAJ AUTO — Real Photos
  // ═════════════════════════════════════════════════════════════
  {
    id: "bajaj-chetak",
    name: "Bajaj Chetak",
    manufacturer: "Bajaj",
    imageUrl: img("bajaj-chetak"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "bajaj-re-ev",
    name: "Bajaj RE EV",
    manufacturer: "Bajaj",
    imageUrl: img("bajaj-re-ev"),
    category: "rickshaw",
    family: "three_wheeler",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // TVS MOTOR — Real Photos
  // ═════════════════════════════════════════════════════════════
  {
    id: "tvs-iqube",
    name: "TVS iQube",
    manufacturer: "TVS",
    imageUrl: img("tvs-iqube"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "tvs-iqube-st",
    name: "TVS iQube ST",
    manufacturer: "TVS",
    imageUrl: img("tvs-iqube-st"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // HERO ELECTRIC & HERO MOTOCORP — Real Photos
  // ═════════════════════════════════════════════════════════════
  {
    id: "hero-vida-v1",
    name: "Hero Vida V1",
    manufacturer: "Hero Electric",
    imageUrl: img("hero-vida-v1"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "hero-optima",
    name: "Hero Electric Optima",
    manufacturer: "Hero Electric",
    imageUrl: img("hero-optima"),
    category: "scooter",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "hero-lectro-c8",
    name: "Hero Lectro C8",
    manufacturer: "Hero Electric",
    imageUrl: img("hero-lectro-c8"),
    category: "bicycle",
    family: "two_wheeler",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // REVOLT & MOTORCYCLES — Real Photos
  // ═════════════════════════════════════════════════════════════
  {
    id: "revolt-rv400",
    name: "Revolt RV400",
    manufacturer: "Revolt",
    imageUrl: img("revolt-rv400"),
    category: "motorcycle",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "revolt-rv1",
    name: "Revolt RV1",
    manufacturer: "Revolt",
    imageUrl: img("revolt-rv1"),
    category: "motorcycle",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "ultraviolette-f77",
    name: "Ultraviolette F77",
    manufacturer: "Others",
    imageUrl: img("ultraviolette-f77"),
    category: "motorcycle",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "zero-sr-f",
    name: "Zero SR/F",
    manufacturer: "Others",
    imageUrl: img("zero-sr-f"),
    category: "motorcycle",
    family: "two_wheeler",
    region: ["US", "EU"],
  },
  {
    id: "harley-livewire",
    name: "Harley-Davidson LiveWire ONE",
    manufacturer: "Others",
    imageUrl: img("harley-livewire"),
    category: "motorcycle",
    family: "two_wheeler",
    region: ["US", "EU"],
  },

  // ═════════════════════════════════════════════════════════════
  // PIAGGIO — Real Photos
  // ═════════════════════════════════════════════════════════════
  {
    id: "vespa-elettrica",
    name: "Vespa Elettrica",
    manufacturer: "Piaggio",
    imageUrl: img("vespa-elettrica"),
    category: "scooter",
    family: "two_wheeler",
    region: ["EU", "US"],
  },
  {
    id: "piaggio-ape-electrik",
    name: "Piaggio Ape Electrik",
    manufacturer: "Piaggio",
    imageUrl: img("piaggio-ape-electrik"),
    category: "rickshaw",
    family: "three_wheeler",
    region: ["IN"],
  },
  {
    id: "piaggio-ape-e-xtra",
    name: "Piaggio Ape E-Xtra",
    manufacturer: "Piaggio",
    imageUrl: img("piaggio-ape-e-xtra"),
    category: "cargo_three_wheeler",
    family: "three_wheeler",
    region: ["IN"],
  },

  // ═════════════════════════════════════════════════════════════
  // COMMERCIAL & SMART MOBILITY SPECIALISTS
  // ═════════════════════════════════════════════════════════════
  {
    id: "switch-eiv12",
    name: "Switch EiV 12",
    manufacturer: "Switch Mobility",
    imageUrl: img("switch-eiv12"),
    category: "bus",
    family: "commercial",
    region: ["IN", "GLOBAL"],
  },
  {
    id: "euler-hiload",
    name: "Euler HiLoad EV",
    manufacturer: "Euler Motors",
    imageUrl: img("euler-hiload"),
    category: "cargo_three_wheeler",
    family: "three_wheeler",
    region: ["IN"],
  },
  {
    id: "niu-nqi-gts",
    name: "NIU NQi GTS",
    manufacturer: "Others",
    imageUrl: img("niu-nqi-gts"),
    category: "scooter",
    family: "two_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "energica-ego",
    name: "Energica Ego",
    manufacturer: "Others",
    imageUrl: img("energica-ego"),
    category: "motorcycle",
    family: "two_wheeler",
    region: ["EU", "US"],
  },
  {
    id: "emotorad-t-rex",
    name: "EMotorad T-Rex",
    manufacturer: "Others",
    imageUrl: img("emotorad-t-rex"),
    category: "bicycle",
    family: "two_wheeler",
    region: ["IN"],
  },
  {
    id: "specialized-turbo-vado",
    name: "Specialized Turbo Vado",
    manufacturer: "Others",
    imageUrl: img("specialized-turbo-vado"),
    category: "bicycle",
    family: "two_wheeler",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // GLOBAL PASSENGER EVS
  // ═════════════════════════════════════════════════════════════
  {
    id: "citroen-ec3",
    name: "Citroën ë-C3",
    manufacturer: "Citroen",
    imageUrl: img("citroen-ec3"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["IN", "EU"],
  },
  {
    id: "citroen-e-c4",
    name: "Citroën ë-C4",
    manufacturer: "Citroen",
    imageUrl: img("citroen-e-c4"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["EU"],
  },
  {
    id: "peugeot-e208",
    name: "Peugeot e-208",
    manufacturer: "Peugeot",
    imageUrl: img("peugeot-e208"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["EU"],
  },
  {
    id: "peugeot-e2008",
    name: "Peugeot e-2008",
    manufacturer: "Peugeot",
    imageUrl: img("peugeot-e2008"),
    category: "suv",
    family: "four_wheeler",
    region: ["EU"],
  },
  {
    id: "nissan-leaf",
    name: "Nissan Leaf",
    manufacturer: "Nissan",
    imageUrl: img("nissan-leaf"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "nissan-ariya",
    name: "Nissan Ariya",
    manufacturer: "Nissan",
    imageUrl: img("nissan-ariya"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "toyota-bz4x",
    name: "Toyota bZ4X",
    manufacturer: "Toyota",
    imageUrl: img("toyota-bz4x"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "honda-e",
    name: "Honda e",
    manufacturer: "Honda",
    imageUrl: img("honda-e"),
    category: "hatchback",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "honda-prologue",
    name: "Honda Prologue",
    manufacturer: "Honda",
    imageUrl: img("honda-prologue"),
    category: "suv",
    family: "four_wheeler",
    region: ["US"],
  },
  {
    id: "lucid-air",
    name: "Lucid Air",
    manufacturer: "Lucid",
    imageUrl: img("lucid-air"),
    category: "sedan",
    family: "four_wheeler",
    region: ["US", "GLOBAL"],
  },
  {
    id: "ford-mustang-mach-e",
    name: "Ford Mustang Mach-E",
    manufacturer: "Others",
    imageUrl: img("ford-mustang-mach-e"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "vw-id-buzz",
    name: "Volkswagen ID. Buzz",
    manufacturer: "Others",
    imageUrl: img("vw-id-buzz"),
    category: "mpv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "ford-e-transit",
    name: "Ford E-Transit",
    manufacturer: "Others",
    imageUrl: img("ford-e-transit"),
    category: "delivery_van",
    family: "commercial",
    region: ["GLOBAL"],
  },
  {
    id: "volvo-fe-electric",
    name: "Volvo FE Electric",
    manufacturer: "Volvo",
    imageUrl: img("volvo-fe-electric"),
    category: "truck",
    family: "commercial",
    region: ["GLOBAL"],
  },
  {
    id: "daimler-eactros",
    name: "Mercedes-Benz eActros",
    manufacturer: "Mercedes",
    imageUrl: img("daimler-eactros"),
    category: "truck",
    family: "commercial",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // NIO (Smart Electric Luxury Flagships)
  // ═════════════════════════════════════════════════════════════
  {
    id: "nio-et7",
    name: "NIO ET7",
    manufacturer: "NIO",
    imageUrl: img("nio-et7"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "nio-et5",
    name: "NIO ET5",
    manufacturer: "NIO",
    imageUrl: img("nio-et5"),
    category: "sedan",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "nio-es8",
    name: "NIO ES8",
    manufacturer: "NIO",
    imageUrl: img("nio-es8"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "nio-el8",
    name: "NIO EL8",
    manufacturer: "NIO",
    imageUrl: img("nio-el8"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // VINFAST
  // ═════════════════════════════════════════════════════════════
  {
    id: "vinfast-vf6",
    name: "VinFast VF 6",
    manufacturer: "VinFast",
    imageUrl: img("vinfast-vf6"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL", "IN"],
  },
  {
    id: "vinfast-vf8",
    name: "VinFast VF 8",
    manufacturer: "VinFast",
    imageUrl: img("vinfast-vf8"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },
  {
    id: "vinfast-vf9",
    name: "VinFast VF 9",
    manufacturer: "VinFast",
    imageUrl: img("vinfast-vf9"),
    category: "suv",
    family: "four_wheeler",
    region: ["GLOBAL"],
  },

  // ═════════════════════════════════════════════════════════════
  // GENERIC CUSTOM 2-WHEELER
  // ═════════════════════════════════════════════════════════════
  {
    id: "two-wheeler-generic",
    name: "Custom 2-Wheeler EV",
    manufacturer: "Others",
    imageUrl: img("two-wheeler-generic"),
    category: "scooter",
    family: "two_wheeler",
    region: ["GLOBAL"],
  },
];

export function searchVehicles(
  query: string,
  manufacturerFilter?: string,
  familyFilter?: string,
): EVVehicleEntry[] {
  let results = vehicleDatabase;

  if (manufacturerFilter && manufacturerFilter !== "All") {
    if (manufacturerFilter === "Others") {
      const knownManufacturers = manufacturerTabs.filter(
        (t) => t !== "All" && t !== "Others",
      );
      results = results.filter(
        (v) => !knownManufacturers.includes(v.manufacturer as never),
      );
    } else {
      results = results.filter((v) => v.manufacturer === manufacturerFilter);
    }
  }

  if (familyFilter) {
    results = results.filter((v) => v.family === familyFilter);
  }

  if (query.trim()) {
    const q = query.toLowerCase().trim();
    results = results.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.manufacturer.toLowerCase().includes(q) ||
        `${v.manufacturer} ${v.name}`.toLowerCase().includes(q) ||
        v.category.replace(/_/g, " ").toLowerCase().includes(q),
    );
  }

  return results;
}
