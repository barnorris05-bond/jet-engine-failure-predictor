"use client";

import Link from "next/link";

import { scrollToProgress } from "@/components/dom/SmoothScroll";
import type { BackendStatus } from "@/hooks/useBackend";

const NAV_LINKS = [
  { label: "Overview", href: "#overview", stop: 0 },
  { label: "Sensors", href: "#sensors", stop: 0.34 },
  { label: "Risk Model", href: "#explainability", stop: 0.62 },
  { label: "Validation", href: "#validation", stop: 0.94 },
];

const STATUS_STYLES: Record<
  BackendStatus,
  { label: string; dot: string; text: string; ring: string }
> = {
  loading: {
    label: "Connecting",
    dot: "bg-slate-400",
    text: "text-slate-200",
    ring: "border-slate-400/30",
  },
  waking: {
    label: "Waking server",
    dot: "bg-[#38BDF8] animate-pulse",
    text: "text-sky-200",
    ring: "border-[#38BDF8]/40",
  },
  live: {
    label: "Live model",
    dot: "bg-[#2DD4BF]",
    text: "text-emerald-200",
    ring: "border-[#2DD4BF]/40",
  },
  offline: {
    label: "Offline fallback",
    dot: "bg-[#818CF8]",
    text: "text-indigo-200",
    ring: "border-[#818CF8]/40",
  },
};

function TurbineMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="9.25" strokeOpacity="0.55" />
      <circle cx="12" cy="12" r="5.2" strokeOpacity="0.32" />
      <path d="M12 6.2V10M17.5 9.4L14.6 11.2M16.7 16.9L14.2 14.3M12 17.8V14M7.3 16.9L9.8 14.3M6.5 9.4L9.4 11.2" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function StatusPill({ status }: { status: BackendStatus }) {
  const style = STATUS_STYLES[status];
  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 rounded-full border bg-[#0B1324]/80 px-3 py-1 text-xs font-medium ${style.ring} ${style.text}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      <span className="whitespace-nowrap">{style.label}</span>
    </span>
  );
}

type Props = {
  mode: "landing" | "console";
  status: BackendStatus;
  onOpenModelCard: () => void;
  onRetry?: () => void;
};

export default function HudNavbar({ mode, status, onOpenModelCard, onRetry }: Props) {
  if (mode === "console") {
    return (
      <header className="sticky top-0 z-30 border-b border-slate-400/15 bg-[#0B1324]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-md px-2 text-sm text-slate-300 transition-colors hover:text-[#F1F5F9]"
            >
              ← Observatory
            </Link>
            <span aria-hidden="true" className="hidden h-5 w-px bg-slate-400/20 sm:block" />
            <div className="hidden min-w-0 flex-col sm:flex">
              <span className="truncate font-mono text-sm font-semibold tracking-wide text-[#F1F5F9]">Engine Console</span>
              <span className="truncate text-[11px] text-slate-300">FD001 · Real-time RUL inference &amp; TreeSHAP</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusPill status={status} />
            {status !== "live" && onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-[44px] items-center rounded-md border border-slate-400/25 px-3 text-sm text-slate-200 transition-colors hover:border-[#38BDF8]/60 hover:text-[#F1F5F9]"
              >
                Retry API
              </button>
            ) : null}
            <button
              type="button"
              onClick={onOpenModelCard}
              className="inline-flex min-h-[44px] items-center rounded-md border border-slate-400/25 px-3 text-sm text-slate-200 transition-colors hover:border-[#38BDF8]/60 hover:text-[#F1F5F9]"
            >
              Model Card
            </button>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="fixed inset-x-0 top-0 z-30 border-b border-slate-400/15 bg-[#040812]/75 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-2 font-mono text-xs font-semibold tracking-[0.16em] text-[#F1F5F9] sm:text-sm"
          aria-label="Turbofan PHM home"
        >
          <span className="text-[#38BDF8]">
            <TurbineMark />
          </span>
          <span>
            TURBOFAN <span className="text-[#38BDF8]">{"//"}</span> PHM
          </span>
        </Link>

        <nav aria-label="Section navigation" className="hidden items-center gap-7 text-sm text-slate-300 lg:flex">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(event) => {
                event.preventDefault();
                scrollToProgress(item.stop);
              }}
              className="transition-colors hover:text-[#F1F5F9]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex">
            <StatusPill status={status} />
          </span>
          <button
            type="button"
            onClick={onOpenModelCard}
            className="hidden min-h-[44px] items-center rounded-lg border border-slate-400/25 px-3.5 text-sm text-slate-200 transition-colors hover:border-[#38BDF8]/60 hover:text-[#F1F5F9] md:inline-flex"
          >
            Model Card
          </button>
          <Link
            href="/console"
            className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-lg bg-[#38BDF8] px-3.5 text-sm font-semibold text-[#040812] transition-colors hover:bg-sky-300 sm:px-4"
          >
            Open console →
          </Link>
        </div>
      </div>
    </header>
  );
}
