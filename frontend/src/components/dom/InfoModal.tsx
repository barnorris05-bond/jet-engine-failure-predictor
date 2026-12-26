"use client";

import { useCallback, useEffect, useRef } from "react";

import type { BackendStatus } from "@/hooks/useBackend";
import type { HealthResponse, ModelMetricsResponse } from "@/utils/api";

type Props = {
  open: boolean;
  onClose: () => void;
  metrics: ModelMetricsResponse;
  health: HealthResponse;
  status: BackendStatus;
};

function formatNumber(value: number, digits = 2): string {
  return Number.isFinite(value) ? value.toFixed(digits) : "—";
}

export default function InfoModal({ open, onClose, metrics, health, status }: Props) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<Element | null>(null);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!open) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const node = dialogRef.current;
      if (!node) return;
      const focusable = node.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), select, input, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [open, onClose],
  );

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);
    const focusTimer = setTimeout(() => closeRef.current?.focus(), 0);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      const previous = previousFocusRef.current;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [open, handleKeyDown]);

  if (!open) return null;

  const sourceLabel = status === "live" ? "Live metrics from FastAPI" : "Locked hold-out snapshot (API offline)";
  const [first, second, ...rest] = metrics.model_comparison;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:p-8"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-card-title"
        tabIndex={-1}
        className="panel hairline my-auto w-full max-w-3xl rounded-xl p-5 shadow-2xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#38BDF8]">Model Card</p>
            <h2 id="model-card-title" className="mt-1 text-xl font-semibold text-[#F1F5F9] sm:text-2xl">
              {metrics.model_display_name}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {sourceLabel} · <span className="font-mono">{metrics.model_version}</span>
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md border border-slate-400/25 px-3 text-sm text-slate-200 transition-colors hover:border-[#38BDF8]/65 hover:text-[#F1F5F9]"
            aria-label="Close model card"
          >
            Close ✕
          </button>
        </div>

        <section className="mt-6" aria-labelledby="model-details-heading">
          <h3 id="model-details-heading" className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Model Details
          </h3>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div className="hairline rounded-lg bg-white/[0.02] p-3">
              <dt className="text-xs text-slate-400">Architecture</dt>
              <dd className="mt-1 font-medium text-white">{health.model_display_name || metrics.model_display_name}</dd>
            </div>
            <div className="hairline rounded-lg bg-white/[0.02] p-3">
              <dt className="text-xs text-slate-400">Training subset</dt>
              <dd className="tnum mt-1 font-medium text-white">{metrics.subset} · 100 engines</dd>
            </div>
            <div className="hairline rounded-lg bg-white/[0.02] p-3">
              <dt className="text-xs text-slate-400">Engineered features</dt>
              <dd className="tnum mt-1 font-medium text-white">{health.n_features ?? "—"} (14 sensors)</dd>
            </div>
            <div className="hairline rounded-lg bg-white/[0.02] p-3">
              <dt className="text-xs text-slate-400">RUL cap</dt>
              <dd className="tnum mt-1 font-medium text-white">{metrics.rul_cap} cycles</dd>
            </div>
            <div className="hairline rounded-lg bg-white/[0.02] p-3">
              <dt className="text-xs text-slate-400">Git SHA</dt>
              <dd className="mt-1 font-mono text-xs font-medium text-white">{metrics.git_sha || "unknown"}</dd>
            </div>
            <div className="hairline rounded-lg bg-white/[0.02] p-3">
              <dt className="text-xs text-slate-400">Trained at (UTC)</dt>
              <dd className="mt-1 font-mono text-xs font-medium text-white">{metrics.trained_at || "—"}</dd>
            </div>
          </dl>
        </section>

        <section className="mt-6" aria-labelledby="validation-protocol-heading">
          <h3 id="validation-protocol-heading" className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Validation Protocol
          </h3>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-300">
            <li>
              Zero-leakage 5-fold <span className="font-mono">StratifiedGroupKFold</span> grouped strictly by engine{" "}
              <span className="font-mono">unit_id</span>; every flight cycle of an engine stays in one fold.
            </li>
            <li>
              Constant-sensor drop, regime normalization, rolling windows, Optuna tuning and conformal calibration are
              fit on the 100 training engines only.
            </li>
            <li>
              The official NASA hold-out set (<span className="font-mono">test_FD001</span> +{" "}
              <span className="font-mono">RUL_FD001</span>, 100 unseen engines) is scored once at each engine&apos;s
              final observed cycle.
            </li>
            <li>
              Target: piecewise-linear RUL capped at {metrics.rul_cap} cycles. 90% intervals: split-conformal{" "}
              <span className="font-mono">±{formatNumber(metrics.conformal_q90, 2)}</span> cycles from out-of-fold
              residuals.
            </li>
          </ul>
        </section>

        <section className="mt-6" aria-labelledby="comparison-heading">
          <h3 id="comparison-heading" className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Model Comparison
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-400">
                  <th scope="col" className="py-2 pr-3 font-medium">Model</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">CV RMSE</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Hold-out RMSE</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">MAE</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">R²</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">NASA Score</th>
                  <th scope="col" className="py-2 text-right font-medium">Late Rate</th>
                </tr>
              </thead>
              <tbody className="tnum">
                {[first, second, ...rest].filter(Boolean).map((row) => (
                  <tr
                    key={row.model}
                    className={`border-b border-slate-400/10 ${row.is_selected ? "bg-[#38BDF8]/10 text-[#F1F5F9]" : "text-slate-300"}`}
                  >
                    <th scope="row" className="py-2 pr-3 font-medium">
                      {row.display_name}
                      {row.is_selected ? <span className="ml-1 text-[#38BDF8]">●</span> : null}
                    </th>
                    <td className="py-2 pr-3 text-right">{formatNumber(row.cv_rmse)}</td>
                    <td className="py-2 pr-3 text-right">{formatNumber(row.holdout_rmse)}</td>
                    <td className="py-2 pr-3 text-right">{formatNumber(row.holdout_mae)}</td>
                    <td className="py-2 pr-3 text-right">{formatNumber(row.holdout_r2, 3)}</td>
                    <td className="py-2 pr-3 text-right">{formatNumber(row.nasa_score, 1)}</td>
                    <td className="py-2 text-right">{(row.late_rate * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Selection uses grouped CV RMSE only (zero leakage). Hold-out: RMSE {formatNumber(metrics.holdout_rmse)} ·
            MAE {formatNumber(metrics.holdout_mae)} · NASA score {formatNumber(metrics.nasa_score, 1)} ·{" "}
            {(metrics.interval_coverage * 100).toFixed(1)}% 90% interval coverage on {metrics.n_test_engines} unseen
            engines.
          </p>
        </section>

        <section className="mt-6" aria-labelledby="limitations-heading">
          <h3 id="limitations-heading" className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Intended Use &amp; Limitations
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            This is a research and educational prognostics benchmark trained on simulated NASA C-MAPSS turbofan
            trajectories (single sea-level regime, HPC degradation for FD001). It is <strong>not</strong> a certified
            FAA/EASA airworthiness or maintenance-planning tool. Predictions assume sea-level nominal operating
            conditions and the sensor set of the simulation; multi-regime operation (FD002/FD004), unseen fault modes
            and real engine noise require retraining and certification. Late predictions are penalized exponentially
            by the NASA PHM08 score, so operational decisions must keep a human in the loop.
          </p>
        </section>

        <p className="mt-6 border-t border-white/10 pt-4 text-xs text-slate-400">
          Independent research project — not affiliated with NASA. Dataset: Saxena, Goebel, Simon &amp; Eklund,
          “Damage Propagation Modeling for Aircraft Engine Run-to-Failure Simulation”, PHM08, 2008.
        </p>
      </div>
    </div>
  );
}
