export const SECTORS = [
  "Technology",
  "Healthcare",
  "Financials",
  "Energy",
  "Consumer",
  "Industrials",
  "Utilities",
  "Real Estate",
  "Materials",
  "Communication",
  "Other",
] as const;

export type Sector = (typeof SECTORS)[number];

type Range = readonly [from: number, to: number, sector: Sector];

// 4-digit SIC ranges (inclusive) that beat the 2-digit group. A coarse group is not enough:
// "Manufacturing" mixes chips, drugs and food.
const OVERRIDES: readonly Range[] = [
  [2833, 2836, "Healthcare"], // drugs, biologicals
  [2844, 2844, "Consumer"], // perfumes and cosmetics
  [3570, 3579, "Technology"], // computers and office equipment
  [3661, 3679, "Technology"], // communications gear, electronic components, chips
  [3711, 3716, "Consumer"], // motor vehicles
  [3841, 3845, "Healthcare"], // medical instruments
  [4950, 4959, "Industrials"], // sanitary services
  [6798, 6798, "Real Estate"], // REITs
  [7370, 7379, "Technology"], // software and computer services
];

// 2-digit SIC major groups (inclusive).
const GROUPS: readonly Range[] = [
  [1, 9, "Consumer"], // agriculture, forestry, fishing
  [10, 10, "Materials"], // metal mining
  [12, 13, "Energy"], // coal, oil and gas
  [14, 14, "Materials"], // nonmetallic minerals
  [15, 17, "Industrials"], // construction
  [20, 23, "Consumer"], // food, tobacco, textiles, apparel
  [24, 24, "Materials"], // lumber
  [25, 25, "Consumer"], // furniture
  [26, 26, "Materials"], // paper
  [27, 27, "Communication"], // printing and publishing
  [28, 28, "Materials"], // chemicals
  [29, 29, "Energy"], // petroleum refining
  [30, 30, "Materials"], // rubber and plastics
  [31, 31, "Consumer"], // leather
  [32, 33, "Materials"], // stone, glass, primary metals
  [34, 35, "Industrials"], // fabricated metal, industrial machinery
  [36, 36, "Technology"], // electronic equipment
  [37, 38, "Industrials"], // transportation equipment, instruments
  [39, 39, "Consumer"], // miscellaneous manufacturing
  [40, 47, "Industrials"], // transportation
  [48, 48, "Communication"], // telephone, broadcasting
  [49, 49, "Utilities"], // electric, gas, water
  [50, 50, "Industrials"], // wholesale, durable goods
  [51, 59, "Consumer"], // wholesale nondurable, retail
  [60, 64, "Financials"], // banks, brokers, insurance
  [65, 65, "Real Estate"],
  [67, 67, "Financials"], // holding and investment offices
  [70, 72, "Consumer"], // hotels, personal services
  [73, 73, "Industrials"], // business services
  [78, 78, "Communication"], // motion pictures
  [79, 79, "Consumer"], // amusement and recreation
  [80, 80, "Healthcare"], // health services
  [82, 82, "Consumer"], // education
  [87, 87, "Industrials"], // engineering and management services
];

function lookup(table: readonly Range[], code: number): Sector | undefined {
  return table.find(([from, to]) => code >= from && code <= to)?.[2];
}

/**
 * Maps an EDGAR SIC code to a coarse sector: 4-digit overrides first, then the 2-digit major
 * group. A valid code with no mapping is "Other". A missing or malformed code is null
 * (unclassified), because EDGAR sometimes has none.
 */
export function sicToSector(sic: string | null | undefined): Sector | null {
  const trimmed = sic?.trim() ?? "";
  if (!/^\d{4}$/.test(trimmed)) return null;
  const code = Number(trimmed);
  return lookup(OVERRIDES, code) ?? lookup(GROUPS, Math.floor(code / 100)) ?? "Other";
}
