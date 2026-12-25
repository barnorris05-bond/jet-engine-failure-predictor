"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import EditorialReveal from "@/components/dom/EditorialReveal";
import type { BackendStatus } from "@/hooks/useBackend";
import { sceneStore } from "@/state/sceneStore";
import { apiBaseUrl, type ModelMetricsResponse } from "@/utils/api";
import { smoothstep } from "@/utils/math";

type Props = {
  metrics: ModelMetricsResponse;
  status: BackendStatus;
  error: string | null;
  onRetry: () => void;
  onOpenModelCard: () => void;
};

const HIDDEN_PANEL: CSSProperties = { opacity: 0, visibility: "hidden", pointerEvents: "none" };

function nasaPenalty(d: number): number {
  return d < 0 ? Math.exp(-d / 13) - 1 : Math.exp(d / 10) - 1;
}

/** Interactive NASA PHM08 asymmetric penalty curve (local slider state only). */
function PenaltyCurve() {
  const [d, setD] = useState(10);
  const W = 640;
  const H = 210;
  const padL = 42;
  const padR = 12;
  const padT = 12;
  const padB = 32;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const yMax = 12;

  const x = (value: number) => padL + ((value + 40) / 80) * innerW;
  const y = (penalty: number) => padT + ((yMax - Math.min(penalty, yMax)) / yMax) * innerH;

  const buildPath = (from: number, to: number, step = 0.5) => {
    const parts: string[] = [];
    let started = false;
    for (let value = from; value <= to + 1e-9; value += step) {
      const penalty = nasaPenalty(value);
      if (penalty >= yMax + 0.5) {
        started = false;
        continue;
      }
      parts.push(`${started ? "L" : "M"}${x(value).toFixed(2)},${y(penalty).toFixed(2)}`);
      started = true;
    }
    return parts.join(" ");
  };

  const earlyPath = buildPath(-40, -0.01);
  const latePath = buildPath(0.01, 40);
  const penalty = nasaPenalty(d);
  const markerX = x(d);
  const markerY = y(penalty);
  const xTicks = [-40, -20, 0, 20, 40];
  const yTicks = [0, 2, 4, 6, 8, 10, 12];

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label="NASA PHM08 asymmetric penalty curve: early predictions decay slowly, late predictions grow exponentially"
      >
        <rect x={padL} y={padT} width={innerW} height={innerH} fill="rgba(255,255,255,0.02)" />
        {yTicks.map((tick) => (
          <g key={`y-${tick}`}>
            <line x1={padL} x2={W - padR} y1={y(tick)} y2={y(tick)} stroke="rgba(168,179,194,0.12)" strokeWidth={1} />
            <text x={padL - 8} y={y(tick) + 3} textAnchor="end" className="tnum fill-slate-400" fontSize={10}>
              {tick}
            </text>
          </g>
        ))}
        {xTicks.map((tick) => (
          <g key={`x-${tick}`}>
            <line x1={x(tick)} x2={x(tick)} y1={padT} y2={padT + innerH} stroke="rgba(168,179,194,0.1)" strokeWidth={1} />
            <text x={x(tick)} y={H - 16} textAnchor="middle" className="tnum fill-slate-400" fontSize={10}>
              {tick > 0 ? `+${tick}` : tick}
            </text>
          </g>
        ))}
        <line
          x1={x(0)}
          x2={x(0)}
          y1={padT}
          y2={padT + innerH}
          stroke="rgba(226,232,240,0.35)"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        <path d={earlyPath} fill="none" stroke="#93b4d4" strokeWidth={2.4} strokeLinecap="round" />
        <path d={latePath} fill="none" stroke="#d96055" strokeWidth={2.4} strokeLinecap="round" />
        <circle cx={x(-10)} cy={y(nasaPenalty(-10))} r={3.5} fill="#93b4d4" stroke="#0c1016" strokeWidth={1.5} />
        <circle cx={x(10)} cy={y(nasaPenalty(10))} r={3.5} fill="#d96055" stroke="#0c1016" strokeWidth={1.5} />
        <line
          x1={markerX}
          x2={markerX}
          y1={padT}
          y2={padT + innerH}
          stroke="#d99b43"
          strokeOpacity={0.7}
          strokeWidth={1}
          strokeDasharray="4 3"
        />
        <circle cx={markerX} cy={markerY} r={5} fill="#d99b43" stroke="#0c1016" strokeWidth={1.5} />
        <text x={padL} y={H - 2} className="fill-slate-400" fontSize={10}>
          d = predicted − true RUL (cycles) · left: early warning · right: late failure
        </text>
      </svg>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor="phm08-d" className="text-xs text-slate-300">
          Inspect error d
        </label>
        <input
          id="phm08-d"
          type="range"
          min={-40}
          max={40}
          step={1}
          value={d}
          onChange={(event) => setD(Number(event.target.value))}
          aria-label="Prediction error in flight cycles"
          className="min-w-[140px] flex-1"
        />
        <output
          htmlFor="phm08-d"
          className={`tnum w-full text-right font-mono text-xs sm:w-40 ${d >= 0 ? "text-rose-200" : "text-slate-200"}`}
        >
          d={d >= 0 ? "+" : ""}
          {d} → penalty {penalty.toFixed(2)}
        </output>
      </div>
      <p className="tnum mt-1.5 text-[11px] text-slate-400">
        Early d = −10 → {nasaPenalty(-10).toFixed(2)} · Late d = +10 → {nasaPenalty(10).toFixed(2)}. Late failure
        predictions cost exponentially more.
      </p>
    </div>
  );
}

export default function ScrollSections({ metrics, status, error, onRetry, onOpenModelCard }: Props) {
  const [docsUrl, setDocsUrl] = useState("/api/backend/docs");
  useEffect(() => {
    setDocsUrl(`${apiBaseUrl()}/docs`);
  }, []);

  const panelRefs = useRef<(HTMLElement | null)[]>([null, null, null, null]);
  const setPanelRef = (index: number) => (el: HTMLElement | null) => {
    panelRefs.current[index] = el;
  };

  // Crossfade the four acts from sceneStore.smoothProgress (zero React state per frame).
  useEffect(() => {
    let raf = 0;
    const lastRounded = [-1, -1, -1, -1];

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
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const live = status === "live";
  const waking = status === "loading" || status === "waking";
  const comparison = metrics.model_comparison;
  const topSensors = metrics.sensor_importance.slice(0, 4);
  const repoUrl = process.env.NEXT_PUBLIC_REPO_URL;

  return (
    <div className="relative">
      {/* 560vh scroll track with one sticky viewport and four stacked acts */}
      <div className="relative h-[560vh]">
        <div className="sticky top-0 h-screen overflow-hidden">
          {/* ACT 01 — Propulsion Overview (Hero) */}
          <section
            id="overview"
            ref={setPanelRef(0)}
            aria-label="Act 01 — Propulsion Overview"
            className="absolute inset-0 flex items-center"
          >
            <div className="scrim-left pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-40" aria-hidden="true" />
            <div className="relative mx-auto w-full max-w-7xl pb-6 pl-4 pr-10 pt-16 sm:px-6 sm:pb-8 sm:pt-20">
              <div className="max-w-xl">
                <EditorialReveal>
                  <p className="font-mono text-xs uppercase tracking-[0.22em] text-amber-300">
                    NASA C-MAPSS · Run-to-failure turbofan telemetry
                  </p>
                </EditorialReveal>
                <EditorialReveal delay={80}>
                  <h1 className="mt-4 text-4xl font-semibold leading-[1.04] tracking-[-0.03em] text-white sm:text-6xl lg:text-7xl">
                    Remaining useful life,{" "}
                    <em className="font-serif font-normal italic tracking-[-0.01em] text-amber-300">explained</em>
                  </h1>
                </EditorialReveal>
                <EditorialReveal delay={160}>
                  <p className="mt-5 max-w-[54ch] text-base leading-[1.65] text-slate-200 sm:text-[17px]">
                    A predictive maintenance engine forecasting turbofan failure cycles across 100 unseen test engines.
                    Pairs causal rolling-window sensor trends with tuned gradient-boosted trees and asymmetric NASA
                    PHM08 safety scoring.
                  </p>
                </EditorialReveal>

                <EditorialReveal delay={220}>
                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <Link
                      href="/console"
                      className="inline-flex min-h-[48px] items-center rounded-lg bg-sky-300 px-5 text-sm font-semibold text-ink transition-colors hover:bg-sky-200"
                    >
                      Open console →
                    </Link>
                    <button
                      type="button"
                      onClick={onOpenModelCard}
                      className="inline-flex min-h-[48px] items-center rounded-lg border border-white/20 bg-ink/40 px-5 text-sm font-medium text-slate-100 backdrop-blur-sm transition-colors hover:border-amber-300/60 hover:text-white"
                    >
                      Read model card
                    </button>
                  </div>
                </EditorialReveal>

                {waking ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-400/40 bg-ink/70 px-3 py-2 text-xs text-amber-100 backdrop-blur-sm"
                  >
                    <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />
                    Waking inference server… showing the locked hold-out snapshot.
                    <button
                      type="button"
                      onClick={onRetry}
                      className="min-h-[36px] rounded-md border border-amber-300/50 px-2.5 text-xs font-medium text-amber-50 hover:bg-amber-300/10"
                    >
                      Retry
                    </button>
                  </div>
                ) : null}
                {status === "offline" ? (
                  <div
                    role="status"
                    className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-rose-400/40 bg-ink/70 px-3 py-2 text-xs text-rose-100 backdrop-blur-sm"
                  >
                    <span>
                      Inference server unreachable — showing the locked hold-out snapshot
                      {error ? <span className="block text-[11px] text-rose-200/80">{error}</span> : null}
                    </span>
                    <button
                      type="button"
                      onClick={onRetry}
                      className="min-h-[36px] rounded-md border border-rose-300/50 px-2.5 text-xs font-medium text-rose-50 hover:bg-rose-300/10"
                    >
                      Retry connection
                    </button>
                  </div>
                ) : null}

                <EditorialReveal delay={300}>
                  <dl className="mt-8 grid max-w-xl grid-cols-3 gap-2 sm:gap-3">
                    <div className="hairline rounded-xl bg-ink/60 p-3 backdrop-blur-sm sm:p-4">
                      <dt className="text-[10px] uppercase tracking-wider text-slate-400 sm:text-xs">Hold-out RMSE</dt>
                      <dd className="tnum mt-1.5 text-2xl font-semibold text-white sm:text-3xl">
                        {metrics.holdout_rmse.toFixed(2)}
                      </dd>
                      <dd className="mt-1 hidden text-[11px] text-slate-400 sm:block">
                        cycles · {metrics.n_test_engines} unseen engines
                      </dd>
                    </div>
                    <div className="hairline rounded-xl bg-ink/60 p-3 backdrop-blur-sm sm:p-4">
                      <dt className="text-[10px] uppercase tracking-wider text-slate-400 sm:text-xs">NASA PHM08 Score</dt>
                      <dd className="tnum mt-1.5 text-2xl font-semibold text-white sm:text-3xl">
                        {metrics.nasa_score.toFixed(1)}
                      </dd>
                      <dd className="mt-1 hidden text-[11px] text-slate-400 sm:block">asymmetric penalty</dd>
                    </div>
                    <div className="hairline rounded-xl bg-ink/60 p-3 backdrop-blur-sm sm:p-4">
                      <dt className="text-[10px] uppercase tracking-wider text-slate-400 sm:text-xs">90% Interval</dt>
                      <dd className="tnum mt-1.5 text-2xl font-semibold text-white sm:text-3xl">
                        {(metrics.interval_coverage * 100).toFixed(1)}%
                      </dd>
                      <dd className="mt-1 hidden text-[11px] text-slate-400 sm:block">
                        split-conformal · ±{metrics.conformal_q90.toFixed(1)} cycles
                      </dd>
                    </div>
                  </dl>
                </EditorialReveal>
                <p className="mt-3 text-[11px] text-slate-400 sm:text-xs">
                  {live
                    ? `Live from FastAPI · ${metrics.model_display_name} · held-out test_FD001`
                    : `Locked hold-out snapshot from outputs/reports/evaluation_metrics.json · ${metrics.model_display_name}`}
                </p>
              </div>
            </div>
          </section>

          {/* ACT 02 — Sensor Degradation & Features (right-aligned copy) */}
          <section
            id="sensors"
            ref={setPanelRef(1)}
            aria-label="Act 02 — Sensor Degradation & Features"
            aria-hidden="true"
            className="absolute inset-0 flex items-center"
            style={HIDDEN_PANEL}
          >
            <div className="scrim-right pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="relative mx-auto flex w-full max-w-7xl justify-end pb-6 pl-4 pr-10 pt-16 sm:px-6 sm:pb-8 sm:pt-20">
              <div className="max-w-xl">
                <p className="font-mono text-xs uppercase tracking-[0.22em] text-amber-300">
                  02 — Sensor Degradation &amp; Features
                </p>
                <h2 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
                  Raw single-cycle readings are noisy. Causal trend features are not.
                </h2>
                <p className="mt-3 text-sm leading-[1.65] text-slate-200 sm:text-base">
                  Compressor fouling shifts readings by fractions of a percent per cycle — below noise. The pipeline
                  keeps 14 channels and derives 112 causal features: rolling means over 5 / 15 / 30 cycles, rolling
                  standard deviations over 5 / 15, a 15-cycle OLS drift slope and the delta against each engine&apos;s
                  first-10-cycle baseline.
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-200">
                  {topSensors.map((item) => (
                    <span
                      key={item.sensor_key}
                      className="tnum inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-ink/60 px-2.5 py-1 backdrop-blur-sm"
                    >
                      <span className="font-mono text-amber-200">{item.sensor_key}</span>
                      {item.label}
                      <span className="text-slate-400">
                        · {item.subsystem} · {(item.share * 100).toFixed(1)}%
                      </span>
                    </span>
                  ))}
                </div>
                <div className="hairline mt-3 overflow-x-auto rounded-xl bg-ink/65 p-3 backdrop-blur-sm sm:mt-4 sm:p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">Baseline → tuned model progression</h3>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      5-fold grouped CV · unit_id
                    </span>
                  </div>
                  <table className="mt-2 w-full border-collapse text-left text-[11px] sm:text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                        <th scope="col" className="py-1.5 pr-2 font-medium">
                          Model
                        </th>
                        <th scope="col" className="hidden py-1.5 pr-2 text-right font-medium sm:table-cell">
                          CV RMSE
                        </th>
                        <th scope="col" className="py-1.5 pr-2 text-right font-medium">
                          Hold-out RMSE
                        </th>
                        <th scope="col" className="py-1.5 pr-2 text-right font-medium">
                          MAE
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          NASA Score
                        </th>
                      </tr>
                    </thead>
                    <tbody className="tnum">
                      {comparison.map((row) => (
                        <tr
                          key={row.model}
                          className={`border-b border-white/5 last:border-b-0 ${
                            row.is_selected ? "bg-sky-400/10 text-white" : "text-slate-300"
                          }`}
                        >
                          <th scope="row" className="whitespace-nowrap py-1.5 pr-2 font-medium">
                            {row.display_name}
                            {row.is_selected ? (
                              <span className="ml-1.5 rounded bg-sky-300/20 px-1 py-0.5 text-[9px] font-semibold text-amber-100">
                                SELECTED
                              </span>
                            ) : null}
                          </th>
                          <td className="hidden py-1.5 pr-2 text-right sm:table-cell">{row.cv_rmse.toFixed(2)}</td>
                          <td className="py-1.5 pr-2 text-right">{row.holdout_rmse.toFixed(2)}</td>
                          <td className="py-1.5 pr-2 text-right">{row.holdout_mae.toFixed(2)}</td>
                          <td className="py-1.5 text-right">{row.nasa_score.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                    Winner chosen on grouped CV RMSE only, then scored once on {metrics.n_test_engines} unseen engines at
                    their final cycle. Regime normalization (KMeans k=6) and the {metrics.rul_cap}-cycle RUL cap are fit
                    on training data only.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* ACT 03 — Asymmetric Risk & Thermal X-Ray (left-aligned copy) */}
          <section
            id="explainability"
            ref={setPanelRef(2)}
            aria-label="Act 03 — Asymmetric Risk & Thermal X-Ray"
            aria-hidden="true"
            className="absolute inset-0 flex items-center"
            style={HIDDEN_PANEL}
          >
            <div className="scrim-left pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="relative mx-auto w-full max-w-7xl pb-6 pl-4 pr-10 pt-16 sm:px-6 sm:pb-8 sm:pt-20">
              <div className="max-w-xl">
                <p className="font-mono text-xs uppercase tracking-[0.22em] text-amber-300">
                  03 — Asymmetric Risk &amp; Thermal X-Ray
                </p>
                <h2 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-white sm:text-4xl">
                  A prediction 10 cycles late costs more than a prediction 10 cycles early.
                </h2>
                <p className="mt-3 text-sm leading-[1.65] text-slate-200 sm:text-base">
                  Aviation maintenance is asymmetric. An early shop visit is a scheduled inspection; running past
                  failure is an in-flight shutdown risk. NASA PHM08 encodes this: early warnings decay with a 13-cycle
                  constant, late predictions grow exponentially with a 10-cycle constant. Every forecast also carries a
                  90% conformal band (±{metrics.conformal_q90.toFixed(2)} cycles) and TreeSHAP attribution mapped to
                  HPC, LPT, fan/core, fuel and bleed subsystems.
                </p>
                <div className="hairline mt-4 rounded-xl bg-ink/65 p-3 backdrop-blur-sm sm:p-4">
                  <PenaltyCurve />
                </div>
                <p className="mt-3 font-mono text-[11px] tracking-wide text-slate-300">
                  X-RAY TARGETS · s_4 T50 (LPT) · s_11 Ps30 (HPC) · s_12 phi (fuel)
                </p>
              </div>
            </div>
          </section>

          {/* ACT 04 — Locked Hold-Out Validation & Colophon (centered copy) */}
          <section
            id="validation"
            ref={setPanelRef(3)}
            aria-label="Act 04 — Locked Hold-Out Validation"
            aria-hidden="true"
            className="absolute inset-0 flex items-center"
            style={HIDDEN_PANEL}
          >
            <div className="scrim-center pointer-events-none absolute inset-0" aria-hidden="true" />
            <div className="relative mx-auto flex w-full max-w-5xl flex-col items-center px-8 pb-6 pt-16 text-center sm:px-6 sm:pb-8 sm:pt-20">
              <p className="font-mono text-xs uppercase tracking-[0.22em] text-amber-300">
                04 — Locked Hold-Out Validation
              </p>
              <h2 className="mt-2 max-w-3xl text-xl font-semibold tracking-[-0.03em] text-white sm:mt-3 sm:text-4xl">
                One evaluation on {metrics.n_test_engines} engines the model never saw.
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-[1.65] text-slate-200 sm:mt-3">
                Features, hyperparameters and conformal quantiles were fit on the 100 training engines only. The NASA
                test fleet was scored once, at each engine&apos;s final observed cycle.
              </p>

              <dl className="mt-4 grid w-full grid-cols-2 gap-1.5 sm:mt-5 sm:grid-cols-3 sm:gap-2 lg:grid-cols-6">
                {[
                  { label: "Hold-out RMSE", value: metrics.holdout_rmse.toFixed(2), sub: "cycles" },
                  { label: "Hold-out MAE", value: metrics.holdout_mae.toFixed(2), sub: "cycles" },
                  { label: "R²", value: metrics.holdout_r2.toFixed(3), sub: "variance explained" },
                  { label: "NASA PHM08", value: metrics.nasa_score.toFixed(1), sub: "sum of penalties" },
                  {
                    label: "Late rate >10",
                    value: `${(metrics.late_rate * 100).toFixed(1)}%`,
                    sub: `${metrics.late_over_threshold} engines`,
                  },
                  {
                    label: "90% coverage",
                    value: `${(metrics.interval_coverage * 100).toFixed(1)}%`,
                    sub: `±${metrics.conformal_q90.toFixed(2)} cycles`,
                  },
                ].map((item) => (
                  <div key={item.label} className="hairline rounded-xl bg-ink/70 p-2.5 backdrop-blur-sm sm:p-3">
                    <dt className="text-[10px] uppercase tracking-wider text-slate-400">{item.label}</dt>
                    <dd className="tnum mt-1 text-lg font-semibold text-white sm:mt-1.5 sm:text-2xl">{item.value}</dd>
                    <dd className="mt-0.5 text-[10px] text-slate-400 sm:mt-1">{item.sub}</dd>
                  </div>
                ))}
              </dl>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:mt-5">
                <Link
                  href="/console"
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-sky-300 px-4 text-sm font-semibold text-ink transition-colors hover:bg-sky-200"
                >
                  Open diagnostic console →
                </Link>
                <button
                  type="button"
                  onClick={onOpenModelCard}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-white/20 bg-ink/40 px-4 text-sm text-slate-100 backdrop-blur-sm transition-colors hover:border-amber-300/60"
                >
                  Model card
                </button>
                <a
                  href={docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-white/20 bg-ink/40 px-4 text-sm text-slate-100 backdrop-blur-sm transition-colors hover:border-amber-300/60"
                >
                  API docs (/docs) ↗
                </a>
                {repoUrl ? (
                  <a
                    href={repoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-white/20 bg-ink/40 px-4 text-sm text-slate-100 backdrop-blur-sm transition-colors hover:border-amber-300/60"
                  >
                    GitHub ↗
                  </a>
                ) : null}
              </div>

              <footer className="mt-4 max-w-3xl space-y-1 border-t border-white/10 pt-3 text-[10px] leading-relaxed text-slate-400 sm:mt-6 sm:pt-4 sm:text-[11px]">
                <p>Data sourced from NASA Prognostics Center of Excellence (C-MAPSS Turbofan Degradation Dataset).</p>
                <p>
                  Independent research &amp; engineering project — not affiliated with NASA, FAA, or EASA. Not a
                  certified airworthiness or maintenance-planning tool.
                </p>
                <p className="hidden sm:block">
                  Model: {metrics.model_display_name}, trained on FD001, {metrics.rul_cap}-cycle piecewise-linear RUL
                  target, grouped by engine <code>unit_id</code>.
                </p>
              </footer>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
