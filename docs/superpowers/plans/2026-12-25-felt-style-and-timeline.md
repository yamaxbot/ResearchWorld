# Felt.com Visual Redesign & Time-Travel Building Growth Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign ResearchWorld's web interface in the archival cartographic style of `felt.com` and add continuous interactive time-travel playback (`2020–2026`) with variable speeds (`0.5x`, `1x`, `2x`, `3x`, `5x`, `10x`) so users watch technologies and 3D buildings grow live using only existing local data.

**Architecture:**
1. A pure domain module `game/web/src/domain/timeline.js` derives deterministic yearly anchors (`2020–2026`) and continuously interpolated city snapshots (`projectBundleAtYear`) from existing `yearCounts` without mutating base bundles or downloading external data.
2. A lightweight playback UI & controller `game/web/src/ui/timelinePlayer.js` drives Play/Pause, scrubbing, year stepping, loop toggle, and playback speeds (`0.5x`, `1x`, `2x`, `3x`, `5x`, `10x`) synced via `requestAnimationFrame`.
3. `game/web/src/scene/cityScene.js` gains a zero-thrash `applyTimelineSnapshot(projectedBundle)` update path that smoothly interpolates building scale, tier upgrades, and plot dynamics rim colors in real time, plus a camera telemetry getter for the Felt-style top rail.
4. `game/web/index.html`, `game/web/explorer.css`, `game/web/styles.css`, and UI modules adopt Felt's Paper & Ink cartographic design system (`#f4f2ea` paper, `#1c1b18` ink & top telemetry rail, serif display typography, `#a7531b` terracotta kickers, crisp floating white inspector cards, `#f33f75` magenta interactive accents, and Felt 3.0 dark GIS styling in Night mode).

**Tech Stack:** Vanilla JavaScript ES Modules, Three.js 0.170.0, CSS Custom Properties, existing local Python stdlib HTTP server (`researchworld.cli serve` without `--daily`).

## Global Constraints
- Do NOT download or fetch any new OpenAlex data (`--daily` must remain off during development/testing; work exclusively with existing `data/releases/` snapshots).
- Preserve all existing routes (`#/`, `#/city/:dir/:mode`, `#/demo`), keyboard shortcuts (`R`, `Esc`), accessibility (`aria-*`, `prefers-reduced-motion`), and all existing unit tests in `game/web/tests/test-runner.html`.
- Keep all UI text rendering XSS-safe (`textContent`, never unsanitized `innerHTML` for data).
- Document all new and modified modules with clear JSDoc comments explaining contracts, inputs, and formulas.
- No external JS build step or npm packages; pure browser ES modules only.

## Review Focus
- Missing or sparse `yearCounts` (e.g., empty city or technology with 0 publications in early years) must never produce `NaN`, `Infinity`, or negative heights; minimum building height stays bounded within `buildableEnvelope`.
- Scrubbing or playing backwards (`2026 → 2020`) must smoothly shrink buildings and downgrade tiers without geometry leaks or stuck transitions.
- Switching cities, toggling `weak`/`popular`, or leaving a city route while playback is running must stop the playback loop cleanly and reset timeline state without stale callbacks firing.
- `prefers-reduced-motion` / "Уменьшенная анимация" must still allow scrubbing and stepping through years immediately without jarring animations.
- Open `techCard` and `techList` during playback must reflect metrics for the active timeline year and highlight the active year row without breaking scroll position or focus.

---

### Task 1: Pure Timeline Domain Engine (TDD)

**Files:**
- Create: `game/web/src/domain/timeline.js`
- Create: `game/web/tests/timeline.test.js`
- Modify: `game/web/tests/test-runner.html`

**Interfaces:**
- Produces:
  - `TIMELINE_SPEEDS`: `[0.5, 1, 2, 3, 5, 10]`
  - `BASE_YEARS_PER_SECOND`: `0.6` (at `1x`, 6 years play over 10 seconds)
  - `extractTimelineBounds(bundle)` -> `{ minYear: number, maxYear: number, years: number[], hasHistory: boolean }`
  - `projectTechnologyAtYear(tech, year, options)` -> `{ score, popularity, annualCount, twoYearVolume, growth, dynamics, year }`
  - `projectBundleAtYear(baseBundle, year)` -> shallow-cloned bundle with updated `technologies[].metrics`, `technologies[].score`, `technologies[].timelineStats`, and `timeline: { year, minYear, maxYear, totalAnnualPublications, growingCount }`
  - `formatTimelineDate(year)` -> human-readable Russian month+year or year label (e.g. `"Июл 2023"`, `"2026"`)

- [ ] **Step 1: Write failing tests in `game/web/tests/timeline.test.js` and register in `test-runner.html`**
  Cover:
  1. `extractTimelineBounds` extracts `[2020..2026]` from `yearCounts` and handles empty city gracefully.
  2. `projectTechnologyAtYear` in `popular` mode uses shared `maxVolume` reference monotonically so higher publication volume always produces higher score at any year `t`, and produces smooth fractional interpolation between years (e.g. `2023.5` lies strictly between `2023` and `2024`).
  3. `projectTechnologyAtYear` in `weak` mode computes historical potential from prior growth/acceleration and anchors cleanly to `tech.score` at `maxYear`.
  4. Edge cases: zero counts, missing intermediate years, out-of-range years clamped to `[minYear, maxYear]`, no `NaN`/`Infinity`, and `projectBundleAtYear` never mutates `baseBundle`.
  5. `formatTimelineDate` formats integer and fractional years cleanly in Russian.
- [ ] **Step 2: Run browser test runner to verify RED (fails because `timeline.js` does not exist yet)**
- [ ] **Step 3: Implement `game/web/src/domain/timeline.js` with thorough JSDoc comments**
- [ ] **Step 4: Run browser test runner to verify GREEN (all existing + new timeline tests pass)**

---

### Task 2: Timeline Playback Controller & Speed Controls (TDD)

**Files:**
- Create: `game/web/src/ui/timelinePlayer.js`
- Modify: `game/web/tests/timeline.test.js` (add pure playback state/stepping tests)

**Interfaces:**
- Consumes: `extractTimelineBounds`, `formatTimelineDate`, `TIMELINE_SPEEDS`, `BASE_YEARS_PER_SECOND` from `../domain/timeline.js`
- Produces:
  - `createTimelineState({ minYear, maxYear, initialYear, speed })` (pure testable state helper: `advance(dtSeconds)`, `setSpeed(s)`, `seek(year)`, `togglePlay()`, `stepYear(delta)`)
  - `createTimelinePlayer(containerEl, callbacks)` -> `{ mount(bundle), setYear(year), play(), pause(), setSpeed(speed), getState(), dispose() }`
  - Callbacks: `{ onTimeChange(year, meta) }`

- [ ] **Step 1: Add failing tests for `createTimelineState` in `game/web/tests/timeline.test.js`**
  Cover: `1x`/`2x`/`3x`/`5x`/`10x` advancement proportionality, clamping/auto-pause at `maxYear` (and restarting from `minYear` if Play pressed while at `maxYear`), loop toggle, `stepYear(±1)`, and invalid speed fallback.
- [ ] **Step 2: Run browser test runner to verify RED**
- [ ] **Step 3: Implement `game/web/src/ui/timelinePlayer.js`**
  Clean Felt-style floating timeline dock:
  - Play/Pause primary button (`#f33f75` Felt magenta accent when playing or primary action)
  - Step back / Step forward year buttons (`−1г` / `+1г`), Reset to 2020 button
  - Custom range scrubber with year tick marks (`2020`–`2026`), filled magenta progress track, and tabular current date readout (`ИЮЛ 2023`) + total annual papers badge
  - Speed selector strip (`0.5x`, `1x`, `2x`, `3x`, `5x`, `10x`) + Loop toggle (`↻`)
  - Keyboard shortcuts: `Space` toggles Play/Pause (when focus is not inside inputs), `[` / `]` changes speed, `,` / `.` steps years.
- [ ] **Step 4: Run browser test runner to verify GREEN**

---

### Task 3: Smooth Real-Time 3D Building Growth & Camera Telemetry

**Files:**
- Modify: `game/web/src/scene/cityScene.js`
- Modify: `game/web/src/data/demoAiCity.js`

**Interfaces:**
- Produces on `sceneHandle`:
  - `applyTimelineSnapshot(projectedBundle)` — lightweight frame-friendly update that updates building heights (`scale.y`), base widths (`scale.x/z`), smooth tier swaps without roofline pop, and plinth dynamics rim colors without resetting traffic simulation every frame.
  - `getCameraTelemetry()` — returns `{ x, z, bearingDeg, altitude, zoom }` for Felt's live top telemetry rail.
- Updates `demoAiCity.js`: attaches realistic synthetic `yearCounts` (`2020–2026`) to every demo technology (except `no_data` technology) so time travel works seamlessly in `#/demo` as well.
- Updates 3D palette constants in `cityScene.js`: warm cartographic sky/fog (`#eceee8` day, `#161614` night), Felt-harmonized dynamics colors (`#2f855a` growth, `#69685f` stable, `#c26d27` decline), and `#f33f75` magenta selection highlight ring.

- [ ] **Step 1: Add deterministic synthetic `yearCounts` (`2020–2026`) to `demoAiCity.js` and ensure `data.test.js` stays green**
- [ ] **Step 2: Implement `applyTimelineSnapshot`, smooth tier preservation, `getCameraTelemetry`, and Felt-harmonized 3D scene palette in `cityScene.js`**
- [ ] **Step 3: Verify existing + new unit tests pass**

---

### Task 4: Felt.com Visual Redesign & Timeline UI Integration

**Files:**
- Modify: `game/web/index.html`
- Modify: `game/web/explorer.css`
- Modify: `game/web/styles.css`
- Modify: `game/web/src/ui/shell.js`
- Modify: `game/web/src/ui/techCard.js`
- Modify: `game/web/src/ui/techList.js`
- Modify: `game/web/src/main.js`

**Key Visual & Integration Details:**
- Add Felt-style persistent dark top telemetry rail (`#telemetry-rail`, `#1c1b18`) with monospace tabular coordinates/metrics (`CAM`, `BRG`, `ZOOM` / `YEAR`, `CRS`, scalebar).
- Transform Catalog (`#/`) to Felt's Paper & Ink aesthetic: `#f4f2ea` archival paper background, subtle 24px dot-grid texture, `Newsreader` / `Georgia` display serif headlines, `Inter` sans UI, `JetBrains Mono` / `Consolas` monospace kickers (`#a7531b`), solid ink `#1c1b18` CTA + ghost paper CTA (`4px` radius), updated watercolor-and-ink cartographic hero SVG with `#f33f75` signal pins, crisp hairline-separated catalog grid, and dark `#1c1b18` footer.
- Transform 3D City Explorer chrome to Felt's floating crisp white inspector cards (`#ffffff`, `8px` radius, subtle cool-navy shadow, `1px solid rgba(28,27,24,0.12)`), transitioning to Felt 3.0 dark GIS theme (`#1c1b18` / `#26251f`) when `body[data-night="true"]`.
- Mount `timelinePlayer` in `#timeline-dock` inside `#demo-view` (visible in both live cities and `#/demo`), wired to `projectBundleAtYear` -> `sceneHandle.applyTimelineSnapshot`, throttled live updates to `techCard` (highlighting active year in bar chart + live score/publications at that moment), `techList`, and `#live-city-meta`.
- Keep clean modular CSS structure (`explorer.css` as the authoritative Felt design system layer with clear section comments).

- [ ] **Step 1: Update `index.html` with Google Fonts (`Newsreader`, `Inter`, `JetBrains Mono` with system fallbacks), Felt telemetry rail, paper-and-ink hero SVG, and `#timeline-dock` container**
- [ ] **Step 2: Rewrite `explorer.css` with complete Felt.com design tokens, light paper theme, Felt 3.0 dark night mode, and responsive timeline dock styling**
- [ ] **Step 3: Update `shell.js`, `techList.js`, `techCard.js`, and `main.js` to integrate timeline projection, live metric refresh, active year bar highlight, and live telemetry rail updates**

---

### Task 5: End-to-End Verification Before Completion

- [ ] **Step 1: Run full browser test suite (`http://127.0.0.1:8124/game/web/tests/test-runner.html`) and verify 0 failures**
- [ ] **Step 2: Visually inspect Catalog (`#/`), Live Popular City (`#/city/artificial-intelligence/popular`), Live Weak City (`#/city/artificial-intelligence/weak`), Night mode, and active Time-Travel playback (`2020 → 2026` at `1x`, `3x`, scrubbing, open Tech Card) in the live browser**
- [ ] **Step 3: Inspect console logs for zero JS/CSS/WebGL errors and verify screenshots match Felt aesthetic and show unmistakable building growth across years**
