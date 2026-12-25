import { test, assertTrue, assertEqual, assertClose } from './harness.js';
import {
  TIMELINE_SPEEDS,
  BASE_YEARS_PER_SECOND,
  extractTimelineBounds,
  projectTechnologyAtYear,
  projectBundleAtYear,
  formatTimelineDate,
  selectTopLeaders,
  selectGrowthPins,
} from '../src/domain/timeline.js';
import { createTimelineState } from '../src/ui/timelinePlayer.js';

function makePopularBundle() {
  return {
    directionId: 'artificial-intelligence',
    cityName: 'Искусственный интеллект',
    mode: 'live',
    sourceMode: 'popular',
    isSynthetic: false,
    referenceYear: 2026,
    normalization: { maxVolume: 100000, popularCut: 20000 },
    technologies: [
      {
        id: 'T_SURGE',
        name: 'ИИ в образовании',
        districtId: '3304',
        plotId: 'plot_T_SURGE',
        lifecycle: 'active',
        score: 100,
        yearCounts: {
          2020: 1000,
          2021: 1200,
          2022: 2000,
          2023: 7000,
          2024: 20000,
          2025: 40000,
          2026: 60000,
        },
        analytics: {
          recentVolume: 100000,
          previousVolume: 27000,
          growth: 1.88,
          acceleration: 0.2,
          potential: 80,
          popularity: 100,
        },
        metrics: {
          popularity: 1.0,
          interest: 1.0,
          spread: null,
          maturity: null,
          pace: null,
          dynamics: 'growth',
        },
      },
      {
        id: 'T_STEADY',
        name: 'Устоявшийся метод',
        districtId: '1702',
        plotId: 'plot_T_STEADY',
        lifecycle: 'active',
        score: 90,
        yearCounts: {
          2020: 12000,
          2021: 12000,
          2022: 12000,
          2023: 11500,
          2024: 11000,
          2025: 10000,
          2026: 9000,
        },
        analytics: {
          recentVolume: 19000,
          previousVolume: 22500,
          growth: -0.24,
          acceleration: -0.1,
          potential: 0,
          popularity: 90,
        },
        metrics: {
          popularity: 0.9,
          interest: 0.9,
          spread: null,
          maturity: null,
          pace: null,
          dynamics: 'decline',
        },
      },
    ],
  };
}

function makeWeakBundle() {
  return {
    directionId: 'artificial-intelligence',
    cityName: 'Искусственный интеллект',
    mode: 'live',
    sourceMode: 'weak',
    isSynthetic: false,
    referenceYear: 2026,
    normalization: { maxVolume: 100000, popularCut: 20000 },
    technologies: [
      {
        id: 'T_WEAK',
        name: 'ИИ в правоприменении',
        districtId: '3308',
        plotId: 'plot_T_WEAK',
        lifecycle: 'active',
        score: 56,
        yearCounts: {
          2020: 1500,
          2021: 1500,
          2022: 1400,
          2023: 2200,
          2024: 3400,
          2025: 5500,
          2026: 8800,
        },
        analytics: {
          recentVolume: 14300,
          previousVolume: 5600,
          growth: 1.35,
          acceleration: 0.05,
          potential: 56,
          popularity: 82,
        },
        metrics: {
          popularity: 0.56,
          interest: 0.56,
          spread: null,
          maturity: null,
          pace: null,
          dynamics: 'growth',
        },
      },
    ],
  };
}

test('timeline constants expose standard playback speed presets including 1x, 2x, 3x', () => {
  assertTrue(Array.isArray(TIMELINE_SPEEDS));
  assertTrue(TIMELINE_SPEEDS.includes(1));
  assertTrue(TIMELINE_SPEEDS.includes(2));
  assertTrue(TIMELINE_SPEEDS.includes(3));
  assertTrue(TIMELINE_SPEEDS.includes(5));
  assertTrue(BASE_YEARS_PER_SECOND > 0);
});

test('extractTimelineBounds reads min/max year from yearCounts and handles empty city safely', () => {
  const bounds = extractTimelineBounds(makePopularBundle());
  assertEqual(bounds.minYear, 2020);
  assertEqual(bounds.maxYear, 2026);
  assertEqual(bounds.years.length, 7);
  assertTrue(bounds.hasHistory);

  const emptyBounds = extractTimelineBounds({ technologies: [], referenceYear: 2026 });
  assertEqual(emptyBounds.minYear, 2026);
  assertEqual(emptyBounds.maxYear, 2026);
  assertEqual(emptyBounds.hasHistory, false);
});

test('popular mode projects monotonic city-scale heights and smooth fractional growth', () => {
  const bundle = makePopularBundle();
  const surge = bundle.technologies[0];
  const steady = bundle.technologies[1];

  const surge2020 = projectTechnologyAtYear(surge, 2020, {
    sourceMode: 'popular',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });
  const steady2020 = projectTechnologyAtYear(steady, 2020, {
    sourceMode: 'popular',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });
  // In 2020, steady (12k) is much taller than surging topic (1k)
  assertTrue(
    steady2020.score > surge2020.score,
    `Expected steady (${steady2020.score}) > surge (${surge2020.score}) in 2020`,
  );

  // Surging topic grows dramatically from 2020 -> 2023.5 -> 2026 and overtakes steady
  const surge2023 = projectTechnologyAtYear(surge, 2023, {
    sourceMode: 'popular',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });
  const surgeMid = projectTechnologyAtYear(surge, 2023.5, {
    sourceMode: 'popular',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });
  const surge2024 = projectTechnologyAtYear(surge, 2024, {
    sourceMode: 'popular',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });
  const surge2026 = projectTechnologyAtYear(surge, 2026, {
    sourceMode: 'popular',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });
  const steady2026 = projectTechnologyAtYear(steady, 2026, {
    sourceMode: 'popular',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });

  assertTrue(surge2023.score < surgeMid.score && surgeMid.score < surge2024.score);
  assertTrue(surge2026.score > surge2020.score + 40, 'Surging topic should visibly grow >40 pts');
  assertTrue(surge2026.score > steady2026.score, 'Surging topic should overtake steady topic by 2026');
  assertEqual(surge2026.dynamics, 'growth');
  assertEqual(steady2026.dynamics, 'decline');
});

test('weak mode starts low before momentum builds and anchors to published score at maxYear', () => {
  const bundle = makeWeakBundle();
  const weakTech = bundle.technologies[0];

  const early = projectTechnologyAtYear(weakTech, 2020, {
    sourceMode: 'weak',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });
  const mid = projectTechnologyAtYear(weakTech, 2024, {
    sourceMode: 'weak',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });
  const latest = projectTechnologyAtYear(weakTech, 2026, {
    sourceMode: 'weak',
    maxVolume: 100000,
    minYear: 2020,
    maxYear: 2026,
  });

  assertTrue(early.score < mid.score, `Expected early (${early.score}) < mid (${mid.score})`);
  assertTrue(mid.score < latest.score, `Expected mid (${mid.score}) < latest (${latest.score})`);
  assertClose(latest.score, 56, 0.05, 'Weak score at maxYear should anchor to published score');
});

test('projectBundleAtYear handles missing/zero counts without NaN and never mutates baseBundle', () => {
  const base = makePopularBundle();
  base.technologies.push({
    id: 'T_EMPTY',
    name: 'Пустая тема',
    districtId: '1702',
    plotId: 'plot_T_EMPTY',
    lifecycle: 'active',
    score: 0,
    yearCounts: { 2020: 0, 2026: 0 },
    analytics: { recentVolume: 0, previousVolume: 0, growth: 0 },
    metrics: { popularity: 0, interest: 0, spread: null, maturity: null, pace: null, dynamics: 'stable' },
  });
  const origSurgePop = base.technologies[0].metrics.popularity;

  // Out-of-bounds years should clamp safely
  const clampedLow = projectBundleAtYear(base, 2015);
  assertEqual(clampedLow.timeline.year, 2020);

  const projected = projectBundleAtYear(base, 2022.5);
  assertEqual(base.technologies[0].metrics.popularity, origSurgePop, 'Base bundle must not be mutated');
  for (const tech of projected.technologies) {
    assertTrue(Number.isFinite(tech.score), `score finite for ${tech.id}`);
    assertTrue(Number.isFinite(tech.metrics.popularity), `popularity finite for ${tech.id}`);
    assertTrue(tech.metrics.popularity >= 0 && tech.metrics.popularity <= 1);
  }
  assertTrue(projected.timeline.totalAnnualPublications > 0);
});

test('formatTimelineDate renders integer and fractional years cleanly in Russian', () => {
  assertEqual(formatTimelineDate(2020), '2020');
  assertEqual(formatTimelineDate(2026), '2026');
  const mid = formatTimelineDate(2023.5);
  assertTrue(mid.includes('2023'), `Expected 2023 in "${mid}"`);
  assertTrue(mid !== '2023', 'Fractional year should include month label');
});

test('timeline player state restarts from minYear when Play pressed at maxYear and scales with 1x/2x/3x speeds', () => {
  const state = createTimelineState({ minYear: 2020, maxYear: 2026, initialYear: 2026, speed: 1 });
  assertEqual(state.getSnapshot().playing, false);
  assertEqual(state.getSnapshot().year, 2026);

  // Pressing Play at the end rewinds to start so user immediately watches growth from 2020
  state.play();
  assertEqual(state.getSnapshot().playing, true);
  assertEqual(state.getSnapshot().year, 2020);

  state.advance(1);
  assertClose(state.getSnapshot().year, 2020 + BASE_YEARS_PER_SECOND, 1e-5);

  state.setSpeed(3);
  const before3x = state.getSnapshot().year;
  state.advance(1);
  assertClose(state.getSnapshot().year, before3x + BASE_YEARS_PER_SECOND * 3, 1e-5);

  // Invalid speeds are ignored safely
  state.setSpeed(-2);
  state.setSpeed(0);
  state.setSpeed(NaN);
  assertEqual(state.getSnapshot().speed, 3);
});

test('timeline player state stops at maxYear without loop, wraps with loop, and steps cleanly', () => {
  const state = createTimelineState({ minYear: 2020, maxYear: 2026, initialYear: 2025.5, speed: 2, loop: false });
  state.play();
  const endRes = state.advance(2);
  assertEqual(state.getSnapshot().year, 2026);
  assertEqual(state.getSnapshot().playing, false);
  assertEqual(endRes.reachedEnd, true);

  // Loop mode wraps back around minYear and keeps playing
  state.setLoop(true);
  state.seek(2025.8);
  state.play();
  state.advance(1);
  assertEqual(state.getSnapshot().playing, true);
  assertTrue(state.getSnapshot().year >= 2020 && state.getSnapshot().year < 2025);

  // Stepping pauses playback and snaps to integer year
  state.seek(2023.4);
  state.stepYear(1);
  assertEqual(state.getSnapshot().year, 2024);
  assertEqual(state.getSnapshot().playing, false);
  state.stepYear(-10);
  assertEqual(state.getSnapshot().year, 2020);
});

test('selectTopLeaders ranks technologies dynamically across years so surging tech overtakes steady tech', () => {
  const base = makePopularBundle();
  const leaders2020 = selectTopLeaders(projectBundleAtYear(base, 2020), 5);
  const leaders2026 = selectTopLeaders(projectBundleAtYear(base, 2026), 5);

  assertEqual(leaders2020.length, 2);
  assertEqual(leaders2020[0].id, 'T_STEADY', 'Steady tech leads in 2020');
  assertEqual(leaders2020[0].rank, 1);

  assertEqual(leaders2026[0].id, 'T_SURGE', 'Surging tech overtakes to rank #1 in 2026');
  assertEqual(leaders2026[0].rank, 1);
  assertTrue(leaders2026[0].growthPct > 0);
});

test('selectGrowthPins picks top visible technologies with formatted growth percentages', () => {
  const projected = projectBundleAtYear(makePopularBundle(), 2026);
  const pins = selectGrowthPins(projected, 3);
  assertEqual(pins.length, 2);
  assertEqual(pins[0].id, 'T_SURGE');
  assertTrue(Number.isFinite(pins[0].growthPct));
  assertTrue(typeof pins[0].plotId === 'string');
});
