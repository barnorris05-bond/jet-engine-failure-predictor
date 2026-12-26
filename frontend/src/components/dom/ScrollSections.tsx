"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";

import EditorialReveal from "@/components/dom/EditorialReveal";
import type { BackendStatus } from "@/hooks/useBackend";
import { sceneStore } from "@/state/sceneStore";
import { apiBaseUrl, type ModelMetricsResponse } from "@/utils/api";
import { clamp, smoothstep } from "@/utils/math";

type Props = {
  metrics: ModelMetricsResponse;
  status: BackendStatus;
  error: string | null;
  onRetry: () => void;
  onOpenModelCard: () => void;
};

const HIDDEN_PANEL: CSSProperties = { opacity: 0, visibility: "hidden", pointerEvents: "none" };
const DEFAULT_REPO_URL = "https://github.com/barnorris05-bond/jet-engine-failure-predictor";

const STAGE_BADGES = [
  { label: "Fan", sensor: "s_8 Nf", tone: "border-[#38BDF8]/35 text-sky-200" },
  { label: "LPC", sensor: "s_2 T24", tone: "border-[#818CF8]/35 text-indigo-200" },
  { label: "HPC", sensor: "s_11 Ps30", tone: "border-[#38BDF8]/45 text-[#38BDF8]" },
  { label: "Combustor", sensor: "s_12 phi", tone: "border-[#F43F5E]/45 text-rose-200" },
  { label: "HPT", sensor: "s_20 W31", tone: "border-[#818CF8]/45 text-[#818CF8]" },
  { label: "LPT", sensor: "s_4 T50", tone: "border-[#2DD4BF]/45 text-emerald-200" },
];

function nasaPenalty(d: number): number {
  return d < 0 ? Math.exp(-d / 13) - 1 : Math.exp(d / 10) - 1;
}

const CURVE_W = 640;
const CURVE_H = 205;
const CURVE_PAD_L = 40;
const CURVE_PAD_R = 14;
const CURVE_PAD_T = 14;
const CURVE_PAD_B = 34;
const CURVE_INNER_W = CURVE_W - CURVE_PAD_L - CURVE_PAD_R;
const CURVE_INNER_H = CURVE_H - CURVE_PAD_T - CURVE_PAD_B;
const CURVE_D_MIN = -30;
const CURVE_D_MAX = 30;
const CURVE_Y_MAX = 20;

/** Interactive NASA PHM08 asymmetric penalty curve (hover-scrubbable across d in [-30, +30]). */
function PenaltyCurve() {
  const [d, setD] = useState(10);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const W = CURVE_W;
  const H = CURVE_H;
  const padL = CURVE_PAD_L;
  const padR = CURVE_PAD_R;
  const padT = CURVE_PAD_T;
  const innerW = CURVE_INNER_W;
  const innerH = CURVE_INNER_H;
  const dMin = CURVE_D_MIN;
  const dMax = CURVE_D_MAX;
  const yMax = CURVE_Y_MAX;

  const x = (value: number) => padL + ((value - dMin) / (dMax - dMin)) * innerW;
  const y = (penalty: number) => padT + ((yMax - Math.min(penalty, yMax)) / yMax) * innerH;

  const handlePointer = useCallback((event: ReactPointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * CURVE_W;
    const ratio = clamp((svgX - CURVE_PAD_L) / CURVE_INNER_W, 0, 1);
    const nextD = Math.round(CURVE_D_MIN + ratio * (CURVE_D_MAX - CURVE_D_MIN));
    setD(nextD);
  }, []);

  const buildPath = (from: number, to: number, step = 0.5) => {
    const parts: string[] = [];
    for (let value = from; value <= to + 1e-9; value += step) {
      const penalty = nasaPenalty(value);
      parts.push(`${parts.length === 0 ? "M" : "L"}${x(value).toFixed(2)},${y(penalty).toFixed(2)}`);
    }
    return parts.join(" ");
  };

  const earlyPath = buildPath(dMin, -0.01);
  const latePath = buildPath(0.01, dMax);
  const penalty = nasaPenalty(d);
  const absD = Math.abs(d);
  const earlyAtAbs = nasaPenalty(-absD);
  const lateAtAbs = nasaPenalty(absD);
  const markerX = x(d);
  const markerY = y(penalty);
  const xTicks = [-30, -20, -10, 0, 10, 20, 30];
  const yTicks = [0, 5, 10, 15, 20];

  return (
    <div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        onPointerMove={handlePointer}
        onClick={handlePointer}
        className="h-auto w-full cursor-crosshair touch-pan-y select-none"
        role="img"
        aria-label="Interactive NASA PHM08 asymmetric penalty curve across prediction error d from -30 to +30 cycles"
      >
        <rect x={padL} y={padT} width={innerW} height={innerH} fill="rgba(255,255,255,0.02)" />
        {yTicks.map((tick) => (
          <g key={`y-${tick}`}>
            <line x1={padL} x2={W - padR} y1={y(tick)} y2={y(tick)} stroke="rgba(148,163,184,0.14)" strokeWidth={1} />
            <text x={padL - 8} y={y(tick) + 3} textAnchor="end" className="tnum fill-slate-300" fontSize={10}>
              {tick}
            </text>
          </g>
        ))}
        {xTicks.map((tick) => (
          <g key={`x-${tick}`}>
            <line x1={x(tick)} x2={x(tick)} y1={padT} y2={padT + innerH} stroke="rgba(148,163,184,0.12)" strokeWidth={1} />
            <text x={x(tick)} y={H - 17} textAnchor="middle" className="tnum fill-slate-300" fontSize={10}>
              {tick > 0 ? `+${tick}` : tick}
            </text>
          </g>
        ))}
        <line
          x1={x(0)}
          x2={x(0)}
          y1={padT}
          y2={padT + innerH}
          stroke="rgba(241,245,249,0.35)"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        {/* Early curve (#38BDF8 Mach Cyan) vs Late curve (#F43F5E Signal Rose) */}
        <path d={earlyPath} fill="none" stroke="#38BDF8" strokeWidth={2.4} strokeLinecap="round" />
        <path d={latePath} fill="none" stroke="#F43F5E" strokeWidth={2.4} strokeLinecap="round" />

        {/* Symmetric comparison markers at -|d| and +|d| */}
        <circle cx={x(-absD)} cy={y(earlyAtAbs)} r={3.5} fill="#38BDF8" stroke="#040812" strokeWidth={1.5} />
        <circle cx={x(absD)} cy={y(lateAtAbs)} r={3.5} fill="#F43F5E" stroke="#040812" strokeWidth={1.5} />

        {/* Active hover / slider scrubber */}
        <line
          x1={markerX}
          x2={markerX}
          y1={padT}
          y2={padT + innerH}
          stroke="#38BDF8"
          strokeOpacity={0.75}
          strokeWidth={1.1}
          strokeDasharray="4 3"
        />
        <circle
          cx={markerX}
          cy={markerY}
          r={5.5}
          fill={d >= 0 ? "#F43F5E" : "#38BDF8"}
          stroke="#F1F5F9"
          strokeWidth={1.6}
        />

        {/* Live hover readout pill inside plot */}
        <g transform={`translate(${padL + 10}, ${padT + 8})`}>
          <rect
            width="238"
            height="24"
            rx="5"
            fill="rgba(4,8,18,0.88)"
            stroke={d >= 0 ? "rgba(244,63,94,0.45)" : "rgba(56,189,248,0.45)"}
            strokeWidth="1"
          />
          <text x="10" y="16" className="tnum fill-slate-100 font-mono" fontSize={10.5}>
            d = {d >= 0 ? `+${d}` : d} cyc · score {penalty.toFixed(2)} ({d >= 0 ? "LATE" : "EARLY"})
          </text>
        </g>

        <text x={padL} y={H - 2} className="fill-slate-300" fontSize={10}>
          Hover chart or scrub d = predicted − true RUL · early: exp(−d/13)−1 · late: exp(d/10)−1
        </text>
      </svg>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <label htmlFor="phm08-d" className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
          Error d
        </label>
        <input
          id="phm08-d"
          type="range"
          min={dMin}
          max={dMax}
          step={1}
          value={d}
          onChange={(event) => setD(Number(event.target.value))}
          aria-label="Prediction error in flight cycles"
          className="min-w-[140px] flex-1"
        />
        <output
          htmlFor="phm08-d"
          className={`tnum w-full text-right font-mono text-xs sm:w-44 ${d >= 0 ? "text-rose-300" : "text-sky-300"}`}
        >
          d={d >= 0 ? "+" : ""}
          {d} → {penalty.toFixed(2)}
        </output>
      </div>

      <div className="tnum mt-2 grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-md border border-[#38BDF8]/30 bg-[#38BDF8]/[0.08] px-2.5 py-1.5 text-sky-100">
          <span className="font-mono text-slate-300">Early (−{absD}):</span>{" "}
          <span className="font-mono font-semibold text-[#38BDF8]">{earlyAtAbs.toFixed(2)}</span>
        </div>
        <div className="rounded-md border border-[#F43F5E]/30 bg-[#F43F5E]/[0.08] px-2.5 py-1.5 text-rose-100">
          <span className="font-mono text-slate-300">Late (+{absD}):</span>{" "}
          <span className="font-mono font-semibold text-rose-300">{lateAtAbs.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
}

export default function ScrollSections({ metrics, status, error, onRetry, onOpenModelCard }: Props) {
  const [docsUrl, setDocsUrl] = useState("/api/backend/docs");
  useEffect(() => {
    setDocsUrl(`${apiBaseUrl()}/docs`);
  }, []);

  const panelRefs = useRef<(HTMLElement | null)[]>([null, null, null, null]);
  const scrollCueRef = useRef<HTMLDivElement | null>(null);
  const setPanelRef = (index: number) => (el: HTMLElement | null) => {
    panelRefs.current[index] = el;
  };

  // Crossfade the four acts from sceneStore.smoothProgress (zero React state per frame).
  useEffect(() => {
    let raf = 0;
    const lastRounded = [-1, -1, -1, -1];
    let lastCueOpacity = -1;

    const loop = () => {
      const p = sceneStore.smoothProgress;
      const next = [
        1 - smoothstep(0.21, 0.24, p),
        smoothstep(0.24, 0.27, p) * (1 - smoothstep(0.47, 0.5, p)),
        smoothstep(0.5, 0.53, p) * (1 - smoothstep(0.73, 0.76, p)),
        smoothstep(0.76, 0.79, p),
      ];

      for (let i = 0; i < 4; i += 1) {
        const el = panelRefs.current[i];
        if (!el) continue;
        const opacity = next[i];
        const rounded = Math.round(opacity * 200) / 200;
        if (rounded === lastRounded[i]) continue;
        lastRounded[i] = rounded;

        const hidden = opacity <= 0.01;
        el.style.opacity = opacity.toFixed(3);
        el.style.transform = `translate3d(0, ${((1 - opacity) * 18).toFixed(1)}px, 0)`;
        el.style.visibility = hidden ? "hidden" : "visible";
        el.style.pointerEvents = hidden ? "none" : "auto";
        el.setAttribute("aria-hidden", hidden ? "true" : "false");
      }

      if (scrollCueRef.current) {
        const cueOpacity = Math.round((1 - smoothstep(0.01, 0.07, p)) * 100) / 100;
        if (cueOpacity !== lastCueOpacity) {
          lastCueOpacity = cueOpacity;
          scrollCueRef.current.style.opacity = cueOpacity.toFixed(2);
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const live = status === "live";
  const waking = status === "loading" || status === "waking";
  const comparison = metrics.model_comparison;
  const repoUrl = process.env.NEXT_PUBLIC_REPO_URL || DEFAULT_REPO_URL;

  return (
    <div className="relative">
      {/* 600vh scroll track with one sticky viewport and four stacked acts */}
      <div className="relative h-[600vh]">
        <div className="sticky top-0 h-screen overflow-hidden">
          {/* ACT 01 — Propulsion Overview (Hero) */}
          <section
            id="overview"
            ref={setPanelRef(0)}
            aria-label="Act 01 — Propulsion Overview"
            className="absolute inset-0 flex items-center"
          >
            <div className="scrim-left pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-36" aria-hidden="true" />
            <div className="relative mx-auto w-full max-w-7xl pb-10 pl-4 pr-10 pt-16 sm:px-6 sm:pb-12 sm:pt-16">
              <div className="max-w-xl">
                <EditorialReveal>
                  <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#38BDF8] sm:text-xs">
                    NASA C-MAPSS {metrics.subset} · Run-to-failure turbofan telemetry
                  </p>
                </EditorialReveal>
                <EditorialReveal delay={70}>
                  <h1 className="mt-3 text-[clamp(2.55rem,5.2vw,4.85rem)] font-semibold leading-[1.03] tracking-[-0.03em] text-[#F1F5F9]">
                    Remaining useful life,{" "}
                    <em className="font-serif font-normal italic tracking-[-0.01em] text-[#38BDF8]">explained.</em>
                  </h1>
                </EditorialReveal>
                <EditorialReveal delay={140}>
                  <p className="mt-4 max-w-[52ch] text-[15px] leading-[1.65] text-slate-200 sm:text-base">
                    A predictive maintenance workbench forecasting turbofan failure cycles across{" "}
                    {metrics.n_test_engines} unseen test engines. Pairs causal rolling-window sensor trends with tuned
                    LightGBM, asymmetric NASA PHM08 scoring, and TreeSHAP.
                  </p>
                </EditorialReveal>

                <EditorialReveal delay={200}>
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Link
                      href="/console"
                      className="inline-flex min-h-[48px] items-center rounded-xl bg-[#38BDF8] px-5 text-sm font-semibold text-[#040812] transition-colors hover:bg-sky-300"
                    >
                      Open console →
                    </Link>
                    <button
                      type="button"
                      onClick={onOpenModelCard}
                      className="inline-flex min-h-[48px] items-center rounded-xl border border-slate-400/25 bg-[#0B1324]/70 px-5 text-sm font-medium text-[#F1F5F9] backdrop-blur-sm transition-colors hover:border-[#38BDF8]/65 hover:text-white"
                    >
                      Read model card
                    </button>
                  </div>
                </EditorialReveal>

                {waking ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-[#38BDF8]/40 bg-[#0B1324]/85 px-3 py-2 text-xs text-sky-100 backdrop-blur-sm"
                  >
                    <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-[#38BDF8]" />
                    Waking inference server… showing the locked hold-out snapshot.
                    <button
                      type="button"
                      onClick={onRetry}
                      className="min-h-[36px] rounded-md border border-[#38BDF8]/50 px-2.5 text-xs font-medium text-sky-100 hover:bg-[#38BDF8]/10"
                    >
                      Retry
                    </button>
                  </div>
                ) : null}
                {status === "offline" ? (
                  <div
                    role="status"
                    className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-[#F43F5E]/40 bg-[#0B1324]/85 px-3 py-2 text-xs text-rose-100 backdrop-blur-sm"
                  >
                    <span>
                      Inference server unreachable — showing the locked hold-out snapshot
                      {error ? <span className="block text-[11px] text-rose-200/80">{error}</span> : null}
                    </span>
                    <button
                      type="button"
                      onClick={onRetry}
                      className="min-h-[36px] rounded-md border border-[#F43F5E]/50 px-2.5 text-xs font-medium text-rose-50 hover:bg-[#F43F5E]/10"
                    >
                      Retry connection
                    </button>
                  </div>
                ) : null}

                <EditorialReveal delay={270}>
                  <dl className="mt-6 grid max-w-xl grid-cols-3 gap-2 sm:mt-7 sm:gap-3">
                    <div className="surface-card rounded-xl p-3 sm:p-4">
                      <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-300">Hold-out RMSE</dt>
                      <dd className="tnum mt-1 text-xl font-semibold text-[#F1F5F9] sm:text-3xl">
                        {metrics.holdout_rmse.toFixed(2)}{" "}
                        <span className="font-mono text-xs font-normal text-slate-300">cyc</span>
                      </dd>
                      <dd className="mt-1 hidden text-[11px] text-slate-300 sm:block">
                        {metrics.n_test_engines} unseen engines
                      </dd>
                    </div>
                    <div className="surface-card rounded-xl p-3 sm:p-4">
                      <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-300">NASA PHM08</dt>
                      <dd className="tnum mt-1 text-xl font-semibold text-[#F1F5F9] sm:text-3xl">
                        {metrics.nasa_score.toFixed(1)}
                      </dd>
                      <dd className="mt-1 hidden text-[11px] text-slate-300 sm:block">asymmetric score</dd>
                    </div>
                    <div className="surface-card rounded-xl p-3 sm:p-4">
                      <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-300">90% Interval</dt>
                      <dd className="tnum mt-1 text-xl font-semibold text-[#F1F5F9] sm:text-3xl">
                        ±{metrics.conformal_q90.toFixed(1)}{" "}
                        <span className="font-mono text-xs font-normal text-slate-300">cyc</span>
                      </dd>
                      <dd className="mt-1 hidden text-[11px] text-slate-300 sm:block">
                        {(metrics.interval_coverage * 100).toFixed(1)}% conformal coverage
                      </dd>
                    </div>
                  </dl>
                </EditorialReveal>

                <p className="mt-3 text-[11px] text-slate-300 sm:text-xs">
                  {live
                    ? `Live from FastAPI · ${metrics.model_display_name} · held-out test_${metrics.subset}`
                    : `Locked hold-out snapshot · outputs/reports/evaluation_metrics.json · ${metrics.model_display_name}`}
                </p>
              </div>
            </div>

            {/* Subtle bottom scroll cue */}
            <div
              ref={scrollCueRef}
              aria-hidden="true"
              className="pointer-events-none absolute bottom-5 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 sm:flex"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.26em] text-slate-300">
                Scroll to inspect
              </span>
              <span className="relative h-6 w-px overflow-hidden bg-slate-400/25">
                <span className="scroll-hairline-runner absolute inset-x-0 top-0 h-3 bg-[#38BDF8]" />
              </span>
            </div>
          </section>

          {/* ACT 02 — Exploded Subsystems & Model Progression (right-aligned copy) */}
          <section
            id="sensors"
            ref={setPanelRef(1)}
            aria-label="Act 02 — Exploded Subsystems and Model Progression"
            aria-hidden="true"
            className="absolute inset-0 flex items-center"
            style={HIDDEN_PANEL}
          >
            <div className="scrim-right pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="relative mx-auto flex w-full max-w-7xl justify-end pb-6 pl-4 pr-10 pt-16 sm:px-6 sm:pb-8 sm:pt-20">
              <div className="max-w-xl">
                <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#38BDF8] sm:text-xs">
                  02 — Exploded Subsystems &amp; Models
                </p>
                <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.03em] text-[#F1F5F9] sm:text-4xl">
                  Raw single-cycle readings are noisy. Causal trend features are{" "}
                  <em className="font-serif font-normal italic text-[#38BDF8]">not.</em>
                </h2>
                <p className="mt-2.5 max-w-[52ch] text-sm leading-[1.6] text-slate-200 sm:text-[15px]">
                  Compressor fouling shifts readings by fractions of a percent per cycle. The pipeline keeps 14 active
                  channels and derives 112 causal features: rolling means (5, 15, 30 cycles), rolling volatility,
                  15-cycle OLS drift slopes (<span className="font-mono text-[#38BDF8]">s_3 T30</span>,{" "}
                  <span className="font-mono text-[#38BDF8]">s_4 T50</span>,{" "}
                  <span className="font-mono text-[#38BDF8]">s_11 Ps30</span>,{" "}
                  <span className="font-mono text-[#38BDF8]">s_12 phi</span>), and baseline deltas.
                </p>

                <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                  {STAGE_BADGES.map((stage) => (
                    <span
                      key={stage.label}
                      className={`inline-flex items-center gap-1.5 rounded-full border bg-[#0B1324]/80 px-2.5 py-0.5 font-mono backdrop-blur-sm ${stage.tone}`}
                    >
                      <span className="font-semibold">{stage.label}</span>
                      <span className="text-slate-300">· {stage.sensor}</span>
                    </span>
                  ))}
                </div>

                <div className="surface-card mt-3 overflow-x-auto rounded-xl p-3 sm:mt-4 sm:p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#F1F5F9]">Baseline → tuned model progression</h3>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-300">
                      5-fold grouped CV · unit_id
                    </span>
                  </div>
                  <table className="mt-2 w-full border-collapse text-left text-[11px] sm:text-xs">
                    <thead>
                      <tr className="border-b border-slate-400/20 font-mono text-[10px] uppercase tracking-wider text-slate-300">
                        <th scope="col" className="py-1.5 pr-2 font-medium">
                          Model
                        </th>
                        <th scope="col" className="py-1.5 pr-2 text-right font-medium">
                          RMSE
                        </th>
                        <th scope="col" className="py-1.5 pr-2 text-right font-medium">
                          MAE
                        </th>
                        <th scope="col" className="hidden py-1.5 pr-2 text-right font-medium sm:table-cell">
                          R²
                        </th>
                        <th scope="col" className="py-1.5 pr-2 text-right font-medium">
                          NASA Score
                        </th>
                        <th scope="col" className="hidden py-1.5 text-right font-medium sm:table-cell">
                          Late Rate
                        </th>
                      </tr>
                    </thead>
                    <tbody className="tnum">
                      {comparison.map((row) => (
                        <tr
                          key={row.model}
                          className={`border-b border-slate-400/10 last:border-b-0 ${
                            row.is_selected ? "bg-[#38BDF8]/10 text-[#F1F5F9]" : "text-slate-200"
                          }`}
                        >
                          <th scope="row" className="whitespace-nowrap py-1.5 pr-2 font-medium">
                            {row.display_name}
                            {row.is_selected ? (
                              <span className="ml-1.5 rounded border border-[#38BDF8]/45 bg-[#38BDF8]/15 px-1 py-0.5 font-mono text-[9px] font-semibold text-sky-200">
                                SELECTED
                              </span>
                            ) : null}
                          </th>
                          <td className="py-1.5 pr-2 text-right">{row.holdout_rmse.toFixed(2)}</td>
                          <td className="py-1.5 pr-2 text-right">{row.holdout_mae.toFixed(2)}</td>
                          <td className="hidden py-1.5 pr-2 text-right sm:table-cell">{row.holdout_r2.toFixed(3)}</td>
                          <td className="py-1.5 pr-2 text-right">{row.nasa_score.toFixed(1)}</td>
                          <td className="hidden py-1.5 text-right sm:table-cell">{(row.late_rate * 100).toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
                    Selected on grouped CV RMSE only, then scored once on {metrics.n_test_engines} unseen test engines.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* ACT 03 — Asymmetric Safety Penalty & Thermal Inspection (left-aligned copy) */}
          <section
            id="explainability"
            ref={setPanelRef(2)}
            aria-label="Act 03 — Asymmetric Risk and Thermal X-Ray"
            aria-hidden="true"
            className="absolute inset-0 flex items-center"
            style={HIDDEN_PANEL}
          >
            <div className="scrim-left pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="relative mx-auto w-full max-w-7xl pb-6 pl-4 pr-10 pt-16 sm:px-6 sm:pb-8 sm:pt-20">
              <div className="max-w-xl">
                <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#38BDF8] sm:text-xs">
                  03 — Asymmetric Risk &amp; Thermal X-Ray
                </p>
                <h2 className="mt-2.5 text-2xl font-semibold tracking-[-0.03em] text-[#F1F5F9] sm:text-4xl">
                  A late forecast costs exponentially more than an{" "}
                  <em className="font-serif font-normal italic text-[#38BDF8]">early warning.</em>
                </h2>
                <p className="mt-2.5 max-w-[52ch] text-sm leading-[1.6] text-slate-200 sm:text-[15px]">
                  NASA PHM08 penalizes early warnings gently (<span className="font-mono">e^(−d/13)−1</span>) while
                  late failures escalate steeply (<span className="font-mono">e^(d/10)−1</span>). Every forecast pairs
                  a split-conformal 90% interval (<span className="tnum font-mono">±{metrics.conformal_q90.toFixed(2)}</span>{" "}
                  cycles, <span className="tnum font-mono">{(metrics.interval_coverage * 100).toFixed(1)}%</span>{" "}
                  coverage) with TreeSHAP attribution across engine subsystems.
                </p>
                <div className="surface-card mt-3.5 rounded-xl p-3 sm:p-4">
                  <PenaltyCurve />
                </div>
                <p className="mt-2.5 font-mono text-[11px] tracking-wide text-slate-300">
                  X-RAY TARGETS · s_11 Ps30 (HPC) · s_4 T50 (LPT) · s_12 phi (Combustor)
                </p>
              </div>
            </div>
          </section>

          {/* ACT 04 — Locked Hold-Out Validation & Institutional Colophon (centered copy) */}
          <section
            id="validation"
            ref={setPanelRef(3)}
            aria-label="Act 04 — Locked Hold-Out Validation"
            aria-hidden="true"
            className="absolute inset-0 flex items-center"
            style={HIDDEN_PANEL}
          >
            <div className="scrim-center pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="relative mx-auto flex w-full max-w-4xl flex-col items-center px-6 pb-6 pt-16 text-center sm:px-6 sm:pb-8 sm:pt-20">
              <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#38BDF8] sm:text-xs">
                04 — Locked Hold-Out Validation
              </p>
              <h2 className="mt-2.5 max-w-2xl text-2xl font-semibold tracking-[-0.03em] text-[#F1F5F9] sm:text-4xl">
                One evaluation on {metrics.n_test_engines} engines the model never{" "}
                <em className="font-serif font-normal italic text-[#38BDF8]">saw.</em>
              </h2>
              <p className="mt-2.5 max-w-[56ch] text-sm leading-[1.6] text-slate-200 sm:text-[15px]">
                Regime normalization, rolling features, Optuna tuning, and conformal calibration were fit on the 100
                training engines only, then scored once on the locked NASA hold-out fleet.
              </p>

              {/* 4-card hairline KPI grid */}
              <dl className="mt-5 grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
                {[
                  {
                    label: "Unseen Test Fleet",
                    value: String(metrics.n_test_engines),
                    sub: `${metrics.subset} engines`,
                  },
                  {
                    label: "Hold-out RMSE",
                    value: metrics.holdout_rmse.toFixed(2),
                    sub: "cycles error",
                  },
                  {
                    label: "Hold-out MAE",
                    value: metrics.holdout_mae.toFixed(2),
                    sub: "cycles mean abs",
                  },
                  {
                    label: "Late Rate >10 cyc",
                    value: `${(metrics.late_rate * 100).toFixed(1)}%`,
                    sub: `${metrics.late_over_threshold} of ${metrics.n_test_engines} engines`,
                  },
                ].map((item) => (
                  <div key={item.label} className="surface-card rounded-xl p-3 sm:p-4">
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-300">{item.label}</dt>
                    <dd className="tnum mt-1.5 text-2xl font-semibold text-[#F1F5F9] sm:text-3xl">{item.value}</dd>
                    <dd className="mt-1 text-[11px] text-slate-300">{item.sub}</dd>
                  </div>
                ))}
              </dl>

              {/* Secondary real validation telemetry strip */}
              <p className="tnum mt-3 rounded-full border border-slate-400/20 bg-[#0B1324]/80 px-4 py-1.5 font-mono text-[11px] text-slate-200 backdrop-blur-sm">
                R² {metrics.holdout_r2.toFixed(3)} · NASA Score {metrics.nasa_score.toFixed(1)} · 90% Conformal Band ±
                {metrics.conformal_q90.toFixed(2)} cyc ({(metrics.interval_coverage * 100).toFixed(1)}% coverage)
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  href="/console"
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-[#38BDF8] px-4 text-sm font-semibold text-[#040812] transition-colors hover:bg-sky-300"
                >
                  Open diagnostic console →
                </Link>
                <button
                  type="button"
                  onClick={onOpenModelCard}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-400/25 bg-[#0B1324]/75 px-4 text-sm text-[#F1F5F9] backdrop-blur-sm transition-colors hover:border-[#38BDF8]/65"
                >
                  Model card
                </button>
                <a
                  href={docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-400/25 bg-[#0B1324]/75 px-4 text-sm text-[#F1F5F9] backdrop-blur-sm transition-colors hover:border-[#38BDF8]/65"
                >
                  API docs (/docs) ↗
                </a>
                <a
                  href={repoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-400/25 bg-[#0B1324]/75 px-4 text-sm text-[#F1F5F9] backdrop-blur-sm transition-colors hover:border-[#38BDF8]/65"
                >
                  GitHub ↗
                </a>
              </div>

              <footer className="mt-5 max-w-3xl space-y-1 border-t border-slate-400/15 pt-3.5 text-[11px] leading-relaxed text-slate-300">
                <p>
                  Data sourced from NASA Prognostics Center of Excellence — C-MAPSS Turbofan Engine Degradation
                  Simulation Dataset (<code>{metrics.subset}</code>).
                </p>
                <p className="text-slate-300/80">
                  Independent research &amp; engineering project — not affiliated with NASA, FAA, or EASA.
                </p>
              </footer>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
