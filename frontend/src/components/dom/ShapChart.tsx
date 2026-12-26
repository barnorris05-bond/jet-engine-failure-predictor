"use client";

import type { Direction } from "@/utils/api";

export type ShapBarItem = {
  sensor_key: string;
  label: string;
  name: string;
  subsystem: string;
  shap_delta: number;
  direction: Direction;
};

type Props = {
  baseValue: number | null;
  predictedRul: number;
  contributions: ShapBarItem[];
  simulated?: boolean;
};

export default function ShapChart({ baseValue, predictedRul, contributions, simulated = false }: Props) {
  const maxAbs = Math.max(0.1, ...contributions.map((item) => Math.abs(item.shap_delta)));

  return (
    <section aria-label="TreeSHAP attribution" className="hairline rounded-xl bg-white/[0.02] p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">TreeSHAP attribution</h2>
          <p className="mt-1 text-sm text-slate-400">
            How each physical sensor pushes the forecast away from the model baseline.
          </p>
        </div>
        <div className="tnum flex flex-wrap items-center gap-2 text-sm">
          {baseValue !== null ? (
            <>
              <span className="rounded-md border border-white/10 px-2 py-1 text-slate-300">
                Base {baseValue.toFixed(1)}
              </span>
              <span aria-hidden="true" className="text-slate-500">→</span>
            </>
          ) : null}
          <span className="rounded-md border border-sky-300/40 bg-sky-300/10 px-2 py-1 font-medium text-sky-100">
            Predicted {predictedRul.toFixed(1)} cycles
          </span>
        </div>
      </div>

      <div className="tnum mt-5 flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-300">
        <span>← lowers RUL (risk · signal rose)</span>
        <span>raises RUL (healthy · cryo teal) →</span>
      </div>

      <ul className="mt-2 space-y-1.5">
        {contributions.map((item) => {
          const widthPct = (Math.abs(item.shap_delta) / maxAbs) * 50;
          const isRisk = item.shap_delta < 0;
          const left = isRisk ? 50 - widthPct : 50;
          return (
            <li
              key={item.sensor_key}
              className="grid grid-cols-[minmax(104px,1.1fr)_minmax(90px,1.6fr)_68px] items-center gap-2"
              title={`${item.name} (${item.subsystem}): ${item.shap_delta >= 0 ? "+" : ""}${item.shap_delta.toFixed(2)} cycles`}
            >
              <div className="min-w-0">
                <span className="font-mono text-xs text-slate-300">{item.sensor_key}</span>{" "}
                <span className="text-sm text-slate-200">{item.label}</span>
                <span className="hidden text-xs text-slate-400 sm:inline"> · {item.subsystem}</span>
              </div>
              <div className="relative h-3 rounded-sm bg-white/[0.04]">
                <span aria-hidden="true" className="absolute inset-y-[-3px] left-1/2 w-px bg-white/25" />
                <span
                  className={`absolute inset-y-0 rounded-sm ${isRisk ? "bg-[#F43F5E]/85" : "bg-[#2DD4BF]/85"}`}
                  style={{ left: `${left}%`, width: `${Math.max(widthPct, 0.4)}%` }}
                />
              </div>
              <div className={`tnum text-right text-sm ${isRisk ? "text-rose-300" : "text-[#2DD4BF]"}`}>
                {item.shap_delta >= 0 ? "+" : ""}
                {item.shap_delta.toFixed(2)}
              </div>
            </li>
          );
        })}
        {contributions.length === 0 ? (
          <li className="py-6 text-center text-sm text-slate-400">No attribution data available.</li>
        ) : null}
      </ul>

      <p className="mt-4 text-xs text-slate-400">
        {simulated
          ? "Offline heuristic drivers shown while the inference server is unavailable. Exact TreeSHAP values require a live connection."
          : "TreeSHAP deltas sum (with the base value) to the model output in RUL cycles. Positive deltas extend remaining life; negative deltas shorten it."}
      </p>
    </section>
  );
}
