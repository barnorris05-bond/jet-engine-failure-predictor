"use client";

import type { RiskTier } from "@/utils/api";

type Props = {
  predicted: number;
  lower: number;
  upper: number;
  tier: RiskTier;
  tierLabel: string;
  rulCap?: number;
  q90?: number;
  simulated?: boolean;
};

const TIER_STYLE: Record<RiskTier, { badge: string; text: string; bar: string; desc: string }> = {
  nominal: {
    badge: "border-emerald-300/50 bg-emerald-300/10 text-emerald-200",
    text: "text-emerald-200",
    bar: "bg-emerald-300",
    desc: "Routine line monitoring; normal EGT and pressure margins.",
  },
  watchlist: {
    badge: "border-amber-300/50 bg-amber-300/10 text-amber-200",
    text: "text-amber-200",
    bar: "bg-amber-300",
    desc: "Elevated thermal/pressure drift; schedule borescope and shop slot.",
  },
  critical: {
    badge: "border-rose-400/50 bg-rose-400/10 text-rose-200",
    text: "text-rose-200",
    bar: "bg-rose-400",
    desc: "Imminent failure risk; remove from wing or prioritize overhaul.",
  },
};

export default function RulGauge({
  predicted,
  lower,
  upper,
  tier,
  tierLabel,
  rulCap = 125,
  q90,
  simulated = false,
}: Props) {
  const style = TIER_STYLE[tier];
  const pct = (value: number) => Math.min(100, Math.max(0, (value / rulCap) * 100));
  const pctPred = pct(predicted);
  const pctLower = pct(lower);
  const pctUpper = pct(upper);
  const bandWidth = Math.max(0, pctUpper - pctLower);

  return (
    <section aria-label="Remaining useful life verdict" className="hairline rounded-xl bg-white/[0.02] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-md border px-2.5 py-1 font-mono text-xs font-semibold tracking-wide ${style.badge}`}
            >
              {tierLabel}
            </span>
            {simulated ? (
              <span className="rounded-md border border-rose-400/50 bg-rose-400/10 px-2 py-1 font-mono text-[10px] font-semibold tracking-wide text-rose-200">
                [SIMULATED_TELEMETRY]
              </span>
            ) : null}
          </div>
          <p className="mt-3 text-sm text-slate-400">Predicted remaining useful life</p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className={`tnum text-5xl font-semibold tracking-tight sm:text-6xl ${style.text}`}>
              {predicted.toFixed(1)}
            </span>
            <span className="text-base text-slate-400">cycles</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-wider text-slate-400">90% conformal interval</p>
          <p className="tnum mt-1 text-2xl font-medium text-white">
            {lower.toFixed(1)} <span className="text-slate-500">–</span> {upper.toFixed(1)}
          </p>
          <p className="tnum mt-1 text-xs text-slate-400">
            {q90 !== undefined ? `±${q90.toFixed(1)} cycles (q90)` : `width ${(upper - lower).toFixed(1)} cycles`}
          </p>
        </div>
      </div>

      <div
        className="mt-6"
        role="img"
        aria-label={`RUL gauge: predicted ${predicted.toFixed(1)} of ${rulCap} cycles, 90 percent interval ${lower.toFixed(1)} to ${upper.toFixed(1)}, tier ${tierLabel}`}
      >
        <div className="relative h-4 w-full overflow-hidden rounded-full border border-white/10 bg-white/[0.04]">
          {/* Tier zones */}
          <div className="absolute inset-y-0 left-0 bg-rose-400/15" style={{ width: `${pct(25)}%` }} />
          <div
            className="absolute inset-y-0 bg-amber-300/15"
            style={{ left: `${pct(25)}%`, width: `${pct(60) - pct(25)}%` }}
          />
          <div
            className="absolute inset-y-0 bg-emerald-300/10"
            style={{ left: `${pct(60)}%`, width: `${100 - pct(60)}%` }}
          />
          {/* Conformal band */}
          <div
            className="absolute inset-y-0 border-x border-sky-300/70 bg-sky-300/30"
            style={{ left: `${pctLower}%`, width: `${bandWidth}%` }}
          />
          {/* Threshold ticks */}
          <div className="absolute inset-y-0 w-px bg-white/30" style={{ left: `${pct(25)}%` }} />
          <div className="absolute inset-y-0 w-px bg-white/30" style={{ left: `${pct(60)}%` }} />
          {/* Prediction marker */}
          <div
            className={`absolute inset-y-[-4px] w-[3px] rounded-full ${style.bar} shadow-[0_0_0_2px_rgba(11,15,23,0.9)]`}
            style={{ left: `calc(${pctPred}% - 1.5px)` }}
          />
        </div>
        <div className="tnum relative mt-2 h-5 text-[11px] text-slate-400">
          <span className="absolute left-0">0</span>
          <span className="absolute -translate-x-1/2" style={{ left: `${pct(25)}%` }}>
            25
          </span>
          <span className="absolute -translate-x-1/2" style={{ left: `${pct(60)}%` }}>
            60
          </span>
          <span className="absolute right-0">{rulCap}</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
        <div
          className={`rounded-lg border px-3 py-2 ${
            tier === "nominal" ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-100" : "border-white/10 text-slate-400"
          }`}
        >
          <span className="font-mono font-semibold">NOMINAL · &gt;60</span>
          <p className="mt-0.5">Routine monitoring</p>
        </div>
        <div
          className={`rounded-lg border px-3 py-2 ${
            tier === "watchlist" ? "border-amber-300/40 bg-amber-300/10 text-amber-100" : "border-white/10 text-slate-400"
          }`}
        >
          <span className="font-mono font-semibold">WATCHLIST · 25–60</span>
          <p className="mt-0.5">Schedule shop slot</p>
        </div>
        <div
          className={`rounded-lg border px-3 py-2 ${
            tier === "critical" ? "border-rose-400/40 bg-rose-400/10 text-rose-100" : "border-white/10 text-slate-400"
          }`}
        >
          <span className="font-mono font-semibold">CRITICAL · ≤25</span>
          <p className="mt-0.5">Ground / overhaul</p>
        </div>
      </div>

      <p className="mt-4 text-sm text-slate-300">{style.desc}</p>
    </section>
  );
}
