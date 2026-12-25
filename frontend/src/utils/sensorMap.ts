// Physical sensor dictionary for the 14 informative NASA C-MAPSS channels (FD001).
// Nominal baselines are the real FD001 first-10-cycle averages across the training fleet.
// Slider bounds cover the observed FD001 sensor range with a small operational margin.

export type SensorGroup = "HPC" | "LPT" | "Fan & Core" | "Fuel & Bleed";

export type SensorMeta = {
  key: string;
  label: string;
  short: string;
  subsystem: string;
  group: SensorGroup;
  units: string;
  direction: "rising" | "falling";
  nominal: number;
  min: number;
  max: number;
  step: number;
  decimals: number;
  /** Relative deviation from nominal (%) that marks a channel as drifting (≈2.5σ of healthy data). */
  driftThresholdPct: number;
  /** Relative weight in the offline heuristic preview (fallbackEngine.ts). */
  heuristicWeight: number;
};

export const SUBSYSTEM_GROUPS: SensorGroup[] = ["HPC", "LPT", "Fan & Core", "Fuel & Bleed"];

export const GROUP_LABELS: Record<SensorGroup, string> = {
  HPC: "HPC — High-Pressure Compressor",
  LPT: "LPT — Low-Pressure Turbine",
  "Fan & Core": "Fan & Core",
  "Fuel & Bleed": "Fuel & Bleed",
};

export const SENSORS: SensorMeta[] = [
  {
    key: "s_3",
    label: "Total temperature at HPC outlet (T30)",
    short: "T30",
    subsystem: "High-Pressure Compressor",
    group: "HPC",
    units: "°R",
    direction: "rising",
    nominal: 1586.8009,
    min: 1565,
    max: 1625,
    step: 0.5,
    decimals: 2,
    driftThresholdPct: 1.0,
    heuristicWeight: 1.0,
  },
  {
    key: "s_7",
    label: "Total pressure at HPC outlet (P30)",
    short: "P30",
    subsystem: "High-Pressure Compressor",
    group: "HPC",
    units: "psia",
    direction: "falling",
    nominal: 553.9578,
    min: 548,
    max: 558,
    step: 0.1,
    decimals: 2,
    driftThresholdPct: 0.4,
    heuristicWeight: 1.0,
  },
  {
    key: "s_11",
    label: "Static pressure at HPC outlet (Ps30)",
    short: "Ps30",
    subsystem: "High-Pressure Compressor",
    group: "HPC",
    units: "psia",
    direction: "rising",
    nominal: 47.35,
    min: 46.5,
    max: 49.0,
    step: 0.02,
    decimals: 2,
    driftThresholdPct: 1.4,
    heuristicWeight: 1.5,
  },
  {
    key: "s_4",
    label: "Total temperature at LPT outlet (T50)",
    short: "T50",
    subsystem: "Low-Pressure Turbine",
    group: "LPT",
    units: "°R",
    direction: "rising",
    nominal: 1402.6454,
    min: 1375,
    max: 1450,
    step: 1,
    decimals: 2,
    driftThresholdPct: 1.6,
    heuristicWeight: 1.3,
  },
  {
    key: "s_20",
    label: "HPT coolant bleed (W31)",
    short: "W31",
    subsystem: "High-Pressure Turbine",
    group: "LPT",
    units: "lbm/s",
    direction: "falling",
    nominal: 38.9355,
    min: 38.0,
    max: 39.6,
    step: 0.02,
    decimals: 3,
    driftThresholdPct: 1.2,
    heuristicWeight: 0.7,
  },
  {
    key: "s_21",
    label: "LPT coolant bleed (W32)",
    short: "W32",
    subsystem: "Low-Pressure Turbine",
    group: "LPT",
    units: "lbm/s",
    direction: "falling",
    nominal: 23.3621,
    min: 22.8,
    max: 23.7,
    step: 0.01,
    decimals: 3,
    driftThresholdPct: 1.2,
    heuristicWeight: 0.7,
  },
  {
    key: "s_2",
    label: "Total temperature at LPC outlet (T24)",
    short: "T24",
    subsystem: "Low-Pressure Compressor",
    group: "Fan & Core",
    units: "°R",
    direction: "rising",
    nominal: 642.3736,
    min: 641,
    max: 645,
    step: 0.02,
    decimals: 2,
    driftThresholdPct: 0.2,
    heuristicWeight: 0.8,
  },
  {
    key: "s_8",
    label: "Physical fan speed (Nf)",
    short: "Nf",
    subsystem: "Fan",
    group: "Fan & Core",
    units: "rpm",
    direction: "rising",
    nominal: 2388.0576,
    min: 2387.5,
    max: 2389,
    step: 0.02,
    decimals: 2,
    driftThresholdPct: 0.02,
    heuristicWeight: 0.2,
  },
  {
    key: "s_9",
    label: "Physical core speed (Nc)",
    short: "Nc",
    subsystem: "Core",
    group: "Fan & Core",
    units: "rpm",
    direction: "rising",
    nominal: 9055.9851,
    min: 9000,
    max: 9300,
    step: 5,
    decimals: 1,
    driftThresholdPct: 0.6,
    heuristicWeight: 0.8,
  },
  {
    key: "s_13",
    label: "Corrected fan speed (NRf)",
    short: "NRf",
    subsystem: "Fan",
    group: "Fan & Core",
    units: "rpm",
    direction: "rising",
    nominal: 2388.0557,
    min: 2387.5,
    max: 2389,
    step: 0.02,
    decimals: 2,
    driftThresholdPct: 0.02,
    heuristicWeight: 0.2,
  },
  {
    key: "s_14",
    label: "Corrected core speed (NRc)",
    short: "NRc",
    subsystem: "Core",
    group: "Fan & Core",
    units: "rpm",
    direction: "rising",
    nominal: 8137.3254,
    min: 8080,
    max: 8320,
    step: 5,
    decimals: 1,
    driftThresholdPct: 0.6,
    heuristicWeight: 0.6,
  },
  {
    key: "s_15",
    label: "Bypass ratio (BPR)",
    short: "BPR",
    subsystem: "Bypass Duct",
    group: "Fan & Core",
    units: "ratio",
    direction: "rising",
    nominal: 8.418,
    min: 8.3,
    max: 8.62,
    step: 0.005,
    decimals: 4,
    driftThresholdPct: 1.1,
    heuristicWeight: 0.8,
  },
  {
    key: "s_12",
    label: "Ratio of fuel flow to Ps30 (phi)",
    short: "phi",
    subsystem: "Combustor / Fuel",
    group: "Fuel & Bleed",
    units: "pps/psi",
    direction: "falling",
    nominal: 521.9207,
    min: 518,
    max: 524,
    step: 0.05,
    decimals: 2,
    driftThresholdPct: 0.35,
    heuristicWeight: 0.9,
  },
  {
    key: "s_17",
    label: "Bleed enthalpy (htBleed)",
    short: "htBleed",
    subsystem: "Bleed System",
    group: "Fuel & Bleed",
    units: "—",
    direction: "rising",
    nominal: 392.253,
    min: 385,
    max: 403,
    step: 0.5,
    decimals: 1,
    driftThresholdPct: 1.0,
    heuristicWeight: 0.6,
  },
];

export const SENSOR_BY_KEY: Record<string, SensorMeta> = Object.fromEntries(
  SENSORS.map((sensor) => [sensor.key, sensor]),
);

export const SENSOR_KEYS: string[] = SENSORS.map((sensor) => sensor.key);

export const NOMINAL_SETTINGS = {
  setting_1: 0.0005,
  setting_2: 0.0002,
  setting_3: 100.0,
};

export function nominalSnapshot(): Record<string, number> {
  const snapshot: Record<string, number> = {};
  for (const sensor of SENSORS) {
    snapshot[sensor.key] = sensor.nominal;
  }
  return snapshot;
}

/** Deterministic percent deviation from nominal, signed so positive = degradation direction. */
export function degradationDrift(sensor: SensorMeta, value: number): number {
  const sign = sensor.direction === "rising" ? 1 : -1;
  return (sign * (value - sensor.nominal) * 100) / sensor.nominal;
}

export function clampValue(sensor: SensorMeta, value: number): number {
  return Math.min(sensor.max, Math.max(sensor.min, value));
}

export function formatSensorValue(sensor: SensorMeta, value: number): string {
  return value.toFixed(sensor.decimals);
}
