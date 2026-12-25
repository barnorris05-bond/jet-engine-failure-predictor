# Jet Engine Failure Predictor — Exhaustive Frontend, Landing Page & Motion Blueprint

> **Design Objective:** Build an institutional-grade, visually breathtaking, deeply human-crafted **Aerospace Prognostics & Propulsion Observatory** for the **Jet Engine Failure Predictor** (NASA C-MAPSS).
>
> Think **Rolls-Royce Digital / Pratt & Whitney GTF Engine Health Monitoring** meets **Teenage Engineering / Dieter Rams industrial precision** and **Stripe Press / Linear editorial calm**—futuristic in subject and clarity, never "AI-generated neon slop."

---

## 1. Visual Philosophy: "Human-Crafted Futuristic Aerospace"

### 1.1 Eliminating the "AI-Generated" Look

Most AI-built dashboards feel identical: glowing purple-cyan gradients, bouncing neon cards, unreadable text over chaotic particles, and robotic sci-fi hacker jargon. We deliberately reject all of that.

| Avoid (Generic AI Slop) | Build Instead (Aerospace Industrial Craft) |
| :--- | :--- |
| Purple / magenta / neon-cyan gradients | **Machined Titanium Slate** (`#090c10`), **Graphite Surface** (`#11161d`), **Anodized Hairlines** (`rgba(226, 232, 240, 0.09)`), and restrained **Aviation Amber** (`#d99b43`) + **Thermal Coral** (`#d96055`) + **Instrument Cool Slate** (`#93b4d4`) |
| Heavy glowing glassmorphism boxes everywhere | Crisp, flat-layered architectural surfaces with subtle `1px` borders, quiet `backdrop-blur-md`, and intentional negative space |
| Gimmicky text-scramble hacker intros | Calm, authoritative **masked vertical slide + opacity settle** (`cubic-bezier(0.22, 1, 0.36, 1)`), fast and dignified |
| Bright particles floating behind paragraph text | Seamless **directional dark scrims** behind every copy column ensuring **WCAG AA (`>= 4.5:1`)** contrast at all times |
| Cramped slide-over sidebars for the main tool | A pure, uncluttered landing page (`/`) paired with a **dedicated full-page `/console` diagnostic portal** |
| Hardcoded / fake telemetry numbers | **100% live-driven** metrics from `/api/backend/model/metrics` with exact locked hold-out fallbacks and honest `[SIMULATED_TELEMETRY]` state |
| Robotic copy (`// 01 :: SYS_INIT`) | Human, precise aviation engineering language (`01 — Propulsion Overview`, `Remaining Useful Life`, `Late-prediction penalty`) |

---

## 2. Color System & Design Tokens (`globals.css` / `tailwind.config.ts`)

Inspired by real **EFIS (Electronic Flight Instrument System)** glass cockpits, brushed titanium turbine blades, and warm cabin instrument backlighting.

```css
:root {
  /* Core Surfaces (Machined Titanium Dark) */
  --bg-void: #080b0f;          /* Deepest stage canvas */
  --bg-base: #0c1016;          /* Primary page ground */
  --bg-surface: #11161e;       /* Elevated instrument panel */
  --bg-surface-hover: #161d27; /* Interactive hover plane */
  --bg-scrim: rgba(8, 11, 15, 0.88);

  /* Architectural Hairlines */
  --border-subtle: rgba(226, 232, 240, 0.08);
  --border-strong: rgba(226, 232, 240, 0.16);
  --border-active: rgba(217, 155, 67, 0.45);

  /* Typography Ink */
  --ink-primary: #eef2f6;      /* Headlines & key numbers */
  --ink-secondary: #a8b3c2;    /* Body copy (WCAG AA compliant) */
  --ink-muted: #6c798c;        /* Micro-labels, units, captions */

  /* Functional Aerospace Accents (Semantic Only) */
  --accent-nominal: #6ca6a2;   /* Calm sage-teal: Healthy engine (> 60 cycles) */
  --accent-amber: #d99b43;     /* Aviation amber: Watchlist (25–60 cycles) */
  --accent-critical: #d96055;  /* Thermal coral-red: Critical (≤ 25 cycles) */
  --accent-steel: #93b4d4;     /* Technical instrument blue: Neutral highlights */
}
```

### Usage Rules

* **90% neutral titanium/ink, 10% semantic accent.** Color always *means* something (health tier, drift direction, active state, or SHAP impact)—never pure decoration.
* **Zero rainbow gradients.** Subtle radial atmospheric vignettes (`#141b26` → `#080b0f`) give physical depth without looking synthetic.
* **Surface Texture:** Optional microscopic static film grain at `opacity: 0.015` (no CRT scanlines, no pulsing neon grids).

---

## 3. Typography & Hierarchy

Three purposefully paired fonts loaded via `next/font/google`:

1. **Display Serif / Editorial Contrast (`Instrument Serif` or `Newsreader` italic accent):** Used *sparingly* (1–2 words per major headline) for an unmistakable human, publication-grade signature alongside crisp grotesk type.
2. **Primary Sans (`Space Grotesk` or `Plus Jakarta Sans`):** Headlines, navigation, buttons, and body copy—tight tracking (`-0.025em` to `-0.03em`) on headings, calm `15px–16px` (`line-height: 1.65`) on body text, capped reading width (`52ch–56ch`).
3. **Technical Mono (`IBM Plex Mono`):** Flight cycles, sensor IDs (`s_11 · Ps30`), units (`°R`, `psia`, `rpm`), probabilities, and `01 / 04` act counters.

### Mandatory Typographic Rule

Apply `font-variant-numeric: tabular-nums` to **every single number** that updates or aligns (RUL readouts, slider values, RMSE/MAE/NASA scores, cycle counters, and SHAP deltas) so digits never jitter horizontally during interaction.

---

## 4. Motion, Transitions & Smoothness Choreography

Animations should feel like a **precision damped aircraft control surface**—zero bounce, zero lag, zero nausea.

### 4.1 Global Motion Language

* **Primary Easing:** `cubic-bezier(0.22, 1, 0.36, 1)` (smooth exponential deceleration — crisp start, velvety settle).
* **Micro-interaction Duration:** `160ms–220ms` (hover borders, active tabs, preset buttons).
* **Editorial Reveal Duration:** `550ms–700ms` (masked vertical text slide `y: 16px → 0px`, `opacity: 0 → 1`).
* **Scrollytelling Smoothness:** Use `Lenis` for gentle, damped scroll inertia (`lerp: 0.08`) synced directly with a zero-React-state store (`sceneStore.ts`) so the WebGL canvas stays locked at 60 FPS with zero React re-renders during scroll.

### 4.2 Signature Transitions

1. **Landing → `/console` Route Transition:** Clean opacity + subtle scale/y cross-fade (`280ms`) with shared persistent top-bar feel.
2. **Slider & Cycle Scrubber Response:** Immediate local visual feedback (`0ms` CSS slider thumb) + debounced API inference (`180ms`) with subtle numeric transition on the RUL readout (never flashing blank).
3. **Tab Switching inside `/console`:** Shared-element animated underline indicator (`layoutId` or smooth CSS `transform: translateX`) sliding cleanly between **Verdict & RUL**, **Sensor Trends**, and **TreeSHAP Attribution**.
4. **Reduced Motion Guarantee:** Under `@media (prefers-reduced-motion: reduce)`, automatically disable Lenis inertia, WebGL camera roll/auto-rotation, and slide reveals—falling back to instant, calm opacity changes.

---

## 5. Subtle 3D WebGL Stage (`TurbineScene.tsx`)

Keep the 3D scene **calm, architectural, and aerospace-authentic**—never distracting from the typography.

* **Subject:** A clean, minimal, semi-translucent **wireframe / anodized axial turbofan cutaway** (Fan, Low-Pressure Compressor, High-Pressure Compressor, Combustor, High-Pressure Turbine, Low-Pressure Turbine stages) rotating smoothly along its longitudinal axis.
* **Scroll-Linked Choreography (`SceneDirector.tsx`):**
  * **Act 01 (Overview):** Wide three-quarter profile of the engine resting gently on the right side of the viewport; calm breathing rotation.
  * **Act 02 (Sensors & Degradation):** Slow zoom/dolly toward the **High-Pressure Compressor (HPC)** and **LPT** stages—highlighting thermal rings softly in muted steel/amber.
  * **Act 03 (Asymmetric Risk & SHAP):** Clean exploded/separated axial ring spacing showing how individual subsystem signals aggregate into RUL.
  * **Act 04 (Validation):** Pulls back cleanly into a centered, still silhouette behind the executive summary and colophon.
* **Performance Guardrails:**
  * Pre-allocated Three.js `Vector3` / `Matrix4` objects (zero per-frame GC allocations).
  * Cap `devicePixelRatio` at `1.5` (and lower segment count automatically on mobile/low-power GPUs).
  * Clean `WebGLRenderer` disposal and `webglcontextlost` graceful fallback to a crisp static SVG turbine blueprint.
  * Subtle radial vignette + directional left-to-right dark scrim so text on the left is always razor-sharp.

---

## 6. Landing Page (`/`) — Complete 4-Act Narrative

### 6.1 Anchored Navigation (`HudNavbar.tsx`)

* **Left:** Clean minimal wordmark — `TURBOFAN // PHM` with subtle custom SVG turbine icon (1px geometric blades).
* **Center (Desktop):** 4 quiet single-line links: `Overview`, `Sensors`, `Risk Model`, `Validation`.
* **Right:**
  * Live API status pill: emerald dot (`Live model`), pulsing amber (`Waking server`), or muted amber (`Offline fallback`).
  * High-contrast primary CTA: **`Open console →`** (Next.js `<Link href="/console">`).

### 6.2 Act 01 — Propulsion Overview (Hero)

* **Layout:** Left-aligned editorial column over directional dark scrim; WebGL turbine engine breathing cleanly on the right.
* **Eyebrow:** `NASA C-MAPSS · Run-to-failure turbofan telemetry`
* **Headline:** `Remaining useful life,` *`explained`*
* **Body (2 calm sentences):** *"A predictive maintenance engine forecasting turbofan failure cycles across 100 unseen test engines. Pairs causal rolling-window sensor trends with XGBoost and asymmetric NASA PHM08 safety scoring."*
* **Actions:** Primary button **`Open console →`** (`/console`) + Secondary outline button **`Read model card`** (opens accessible `InfoModal.tsx`).
* **Compact Proof Strip (3 hairline-separated metrics, `tabular-nums`):**
  1. `Hold-out RMSE` (live from `/model/metrics`)
  2. `NASA PHM08 Score` (asymmetric penalty)
  3. `90% Interval` (split-conformal coverage)

### 6.3 Act 02 — Sensor Degradation & Modeling Progression

* **Purpose:** Teach *why* raw single-cycle readings aren't enough—and show real quantitative progress.
* **Content:**
  * Short explanation of HPC/LPT thermal drift (`s_4 T50`, `s_11 Ps30`, `s_12 phi`) and causal rolling slope windows ($w \in \{5, 15, 30\}$).
  * Clean hairline-ruled **Model Comparison Table** (Ridge Baseline → Random Forest → Tuned XGBoost) showing real executed `RMSE`, `MAE`, `R²`, `NASA Score`, and `Late-Prediction Rate`.

### 6.4 Act 03 — Asymmetric Safety Penalty & Explainability

* **Purpose:** Communicate the aviation safety philosophy plainly to both engineers and recruiters.
* **Interactive SVG Graphic:** Clean **NASA PHM08 Asymmetric Penalty Curve** comparing early warnings ($d < 0$, gentle $e^{-d/13} - 1$) against late failures ($d \ge 0$, steep $e^{d/10} - 1$).
* **Copy:** Explains how every prediction includes both a **90% conformal uncertainty band** and **TreeSHAP subsystem attribution**, never a black-box number.

### 6.5 Act 04 — Locked Hold-Out Validation & Colophon Footer

* Executive summary grid for the 100 unseen NASA `FD001` test engines.
* Clear CTAs: **`Open diagnostic console →`** (`/console`), **`Model card`**, **`API docs (/docs)`**, **`GitHub`**.
* Quiet institutional colophon footer:
  * *"Data sourced from NASA Prognostics Center of Excellence (C-MAPSS Turbofan Degradation Dataset)."*
  * *"Independent research & engineering project — not affiliated with NASA, FAA, or EASA."*

---

## 7. Dedicated Diagnostic Workbench (`/console`)

Full-viewport two-column mission-control interface (`grid-cols-1 lg:grid-cols-12`, generous padding, calm graphite surfaces):

### 7.1 Persistent Console Header

* **`← Observatory`** link back to `/`
* Title: **`Engine Console`** with crisp subtitle `FD001 · Real-time RUL inference & TreeSHAP`
* Live status pill (`Live model` / `Waking server` / `Offline fallback` + one-click **Retry API**)
* **`Model card`** modal button

### 7.2 Left Column (`lg:col-span-5`) — Controls & Telemetry Input

1. **Verified Presets Strip:**
   * **Nominal** (`> 60 cycles` — healthy early-life turbofan)
   * **Watchlist** (`25–60 cycles` — rising EGT & pressure drift)
   * **Critical** (`≤ 25 cycles` — near-failure thermal signature)
2. **Flight Cycle Scrubber (When viewing a sample trajectory):**
   * Clean horizontal scrubber stepping from Cycle `1` → end of life, updating all sensor sliders and live RUL simultaneously.
3. **Grouped Subsystem Sliders:**
   * Organized into collapsible/clean groups:
     * **High-Pressure Compressor (HPC):** `s_3 (T30 °R)`, `s_7 (P30 psia)`, `s_11 (Ps30 psia)`
     * **Low-Pressure Turbine (LPT):** `s_4 (T50 °R)`, `s_21 (W32 lbm/s)`
     * **Fan, Core & Fuel:** `s_8 (Nf rpm)`, `s_12 (phi)`, `s_15 (BPR)`
   * Every slider displays: human label, raw sensor code, live numeric value (`tabular-nums`), physical min/max, and a 1-line helper hint (*e.g., "Rising Ps30 signals HPC efficiency loss"*).

### 7.3 Right Column (`lg:col-span-7`) — Tabbed Diagnostic Output

Clean animated underline tabs:

1. **Tab 1 — Verdict & RUL Gauge:**
   * **Executive Status Card:** Semantic risk badge (`NOMINAL // FLY`, `WATCHLIST // SCHEDULE`, or `CRITICAL // GROUND`), large predicted RUL (`tabular-nums`, e.g. `42.8 cycles`), and 90% prediction interval (`34.1 – 51.5 cycles`).
   * **Precision Horizontal Gauge (`RulGauge.tsx`):** Track from `0` to `125` cycles marking `25` (Critical) and `60` (Watchlist) thresholds, shaded conformal uncertainty band, and exact pointer marker with zero overlapping text on `390px` mobile.
   * **Top 3 Driving Subsystems:** Instant scannable summary of the highest-magnitude SHAP drivers.
2. **Tab 2 — Sensor Trends (`SensorTrendChart.tsx`):**
   * Clean SVG/Recharts line plot showing normalized deviation (`σ` from healthy first-10-cycle baseline) for the key drifting channels, highlighting abnormal sensors in amber/coral.
3. **Tab 3 — TreeSHAP Attribution (`ShapChart.tsx`):**
   * Diverging horizontal bar chart centered at `base_value`:
     * Left / muted coral: **Reduces RUL** (wear / thermal stress)
     * Right / sage-teal: **Extends RUL** (healthy margin)
   * Human-readable subsystem names + exact right-aligned cycle delta (`-14.2 cyc`, `+6.8 cyc`).

### 7.4 Honest Connection States

* **Live Model (`emerald`):** Real FastAPI XGBoost + TreeSHAP response via `/api/backend/*`.
* **Waking Server (`pulsing amber`):** *"Waking inference server (free-tier cold start, up to 60s)..."*
* **Offline Fallback (`muted amber banner`):** Transparent local heuristic preview with exact failure reason + one-click **`Retry API`** button.

---

## 8. Accessibility, Responsive Design & Frontend Architecture Rules

* **Same-Origin Proxy:** `frontend/next.config.mjs` rewrites `/api/backend/:path*` → `${BACKEND_API_URL}/:path*` so browser requests never trigger CORS preflights on Vercel production or preview domains.
* **Responsive Breakpoints:** Verified cleanly at `1440×900`, `1280×720`, `768×1024`, and `390×844` — zero horizontal overflow, zero clipped sticky headers, `>= 44px` tap targets.
* **Keyboard & Screen Reader Access:**
  * `Esc` closes `InfoModal.tsx` with proper `role="dialog"`, `aria-modal="true"`, focus restoration, and body scroll locking.
  * All sliders, tabs, and buttons carry explicit `aria-label` / `aria-selected` attributes and crisp focus-visible rings (`ring-amber-400/60`).
* **SEO & Sharing Metadata (`layout.tsx`):** Complete Open Graph title, description, clean SVG favicon, and dark theme-color meta tag so sharing the Vercel link produces a sharp aerospace preview card.