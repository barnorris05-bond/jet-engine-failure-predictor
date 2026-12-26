"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import type { BackendState } from "@/hooks/useBackend";
import {
  explainRul,
  getSampleEngine,
  listEngines,
  predictRul,
  type ExplainResponse,
  type HistoryPoint,
  type PredictPayload,
  type PredictResponse,
  type SampleEngineResponse,
} from "@/utils/api";
import { fallbackPredict } from "@/utils/fallbackEngine";
import { PRESETS, PRESET_BY_KEY, type PresetKey } from "@/utils/presets";
import {
  GROUP_LABELS,
  NOMINAL_SETTINGS,
  SENSORS,
  SUBSYSTEM_GROUPS,
  clampValue,
  formatSensorValue,
  nominalSnapshot,
  type SensorMeta,
} from "@/utils/sensorMap";
import RulGauge from "@/components/dom/RulGauge";
import SensorTrendChart, { type TrendTrajectory } from "@/components/dom/SensorTrendChart";
import ShapChart, { type ShapBarItem } from "@/components/dom/ShapChart";

type Props = {
  backend: BackendState;
};

type TabKey = "verdict" | "trends" | "shap";

const TABS: { key: TabKey; label: string }[] = [
  { key: "verdict", label: "Verdict & RUL Gauge" },
  { key: "trends", label: "Sensor Trends" },
  { key: "shap", label: "TreeSHAP Attribution" },
];

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export default function EngineConsole({ backend }: Props) {
  const initialPreset = PRESET_BY_KEY.nominal;

  const [sensors, setSensors] = useState<Record<string, number>>(() => ({ ...initialPreset.sensors }));
  const [cycle, setCycle] = useState<number>(initialPreset.cycle);
  const [activePreset, setActivePreset] = useState<PresetKey | "custom">("nominal");
  const [tab, setTab] = useState<TabKey>("verdict");

  const [prediction, setPrediction] = useState<PredictResponse | null>(null);
  const [explanation, setExplanation] = useState<ExplainResponse | null>(null);
  const [predicting, setPredicting] = useState(false);
  const [predictError, setPredictError] = useState<string | null>(null);

  const [engineIds, setEngineIds] = useState<number[]>(() =>
    Array.from({ length: 100 }, (_, index) => index + 1),
  );
  const [selectedEngine, setSelectedEngine] = useState<number>(1);
  const [trajectory, setTrajectory] = useState<SampleEngineResponse | null>(null);
  const [trajectoryLoading, setTrajectoryLoading] = useState(false);
  const [trajectoryError, setTrajectoryError] = useState<string | null>(null);
  const [scrubActive, setScrubActive] = useState(false);
  const [scrubCycle, setScrubCycle] = useState<number>(1);
  const [history, setHistory] = useState<HistoryPoint[] | null>(null);

  // Fetch the real hold-out engine list once the API is live.
  useEffect(() => {
    if (backend.status !== "live") return;
    let cancelled = false;
    listEngines()
      .then((result) => {
        if (!cancelled && result.engines.length > 0) setEngineIds(result.engines);
      })
      .catch(() => {
        /* Keep the default 1..100 FD001 list. */
      });
    return () => {
      cancelled = true;
    };
  }, [backend.status]);

  const applyTrajectory = useCallback((data: SampleEngineResponse, idx: number) => {
    const safeIdx = Math.min(Math.max(0, idx), data.cycles.length - 1);
    const keys = Object.keys(data.sensor_series);
    const nextSensors: Record<string, number> = {};
    for (const key of keys) {
      nextSensors[key] = data.sensor_series[key][safeIdx];
    }
    const prior: HistoryPoint[] = [];
    const start = Math.max(0, safeIdx - 30);
    for (let j = start; j < safeIdx; j += 1) {
      const pointSensors: Record<string, number> = {};
      for (const key of keys) {
        pointSensors[key] = data.sensor_series[key][j];
      }
      prior.push({
        cycle: data.cycles[j],
        setting_1: data.settings.setting_1?.[j],
        setting_2: data.settings.setting_2?.[j],
        setting_3: data.settings.setting_3?.[j],
        sensors: pointSensors,
      });
    }
    setSensors(nextSensors);
    setCycle(data.cycles[safeIdx]);
    setScrubCycle(data.cycles[safeIdx]);
    setHistory(safeIdx > 0 ? prior : null);
    setScrubActive(true);
    setActivePreset("custom");
  }, []);

  const loadTrajectory = useCallback(
    async (engineId: number) => {
      setTrajectoryLoading(true);
      setTrajectoryError(null);
      try {
        const data = await getSampleEngine(engineId);
        setTrajectory(data);
        applyTrajectory(data, data.cycles.length - 1);
      } catch (err) {
        setTrajectoryError(err instanceof Error ? err.message : "Could not load sample trajectory");
      } finally {
        setTrajectoryLoading(false);
      }
    },
    [applyTrajectory],
  );

  const onScrub = useCallback(
    (value: number) => {
      if (!trajectory) return;
      const idx = Math.min(Math.max(0, value - 1), trajectory.cycles.length - 1);
      applyTrajectory(trajectory, idx);
    },
    [trajectory, applyTrajectory],
  );

  const applyPreset = useCallback((key: PresetKey) => {
    const preset = PRESET_BY_KEY[key];
    setSensors({ ...preset.sensors });
    setCycle(preset.cycle);
    setActivePreset(key);
    setHistory(null);
    setScrubActive(false);
  }, []);

  const updateSensor = useCallback((sensor: SensorMeta, value: number) => {
    setSensors((prev) => ({ ...prev, [sensor.key]: clampValue(sensor, value) }));
    setActivePreset("custom");
    setHistory(null);
    setScrubActive(false);
  }, []);

  const settings = useMemo(() => {
    if (scrubActive && trajectory && cycle >= 1 && cycle <= trajectory.cycles.length) {
      const idx = cycle - 1;
      return {
        setting_1: trajectory.settings.setting_1?.[idx] ?? NOMINAL_SETTINGS.setting_1,
        setting_2: trajectory.settings.setting_2?.[idx] ?? NOMINAL_SETTINGS.setting_2,
        setting_3: trajectory.settings.setting_3?.[idx] ?? NOMINAL_SETTINGS.setting_3,
      };
    }
    return NOMINAL_SETTINGS;
  }, [scrubActive, trajectory, cycle]);

  // Debounced live inference (predict + explain in parallel) with transparent fallback.
  useEffect(() => {
    let cancelled = false;
    const status = backend.status;

    if (status === "loading" || status === "waking") {
      setPrediction(null);
      setExplanation(null);
      setPredicting(false);
      setPredictError(null);
      return;
    }

    if (status === "offline") {
      setPrediction(null);
      setExplanation(null);
      setPredicting(false);
      setPredictError(backend.error);
      return;
    }

    const timer = setTimeout(async () => {
      const payload: PredictPayload = {
        subset: "FD001",
        cycle,
        ...settings,
        sensors,
        ...(history && history.length > 0 ? { history } : {}),
      };
      if (cancelled) return;
      setPredicting(true);
      setPredictError(null);
      try {
        const [pred, expl] = await Promise.all([predictRul(payload), explainRul(payload)]);
        if (cancelled) return;
        setPrediction(pred);
        setExplanation(expl);
      } catch (err) {
        if (cancelled) return;
        setPredictError(err instanceof Error ? err.message : "Prediction request failed");
        setPrediction(fallbackPredict(sensors, cycle, backend.metrics.conformal_q90));
        setExplanation(null);
      } finally {
        if (!cancelled) setPredicting(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sensors, cycle, settings, history, backend.status, backend.error, backend.metrics.conformal_q90]);

  const fallbackPreview = useMemo(
    () => fallbackPredict(sensors, cycle, backend.metrics.conformal_q90),
    [sensors, cycle, backend.metrics.conformal_q90],
  );

  const displayPrediction: PredictResponse | null =
    prediction ?? (backend.status === "live" ? null : fallbackPreview);
  const isSimulated =
    displayPrediction !== null && "simulated" in displayPrediction && Boolean(displayPrediction.simulated);

  const trendBaseline = useMemo(() => {
    if (scrubActive && trajectory) {
      const baseline: Record<string, number> = {};
      for (const sensor of SENSORS) {
        const series = trajectory.sensor_series[sensor.key];
        baseline[sensor.key] = series && series.length > 0 ? average(series.slice(0, 10)) : sensor.nominal;
      }
      return baseline;
    }
    return nominalSnapshot();
  }, [scrubActive, trajectory]);

  const trendTrajectory: TrendTrajectory | null =
    scrubActive && trajectory
      ? { cycles: trajectory.cycles, sensorSeries: trajectory.sensor_series, currentCycle: cycle }
      : null;

  const shapItems: ShapBarItem[] = explanation
    ? explanation.contributions.map((item) => ({
        sensor_key: item.sensor_key,
        label: item.label,
        name: item.name,
        subsystem: item.subsystem,
        shap_delta: item.shap_delta,
        direction: item.direction,
      }))
    : (displayPrediction?.top_drivers ?? []);

  const waking = backend.status === "loading" || backend.status === "waking";

  return (
    <div>
      <div className="mb-6">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#38BDF8]">FD001 · Real-time RUL inference &amp; TreeSHAP</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-[-0.03em] text-[#F1F5F9] sm:text-3xl">Engine Console</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-300">
          Adjust a real engine snapshot or scrub through a hold-out engine&apos;s history. Each forecast updates with a
          90% conformal interval, maintenance tier and per-sensor TreeSHAP attribution.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN — telemetry input & presets */}
        <aside className="space-y-4 lg:col-span-5">
          <section className="surface-card rounded-xl p-5" aria-labelledby="preset-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="preset-heading" className="text-base font-semibold text-white">
                Telemetry input
              </h2>
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                {activePreset === "custom" ? "Custom" : `${PRESET_BY_KEY[activePreset].label} preset`}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              Real FD001 snapshots. Choose a preset or tune channels by subsystem.
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label="Degradation presets">
              {PRESETS.map((preset) => {
                const active = activePreset === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => applyPreset(preset.key)}
                    aria-pressed={active}
                    className={`min-h-[44px] rounded-lg border px-2 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "border-[#38BDF8]/70 bg-[#38BDF8]/15 text-[#F1F5F9]"
                        : "border-slate-400/20 text-slate-300 hover:border-slate-400/40 hover:text-[#F1F5F9]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              {activePreset === "custom"
                ? "Manual telemetry (sliders or trajectory scrubber)."
                : PRESET_BY_KEY[activePreset].source}
            </p>
          </section>

          <section className="surface-card rounded-xl p-5" aria-labelledby="scrubber-heading">
            <h2 id="scrubber-heading" className="text-base font-semibold text-white">
              Flight cycle scrubber
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Step through a real hold-out engine from cycle 1 to its final recorded cycle. Rolling features use the
              causal history of the selected cycle.
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-xs text-slate-400">
                Sample engine
                <select
                  value={selectedEngine}
                  onChange={(event) => setSelectedEngine(Number(event.target.value))}
                  className="min-h-[44px] rounded-md border border-white/15 bg-ink px-2 text-sm text-white"
                  aria-label="Select sample engine"
                >
                  {engineIds.map((id) => (
                    <option key={id} value={id}>
                      Engine {id}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => loadTrajectory(selectedEngine)}
                disabled={trajectoryLoading}
                className="min-h-[44px] rounded-md border border-[#38BDF8]/55 px-3 text-sm font-medium text-sky-100 transition-colors hover:bg-[#38BDF8]/15 disabled:opacity-60"
              >
                {trajectoryLoading
                  ? "Loading…"
                  : trajectory && trajectory.unit_id === selectedEngine
                    ? "Reload trajectory"
                    : "Load trajectory"}
              </button>
            </div>
            {trajectoryError ? (
              <p role="alert" className="mt-2 text-xs text-rose-200">
                {trajectoryError}
              </p>
            ) : null}
            {trajectory ? (
              <div className="mt-4">
                <label htmlFor="scrub-cycle" className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <span>
                    Engine {trajectory.unit_id} · cycle{" "}
                    <span className="tnum font-semibold text-white">{cycle}</span> / {trajectory.final_cycle}
                  </span>
                  <span className="tnum text-slate-400">
                    True RUL at final cycle: {trajectory.true_rul_at_end.toFixed(0)}
                  </span>
                </label>
                <input
                  id="scrub-cycle"
                  type="range"
                  min={1}
                  max={trajectory.final_cycle}
                  step={1}
                  value={Math.min(scrubCycle, trajectory.final_cycle)}
                  onChange={(event) => onScrub(Number(event.target.value))}
                  aria-valuetext={`Cycle ${scrubCycle} of ${trajectory.final_cycle}`}
                />
                <div className="tnum mt-1 flex items-center justify-between text-[11px] text-slate-500">
                  <span>1</span>
                  <span>final cycle {trajectory.final_cycle}</span>
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  {scrubActive
                    ? `Trajectory mode: ${history?.length ?? 0} prior cycles sent as causal history.`
                    : "Move the scrubber to load real cycle telemetry."}
                </p>
              </div>
            ) : (
              <p className="mt-3 text-[11px] text-slate-500">
                Sample trajectories come from the real NASA FD001 hold-out test fleet (100 engines).
              </p>
            )}
          </section>

          <section className="surface-card rounded-xl p-5" aria-labelledby="sensors-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="sensors-heading" className="text-base font-semibold text-[#F1F5F9]">
                Sensor channels
              </h2>
              <button
                type="button"
                onClick={() => applyPreset("nominal")}
                className="min-h-[44px] rounded-md border border-slate-400/25 px-3 text-xs text-slate-200 transition-colors hover:border-[#38BDF8]/65"
              >
                Reset to nominal
              </button>
            </div>
            <p className="mt-1 text-sm text-slate-300">
              Grouped by turbofan subsystem. Values update the live forecast automatically.
            </p>
            <div className="mt-4 space-y-5">
              {SUBSYSTEM_GROUPS.map((group) => (
                <fieldset key={group}>
                  <legend className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]">
                    {GROUP_LABELS[group]}
                  </legend>
                  <div className="mt-2 space-y-3">
                    {SENSORS.filter((sensor) => sensor.group === group).map((sensor) => {
                      const value = sensors[sensor.key] ?? sensor.nominal;
                      return (
                        <div key={sensor.key}>
                          <div className="flex items-baseline justify-between gap-2">
                            <label htmlFor={`slider-${sensor.key}`} className="min-w-0 text-xs text-slate-300">
                              <span className="font-mono text-sky-200">{sensor.key}</span> {sensor.short}{" "}
                              <span className="text-slate-500">
                                · {sensor.subsystem} · {sensor.units}
                              </span>
                            </label>
                            <output
                              htmlFor={`slider-${sensor.key}`}
                              className="tnum shrink-0 text-xs font-medium text-white"
                            >
                              {formatSensorValue(sensor, value)}
                            </output>
                          </div>
                          <input
                            id={`slider-${sensor.key}`}
                            type="range"
                            min={sensor.min}
                            max={sensor.max}
                            step={sensor.step}
                            value={value}
                            onChange={(event) => updateSensor(sensor, Number(event.target.value))}
                            aria-valuetext={`${formatSensorValue(sensor, value)} ${sensor.units}`}
                          />
                          <div className="tnum flex justify-between text-[10px] text-slate-500">
                            <span>{sensor.min}</span>
                            <span>nominal {sensor.nominal.toFixed(sensor.decimals)}</span>
                            <span>{sensor.max}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          </section>
        </aside>

        {/* RIGHT COLUMN — diagnostic tabs */}
        <section className="lg:col-span-7" aria-label="Diagnostic results">
          {waking ? (
            <div
              role="status"
              aria-live="polite"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-4 py-3 text-sm text-sky-100"
            >
              <span className="flex items-start gap-2">
                <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#38BDF8]" />
                <span>
                  Waking inference server… Render free-tier cold starts can take up to 60 seconds. A local preview is
                  shown until the model responds.
                </span>
              </span>
              <button
                type="button"
                onClick={backend.retry}
                className="min-h-[44px] rounded-md border border-[#38BDF8]/50 px-3 text-sm text-sky-100 transition-colors hover:bg-[#38BDF8]/15"
              >
                Retry now
              </button>
            </div>
          ) : null}
          {backend.status === "offline" ? (
            <div
              role="status"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-3 text-sm text-rose-100"
            >
              <span>
                <span className="font-mono text-xs font-semibold">[SIMULATED_TELEMETRY]</span> Inference server
                offline — local heuristic preview shown.
                {backend.error ? (
                  <span className="block text-xs text-rose-200/80">Detail: {backend.error}</span>
                ) : null}
              </span>
              <button
                type="button"
                onClick={backend.retry}
                className="min-h-[44px] rounded-md border border-[#F43F5E]/50 px-3 text-sm text-rose-50 transition-colors hover:bg-[#F43F5E]/15"
              >
                Retry connection
              </button>
            </div>
          ) : null}

          <div className="surface-card rounded-xl">
            <div
              role="tablist"
              aria-label="Diagnostic views"
              className="no-scrollbar flex gap-1 overflow-x-auto border-b border-slate-400/15 p-2"
            >
              {TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  id={`tab-${item.key}`}
                  aria-selected={tab === item.key}
                  aria-controls={`panel-${item.key}`}
                  onClick={() => setTab(item.key)}
                  className={`min-h-[44px] shrink-0 rounded-lg px-3 text-sm font-medium transition-colors ${
                    tab === item.key ? "bg-[#38BDF8]/15 text-[#F1F5F9]" : "text-slate-300 hover:text-[#F1F5F9]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div
              className="p-4 sm:p-5"
              role="tabpanel"
              id={`panel-${tab}`}
              aria-labelledby={`tab-${tab}`}
              tabIndex={0}
            >
              {tab === "verdict" ? (
                displayPrediction ? (
                  <div className="space-y-4">
                    <RulGauge
                      predicted={displayPrediction.predicted_rul}
                      lower={displayPrediction.rul_lower_90}
                      upper={displayPrediction.rul_upper_90}
                      tier={displayPrediction.risk_tier}
                      tierLabel={displayPrediction.tier_label}
                      rulCap={backend.metrics.rul_cap}
                      q90={displayPrediction.conformal_q90}
                      simulated={isSimulated}
                    />

                    <section className="surface-card rounded-xl p-5" aria-labelledby="drivers-heading">
                      <h3 id="drivers-heading" className="text-sm font-semibold text-[#F1F5F9]">
                        Top 3 driving subsystems
                      </h3>
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        {displayPrediction.top_drivers.map((driver) => (
                          <div key={driver.sensor_key} className="hairline rounded-lg bg-[#040812]/50 p-3">
                            <p className="font-mono text-xs text-[#38BDF8]">
                              {driver.sensor_key} · {driver.label}
                            </p>
                            <p className="mt-1 text-sm font-medium text-[#F1F5F9]">{driver.subsystem}</p>
                            <p
                              className={`tnum mt-2 text-lg font-semibold ${
                                driver.shap_delta < 0 ? "text-rose-300" : "text-emerald-300"
                              }`}
                            >
                              {driver.shap_delta >= 0 ? "+" : ""}
                              {driver.shap_delta.toFixed(2)}{" "}
                              <span className="text-xs font-normal text-slate-400">cycles</span>
                            </p>
                            <p className="mt-1 text-[11px] text-slate-400">
                              {driver.shap_delta < 0 ? "Shortens RUL (risk driver)" : "Extends RUL (healthy driver)"}
                            </p>
                          </div>
                        ))}
                      </div>

                      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 text-xs sm:grid-cols-4">
                        <div>
                          <dt className="text-slate-400">Input mode</dt>
                          <dd className="tnum mt-1 text-slate-200">{displayPrediction.input_mode}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Cycle</dt>
                          <dd className="tnum mt-1 text-slate-200">{displayPrediction.cycle}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Model</dt>
                          <dd className="mt-1 text-slate-200">{backend.metrics.model_display_name}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-400">Version</dt>
                          <dd className="mt-1 break-all font-mono text-[11px] text-slate-300">
                            {displayPrediction.model_version}
                          </dd>
                        </div>
                      </dl>
                      {displayPrediction.note ? (
                        <p className="mt-3 text-xs text-slate-400">{displayPrediction.note}</p>
                      ) : null}
                      {predicting ? <p className="mt-2 text-xs text-sky-200">Updating prediction…</p> : null}
                      {predictError && backend.status === "live" ? (
                        <p role="alert" className="mt-2 text-xs text-rose-200">
                          Prediction error: {predictError}
                        </p>
                      ) : null}
                    </section>
                  </div>
                ) : (
                  <div className="hairline rounded-xl bg-white/[0.02] p-8 text-center text-sm text-slate-300">
                    <p className="font-medium text-white">Scoring engine warming up…</p>
                    <p className="mt-2">
                      Sending telemetry to the inference server. This usually takes a few seconds after a cold start.
                    </p>
                    {predicting ? <p className="mt-2 text-sky-200">Waiting for /predict response…</p> : null}
                  </div>
                )
              ) : null}

              {tab === "trends" ? (
                <div className="space-y-3">
                  <SensorTrendChart current={sensors} baseline={trendBaseline} trajectory={trendTrajectory} />
                  {isSimulated ? (
                    <p className="text-xs text-rose-200">
                      [SIMULATED_TELEMETRY] Offline preview: drift bars use local telemetry; load a sample engine to
                      view cycle-by-cycle curves.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {tab === "shap" ? (
                <ShapChart
                  baseValue={explanation && backend.status === "live" ? explanation.base_value : null}
                  predictedRul={displayPrediction?.predicted_rul ?? 0}
                  contributions={shapItems}
                  simulated={isSimulated || !explanation}
                />
              ) : null}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
