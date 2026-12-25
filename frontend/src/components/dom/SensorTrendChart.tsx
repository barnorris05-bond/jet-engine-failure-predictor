"use client";

import { useMemo, useState } from "react";

import {
  SENSORS,
  SENSOR_BY_KEY,
  SENSOR_KEYS,
  type SensorMeta,
} from "@/utils/sensorMap";

export type TrendTrajectory = {
  cycles: number[];
  sensorSeries: Record<string, number[]>;
  currentCycle?: number;
};

type Props = {
  current: Record<string, number>;
  baseline: Record<string, number>;
  trajectory?: TrendTrajectory | null;
};

function signedPctChange(sensor: SensorMeta, value: number, base: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(base) || base === 0) return 0;
  const sign = sensor.direction === "rising" ? 1 : -1;
  return (sign * (value - base) * 100) / base;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export default function SensorTrendChart({ current, baseline, trajectory = null }: Props) {
  const [selectedKey, setSelectedKey] = useState("s_11");

  const rows = useMemo(() => {
    const computed = SENSORS.map((sensor) => {
      const value = current[sensor.key] ?? sensor.nominal;
      const base = baseline[sensor.key] ?? sensor.nominal;
      const pct = signedPctChange(sensor, value, base);
      const threshold = sensor.driftThresholdPct;
      const severity: "stable" | "drift" | "severe" = Math.abs(pct) >= threshold * 2
        ? "severe"
        : Math.abs(pct) >= threshold
          ? "drift"
          : "stable";
      return { sensor, value, base, pct, severity };
    });
    return computed.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  }, [current, baseline]);

  const maxAbs = Math.max(0.5, ...rows.map((row) => Math.abs(row.pct)));

  const lineData = useMemo(() => {
    if (!trajectory) return null;
    const sensor = SENSOR_BY_KEY[selectedKey];
    const values = trajectory.sensorSeries[selectedKey];
    const cycles = trajectory.cycles;
    if (!sensor || !values || values.length === 0 || cycles.length !== values.length) return null;
    const base = mean(values.slice(0, 10));
    const points = values.map((value, index) => ({
      cycle: cycles[index],
      pct: signedPctChange(sensor, value, base),
    }));
    const markerIndex = trajectory.currentCycle
      ? Math.max(0, Math.min(points.length - 1, cycles.findIndex((c) => c >= (trajectory.currentCycle ?? 1))))
      : points.length - 1;
    return { sensor, base, points, markerIndex: markerIndex < 0 ? points.length - 1 : markerIndex };
  }, [trajectory, selectedKey]);

  const chart = useMemo(() => {
    if (!lineData) return null;
    const W = 640;
    const H = 190;
    const padL = 46;
    const padR = 14;
    const padT = 14;
    const padB = 28;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const maxY = Math.max(0.25, ...lineData.points.map((p) => Math.abs(p.pct)));
    const minCycle = lineData.points[0]?.cycle ?? 1;
    const maxCycle = lineData.points[lineData.points.length - 1]?.cycle ?? 1;
    const spanCycle = Math.max(1, maxCycle - minCycle);
    const x = (cycle: number) => padL + ((cycle - minCycle) / spanCycle) * innerW;
    const y = (pct: number) => padT + ((maxY - pct) / (2 * maxY)) * innerH;
    const path = lineData.points
      .map((point, index) => `${index === 0 ? "M" : "L"}${x(point.cycle).toFixed(2)},${y(point.pct).toFixed(2)}`)
      .join(" ");
    const marker = lineData.points[lineData.markerIndex];
    return { W, H, padL, padR, padT, padB, maxY, minCycle, maxCycle, x, y, path, marker };
  }, [lineData]);

  return (
    <section aria-label="Sensor trends" className="hairline rounded-xl bg-white/[0.02] p-5 sm:p-6">
      <h2 className="text-base font-semibold text-white">Sensor drift vs healthy baseline</h2>
      <p className="mt-1 text-sm text-slate-400">
        Signed percent change from the healthy baseline in each channel&apos;s degradation direction. Channels past
        their drift threshold are highlighted in ochre (drift) and coral (severe drift).
      </p>

      <ul className="mt-4 space-y-1.5">
        {rows.map(({ sensor, value, base, pct, severity }) => {
          const widthPct = (Math.abs(pct) / maxAbs) * 50;
          const negative = pct < 0;
          const left = negative ? 50 - widthPct : 50;
          const barColor =
            severity === "severe"
              ? "bg-rose-400"
              : severity === "drift"
                ? "bg-amber-400"
                : pct >= 0
                  ? "bg-sky-300/70"
                  : "bg-sky-300/70";
          const textColor =
            severity === "severe" ? "text-rose-200" : severity === "drift" ? "text-amber-200" : "text-slate-300";
          return (
            <li
              key={sensor.key}
              className="grid grid-cols-[minmax(86px,120px)_minmax(80px,1fr)_64px] items-center gap-2"
              title={`${sensor.label}: ${value.toFixed(sensor.decimals)} ${sensor.units} vs baseline ${base.toFixed(sensor.decimals)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`}
            >
              <div className="min-w-0 truncate text-xs">
                <span className="font-mono text-sky-200">{sensor.key}</span>{" "}
                <span className="text-slate-300">{sensor.short}</span>
              </div>
              <div className="relative h-2.5 rounded-sm bg-white/[0.04]">
                <span aria-hidden="true" className="absolute inset-y-[-3px] left-1/2 w-px bg-white/25" />
                <span
                  className={`absolute inset-y-0 rounded-sm ${barColor}`}
                  style={{ left: `${left}%`, width: `${Math.max(widthPct, 0.35)}%` }}
                />
              </div>
              <div className={`tnum text-right text-xs ${textColor}`}>
                {pct >= 0 ? "+" : ""}
                {pct.toFixed(2)}%
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-slate-500">
        Bars show relative deviation from baseline ({Math.abs(rows[0]?.pct ?? 0).toFixed(2)}% max shown). Thresholds are
        ≈2.5σ of healthy FD001 variation per channel.
      </p>

      <div className="mt-6 border-t border-white/10 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Cycle-by-cycle degradation curve</h3>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            Channel
            <select
              value={selectedKey}
              onChange={(event) => setSelectedKey(event.target.value)}
              className="min-h-[36px] rounded-md border border-white/15 bg-ink px-2 text-xs text-white"
              aria-label="Select sensor channel for trajectory curve"
            >
              {SENSOR_KEYS.map((key) => (
                <option key={key} value={key}>
                  {key} · {SENSOR_BY_KEY[key].short}
                </option>
              ))}
            </select>
          </label>
        </div>

        {chart && lineData ? (
          <div className="mt-3">
            <svg
              viewBox={`0 0 ${chart.W} ${chart.H}`}
              className="h-auto w-full"
              role="img"
              aria-label={`${selectedKey} trajectory showing signed percent change over engine cycles with current cycle marker`}
            >
              <rect x={chart.padL} y={chart.padT} width={chart.W - chart.padL - chart.padR} height={chart.H - chart.padT - chart.padB} fill="rgba(255,255,255,0.02)" />
              {/* zero line */}
              <line x1={chart.padL} x2={chart.W - chart.padR} y1={chart.y(0)} y2={chart.y(0)} stroke="rgba(148,163,184,0.4)" strokeWidth={1} />
              {/* y ticks */}
              {[chart.maxY, 0, -chart.maxY].map((tick) => (
                <text
                  key={tick}
                  x={chart.padL - 6}
                  y={chart.y(tick) + 3}
                  textAnchor="end"
                  className="tnum fill-slate-400"
                  fontSize={10}
                >
                  {tick >= 0 ? "+" : ""}
                  {tick.toFixed(1)}%
                </text>
              ))}
              {/* x ticks */}
              {[chart.minCycle, Math.round((chart.minCycle + chart.maxCycle) / 2), chart.maxCycle].map((cycle) => (
                <text
                  key={cycle}
                  x={chart.x(cycle)}
                  y={chart.H - 8}
                  textAnchor="middle"
                  className="tnum fill-slate-400"
                  fontSize={10}
                >
                  {cycle}
                </text>
              ))}
              {/* current cycle marker */}
              {chart.marker ? (
                <>
                  <line
                    x1={chart.x(chart.marker.cycle)}
                    x2={chart.x(chart.marker.cycle)}
                    y1={chart.padT}
                    y2={chart.H - chart.padB}
                    stroke="rgba(251,191,36,0.65)"
                    strokeDasharray="4 3"
                    strokeWidth={1}
                  />
                  <circle cx={chart.x(chart.marker.cycle)} cy={chart.y(chart.marker.pct)} r={4} fill="#d99b43" stroke="#0c1016" strokeWidth={1.5} />
                </>
              ) : null}
              <path d={chart.path} fill="none" stroke="#93b4d4" strokeWidth={1.8} strokeLinejoin="round" />
            </svg>
            <p className="tnum mt-1 text-[11px] text-slate-400">
              {selectedKey} · {lineData.sensor.subsystem} · baseline (first 10 cycles) ={" "}
              {lineData.base.toFixed(lineData.sensor.decimals)} {lineData.sensor.units} · cycles {chart.minCycle}–
              {chart.maxCycle}
              {chart.marker ? ` · marker at cycle ${chart.marker.cycle}` : ""}
            </p>
          </div>
        ) : (
          <p className="mt-2 rounded-lg border border-dashed border-white/10 p-4 text-sm text-slate-400">
            Load a real hold-out engine trajectory in the left panel (engine selector → “Load trajectory”) to plot
            cycle-by-cycle degradation curves and scrub through the engine&apos;s life.
          </p>
        )}
      </div>
    </section>
  );
}
