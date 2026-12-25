// Real NASA C-MAPSS FD001 telemetry snapshots (training fleet) selected so that the
// deployed model lands in each maintenance tier in single-cycle snapshot mode.
// Synced from outputs/reports/preset_candidates.json — no fabricated readings.

export type PresetKey = "nominal" | "watchlist" | "critical";

export type EnginePreset = {
  key: PresetKey;
  label: string;
  description: string;
  cycle: number;
  settings: { setting_1: number; setting_2: number; setting_3: number };
  sensors: Record<string, number>;
  source: string;
  /** Real model prediction for this snapshot without history (selection audit). */
  expected_snapshot_rul: number;
};

export const PRESETS: EnginePreset[] = [
  {
    "key": "nominal",
    "label": "Nominal",
    "description": "Healthy sea-level engine. Routine line monitoring; normal EGT and pressure margins.",
    "cycle": 36,
    "settings": {
      "setting_1": -0.0055,
      "setting_2": 0.0004,
      "setting_3": 100.0
    },
    "sensors": {
      "s_2": 642.8,
      "s_3": 1589.18,
      "s_4": 1402.1,
      "s_7": 553.84,
      "s_8": 2388.14,
      "s_9": 9060.63,
      "s_11": 47.38,
      "s_12": 521.76,
      "s_13": 2388.04,
      "s_14": 8146.48,
      "s_15": 8.409,
      "s_17": 393.0,
      "s_20": 39.0,
      "s_21": 23.4206
    },
    "source": "Real FD001 training snapshot (unit 58, cycle 36)",
    "expected_snapshot_rul": 117.75
  },
  {
    "key": "watchlist",
    "label": "Watchlist",
    "description": "Moderate HPC/LPT thermal drift. Schedule borescope and shop slot.",
    "cycle": 199,
    "settings": {
      "setting_1": -0.0008,
      "setting_2": 0.0005,
      "setting_3": 100.0
    },
    "sensors": {
      "s_2": 643.01,
      "s_3": 1599.91,
      "s_4": 1425.08,
      "s_7": 552.11,
      "s_8": 2388.14,
      "s_9": 9062.65,
      "s_11": 47.78,
      "s_12": 520.54,
      "s_13": 2388.13,
      "s_14": 8140.7,
      "s_15": 8.4716,
      "s_17": 395.0,
      "s_20": 38.51,
      "s_21": 23.1637
    },
    "source": "Real FD001 training snapshot (unit 81, cycle 199)",
    "expected_snapshot_rul": 41.45
  },
  {
    "key": "critical",
    "label": "Critical",
    "description": "Advanced degradation. Remove from wing or prioritize overhaul.",
    "cycle": 151,
    "settings": {
      "setting_1": -0.005,
      "setting_2": 0.0003,
      "setting_3": 100.0
    },
    "sensors": {
      "s_2": 643.48,
      "s_3": 1604.42,
      "s_4": 1423.42,
      "s_7": 551.31,
      "s_8": 2388.17,
      "s_9": 9129.98,
      "s_11": 48.11,
      "s_12": 520.3,
      "s_13": 2388.16,
      "s_14": 8195.98,
      "s_15": 8.5312,
      "s_17": 397.0,
      "s_20": 38.48,
      "s_21": 23.1837
    },
    "source": "Real FD001 training snapshot (unit 27, cycle 151)",
    "expected_snapshot_rul": 11.98
  }
];

export const PRESET_BY_KEY: Record<PresetKey, EnginePreset> = {
  nominal: PRESETS[0],
  watchlist: PRESETS[1],
  critical: PRESETS[2],
};
