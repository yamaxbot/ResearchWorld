/**
 * Чистый доменный модуль временной шкалы ResearchWorld.
 *
 * Строит исторические и непрерывно интерполированные срезы технологий и городов
 * исключительно на основе уже загруженных годовых счётчиков `yearCounts` (2020–2026)
 * без обращения к сети и без мутации исходного снимка города.
 */

/** Доступные скорости воспроизведения временной шкалы. */
export const TIMELINE_SPEEDS = Object.freeze([0.5, 1, 2, 3, 5, 10]);

/** Базовая скорость воспроизведения при 1x (лет данных в секунду реального времени). */
export const BASE_YEARS_PER_SECOND = 0.6;

/** Короткие названия месяцев на русском для отображения дробного года. */
const MONTH_LABELS_RU = Object.freeze([
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
]);

/** Степенной показатель для равномерного визуального раскрытия роста на фиксированной шкале города. */
const POPULAR_SCALE_EXPONENT = 0.42;

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Извлекает отсортированный список числовых лет из `yearCounts` технологии.
 *
 * @param {Record<string, number>|null|undefined} yearCounts
 * @returns {number[]}
 */
function parseYears(yearCounts) {
  if (!yearCounts || typeof yearCounts !== 'object') return [];
  return Object.keys(yearCounts)
    .map((k) => Number(k))
    .filter((y) => Number.isInteger(y) && Number.isFinite(Number(yearCounts[String(y)])))
    .sort((a, b) => a - b);
}

/**
 * Возвращает значение публикаций за указанный год с безопасным фоллбэком на ближайший известный год.
 *
 * @param {Record<string, number>} yearCounts
 * @param {number} year
 * @param {number[]} sortedYears
 * @returns {number}
 */
function countAtIntegerYear(yearCounts, year, sortedYears) {
  const direct = yearCounts?.[String(year)];
  if (direct !== undefined && direct !== null && Number.isFinite(Number(direct))) {
    return Math.max(0, Number(direct));
  }
  if (!sortedYears.length) return 0;
  if (year <= sortedYears[0]) return Math.max(0, Number(yearCounts[String(sortedYears[0])] || 0));
  if (year >= sortedYears[sortedYears.length - 1]) {
    return Math.max(0, Number(yearCounts[String(sortedYears[sortedYears.length - 1])] || 0));
  }
  // Линейная интерполяция при пропуске промежуточного года
  let lower = sortedYears[0];
  let upper = sortedYears[sortedYears.length - 1];
  for (const y of sortedYears) {
    if (y < year) lower = y;
    if (y > year) {
      upper = y;
      break;
    }
  }
  const lowVal = Math.max(0, Number(yearCounts[String(lower)] || 0));
  const upVal = Math.max(0, Number(yearCounts[String(upper)] || 0));
  const ratio = upper === lower ? 0 : (year - lower) / (upper - lower);
  return lerp(lowVal, upVal, ratio);
}

/**
 * Определяет границы доступной истории (minYear..maxYear) по набору технологий города.
 *
 * @param {object} bundle - Снимок города (live или demo).
 * @returns {{ minYear: number, maxYear: number, years: number[], hasHistory: boolean }}
 */
export function extractTimelineBounds(bundle) {
  const fallbackYear = Number.isInteger(bundle?.referenceYear) ? bundle.referenceYear : 2026;
  const yearSet = new Set();

  for (const tech of bundle?.technologies || []) {
    for (const y of parseYears(tech.yearCounts)) {
      yearSet.add(y);
    }
  }

  if (yearSet.size === 0) {
    return { minYear: fallbackYear, maxYear: fallbackYear, years: [fallbackYear], hasHistory: false };
  }

  const sorted = [...yearSet].sort((a, b) => a - b);
  const minYear = sorted[0];
  const maxYear = sorted[sorted.length - 1];
  const years = [];
  for (let y = minYear; y <= maxYear; y++) years.push(y);

  return {
    minYear,
    maxYear,
    years,
    hasHistory: maxYear > minYear,
  };
}

/**
 * Вычисляет показатели технологии для конкретного целого года на основе формул `metrics.py`.
 *
 * @param {object} tech
 * @param {number} intYear
 * @param {number[]} sortedYears
 * @param {{ sourceMode: string, maxVolume: number, minYear: number, maxYear: number }} opts
 * @returns {{ score: number, annualCount: number, twoYearVolume: number, growth: number }}
 */
function evaluateIntegerYear(tech, intYear, sortedYears, opts) {
  const yc = tech.yearCounts || {};
  const c0 = countAtIntegerYear(yc, intYear, sortedYears);
  const cPrev1 = intYear > opts.minYear ? countAtIntegerYear(yc, intYear - 1, sortedYears) : c0;
  const cPrev2 = intYear - 2 >= opts.minYear ? countAtIntegerYear(yc, intYear - 2, sortedYears) : cPrev1;
  const cPrev3 = intYear - 3 >= opts.minYear ? countAtIntegerYear(yc, intYear - 3, sortedYears) : cPrev2;

  const recent = c0 + cPrev1;
  const previous = cPrev2 + cPrev3;
  const growth =
    intYear <= opts.minYear ? 0 : Math.log2((recent + 20) / (previous + 20));

  if (opts.sourceMode === 'weak') {
    if (intYear >= opts.maxYear && Number.isFinite(tech.score)) {
      return {
        score: clamp(tech.score, 0, 100),
        annualCount: c0,
        twoYearVolume: tech.analytics?.recentVolume ?? recent,
        growth: Number.isFinite(tech.analytics?.growth) ? tech.analytics.growth : growth,
      };
    }
    if (intYear <= opts.minYear || recent <= 0) {
      return { score: 0, annualCount: c0, twoYearVolume: recent, growth: 0 };
    }
    const lastGrowth = Math.log2((c0 + 10) / (cPrev1 + 10));
    const beforeGrowth = Math.log2((cPrev1 + 10) / (cPrev2 + 10));
    const acceleration = lastGrowth - beforeGrowth;
    const support = Math.min(1, recent / 100);
    const momentum = clamp(growth / 2, 0, 1);
    const accel = clamp(acceleration / 1.5, 0, 1);
    const potential = clamp(100 * support * (0.8 * momentum + 0.2 * accel), 0, 100);
    return {
      score: Number(potential.toFixed(2)),
      annualCount: c0,
      twoYearVolume: recent,
      growth,
    };
  }

  if (opts.sourceMode === 'demo') {
    const endCount = countAtIntegerYear(yc, opts.maxYear, sortedYears);
    const baseScore = clamp((tech.metrics?.popularity ?? 0) * 100, 0, 100);
    const ratio = endCount > 0 ? clamp(c0 / endCount, 0, 1.35) : 0;
    const score = clamp(baseScore * Math.pow(ratio, 0.7), 0, 100);
    return {
      score: Number(score.toFixed(2)),
      annualCount: c0,
      twoYearVolume: recent,
      growth,
    };
  }

  // Режим popular: единая фиксированная шкала города (maxVolume) обеспечивает честное сравнение
  // всех зданий в любой год и наглядную динамику роста от ранних лет к 2026.
  const refMax = Math.max(100, Number(opts.maxVolume) || 100);
  const normalized = clamp(recent / refMax, 0, 1);
  const score = recent <= 0 ? 0 : clamp(100 * Math.pow(normalized, POPULAR_SCALE_EXPONENT), 0, 100);
  return {
    score: Number(score.toFixed(2)),
    annualCount: c0,
    twoYearVolume: recent,
    growth,
  };
}

/**
 * Рассчитывает состояние одной технологии в произвольный (в т.ч. дробный) момент времени `year`.
 *
 * @param {object} tech - Объект технологии из bundle.
 * @param {number} year - Момент времени (например, `2023.5`).
 * @param {{ sourceMode?: string, maxVolume?: number, minYear?: number, maxYear?: number }} [options]
 * @returns {{
 *   score: number,
 *   popularity: number|null,
 *   annualCount: number,
 *   twoYearVolume: number,
 *   growth: number,
 *   dynamics: 'growth'|'stable'|'decline'|'no_data',
 *   year: number
 * }}
 */
export function projectTechnologyAtYear(tech, year, options = {}) {
  const sortedYears = parseYears(tech?.yearCounts);
  const minYear = options.minYear ?? sortedYears[0] ?? 2020;
  const maxYear = options.maxYear ?? sortedYears[sortedYears.length - 1] ?? minYear;
  const clampedYear = clamp(year, minYear, maxYear);

  // Пропуск данных (no_data) никогда не превращается в синтетические нули.
  if (tech?.metrics?.popularity === null || tech?.metrics?.popularity === undefined) {
    return {
      score: 0,
      popularity: null,
      annualCount: 0,
      twoYearVolume: 0,
      growth: 0,
      dynamics: 'no_data',
      year: clampedYear,
    };
  }

  if (sortedYears.length === 0) {
    const score = clamp(Number.isFinite(tech.score) ? tech.score : tech.metrics.popularity * 100, 0, 100);
    return {
      score,
      popularity: clamp(score / 100, 0, 1),
      annualCount: 0,
      twoYearVolume: tech.analytics?.recentVolume ?? 0,
      growth: tech.analytics?.growth ?? 0,
      dynamics: tech.metrics?.dynamics || 'stable',
      year: clampedYear,
    };
  }

  const opts = {
    sourceMode: options.sourceMode || 'popular',
    maxVolume: options.maxVolume ?? 100000,
    minYear,
    maxYear,
  };

  const yLow = Math.floor(clampedYear);
  const yHigh = Math.min(maxYear, Math.ceil(clampedYear));
  const frac = clampedYear - yLow;

  const low = evaluateIntegerYear(tech, yLow, sortedYears, opts);
  const high = yHigh === yLow ? low : evaluateIntegerYear(tech, yHigh, sortedYears, opts);

  const score = Number(clamp(lerp(low.score, high.score, frac), 0, 100).toFixed(2));
  const annualCount = Math.max(0, Math.round(lerp(low.annualCount, high.annualCount, frac)));
  const twoYearVolume = Math.max(0, Math.round(lerp(low.twoYearVolume, high.twoYearVolume, frac)));
  const growth = Number(lerp(low.growth, high.growth, frac).toFixed(4));
  const dynamics = growth > 0.1 ? 'growth' : growth < -0.1 ? 'decline' : 'stable';

  return {
    score,
    popularity: clamp(score / 100, 0, 1),
    annualCount,
    twoYearVolume,
    growth,
    dynamics,
    year: clampedYear,
  };
}

/**
 * Создаёт неразрушающую проекцию всего города на заданный момент времени `year`.
 *
 * @param {object} baseBundle - Базовый неизменяемый снимок города.
 * @param {number} year - Целевой момент времени (целый или дробный год).
 * @returns {object} Новый снимок города с обновлёнными метриками технологий и сводкой `timeline`.
 */
export function projectBundleAtYear(baseBundle, year) {
  const bounds = extractTimelineBounds(baseBundle);
  const clampedYear = clamp(year, bounds.minYear, bounds.maxYear);
  const sourceMode = baseBundle.isSynthetic ? 'demo' : baseBundle.sourceMode || 'popular';
  const maxVolume = baseBundle.normalization?.maxVolume || 100000;

  let totalAnnualPublications = 0;
  let growingCount = 0;
  let decliningCount = 0;
  let stableCount = 0;

  const technologies = (baseBundle.technologies || []).map((tech) => {
    const projected = projectTechnologyAtYear(tech, clampedYear, {
      sourceMode,
      maxVolume,
      minYear: bounds.minYear,
      maxYear: bounds.maxYear,
    });
    totalAnnualPublications += projected.annualCount;
    if (projected.dynamics === 'growth') growingCount += 1;
    else if (projected.dynamics === 'decline') decliningCount += 1;
    else if (projected.dynamics === 'stable') stableCount += 1;

    return {
      ...tech,
      score: projected.score,
      timelineStats: projected,
      metrics: {
        ...tech.metrics,
        popularity: projected.popularity,
        interest: projected.popularity === null ? null : projected.popularity,
        dynamics: projected.dynamics,
      },
    };
  });

  return {
    ...baseBundle,
    technologies,
    timeline: {
      year: clampedYear,
      minYear: bounds.minYear,
      maxYear: bounds.maxYear,
      years: bounds.years,
      hasHistory: bounds.hasHistory,
      totalAnnualPublications,
      growingCount,
      decliningCount,
      stableCount,
    },
  };
}

/**
 * Форматирует значение года (целое или дробное) для компактного отображения в интерфейсе.
 *
 * @param {number} year
 * @returns {string}
 */
export function formatTimelineDate(year) {
  if (!Number.isFinite(year)) return '—';
  const nearestInt = Math.round(year);
  if (Math.abs(year - nearestInt) < 0.04) {
    return String(nearestInt);
  }
  const intYear = Math.floor(year);
  const monthIdx = Math.min(11, Math.max(0, Math.floor((year - intYear) * 12)));
  return `${MONTH_LABELS_RU[monthIdx]} ${intYear}`;
}

/**
 * Вычисляет процент роста из логарифмического коэффициента `growth` (log2).
 *
 * @param {number} growth
 * @returns {number}
 */
function growthToPercent(growth) {
  if (!Number.isFinite(growth)) return 0;
  return Math.round((2 ** growth - 1) * 100);
}

/**
 * Возвращает отсортированный рейтинг топ-N технологий города на активный срез времени.
 * Используется панелью «Лидеры года» для живого перестроения позиций при перемотке.
 *
 * @param {object} bundle - Спроектированный снимок города.
 * @param {number} [limit=5]
 * @returns {Array<{
 *   id: string,
 *   name: string,
 *   score: number,
 *   annualCount: number,
 *   growthPct: number,
 *   dynamics: string,
 *   rank: number
 * }>}
 */
export function selectTopLeaders(bundle, limit = 5) {
  const techs = (bundle?.technologies || []).filter(
    (t) => t?.metrics?.popularity !== null && t?.metrics?.popularity !== undefined,
  );
  const sorted = [...techs].sort((a, b) => {
    const scoreA = Number.isFinite(a.score) ? a.score : (a.metrics?.popularity || 0) * 100;
    const scoreB = Number.isFinite(b.score) ? b.score : (b.metrics?.popularity || 0) * 100;
    if (Math.abs(scoreB - scoreA) > 0.001) return scoreB - scoreA;
    const countA = a.timelineStats?.annualCount ?? 0;
    const countB = b.timelineStats?.annualCount ?? 0;
    if (countB !== countA) return countB - countA;
    return a.id.localeCompare(b.id);
  });

  return sorted.slice(0, Math.max(0, limit)).map((t, idx) => ({
    id: t.id,
    name: t.name,
    score: Number((Number.isFinite(t.score) ? t.score : (t.metrics?.popularity || 0) * 100).toFixed(1)),
    annualCount: t.timelineStats?.annualCount ?? t.analytics?.recentVolume ?? 0,
    growthPct: growthToPercent(t.timelineStats?.growth ?? t.analytics?.growth ?? 0),
    dynamics: t.metrics?.dynamics || 'stable',
    rank: idx + 1,
  }));
}

/**
 * Отбирает до `limit` наиболее заметных (растущих или лидирующих) технологий
 * для отображения плавающих 2D-пинов Felt над крышами 3D-башен.
 *
 * @param {object} bundle
 * @param {number} [limit=5]
 * @returns {Array<{
 *   id: string,
 *   plotId: string,
 *   name: string,
 *   score: number,
 *   growthPct: number,
 *   dynamics: string
 * }>}
 */
export function selectGrowthPins(bundle, limit = 5) {
  const techs = (bundle?.technologies || []).filter(
    (t) => t?.metrics?.popularity !== null && t?.metrics?.popularity !== undefined && t.plotId,
  );
  const ranked = [...techs].sort((a, b) => {
    const gA = a.timelineStats?.growth ?? a.analytics?.growth ?? 0;
    const gB = b.timelineStats?.growth ?? b.analytics?.growth ?? 0;
    const sA = Number.isFinite(a.score) ? a.score : (a.metrics?.popularity || 0) * 100;
    const sB = Number.isFinite(b.score) ? b.score : (b.metrics?.popularity || 0) * 100;
    // Приоритет: сочетание текущей высоты башни и выраженного роста
    const priorityA = sA + Math.max(0, gA) * 28;
    const priorityB = sB + Math.max(0, gB) * 28;
    if (Math.abs(priorityB - priorityA) > 0.001) return priorityB - priorityA;
    return a.id.localeCompare(b.id);
  });

  return ranked.slice(0, Math.max(0, limit)).map((t) => ({
    id: t.id,
    plotId: t.plotId,
    name: t.name,
    score: Math.round(Number.isFinite(t.score) ? t.score : (t.metrics?.popularity || 0) * 100),
    growthPct: growthToPercent(t.timelineStats?.growth ?? t.analytics?.growth ?? 0),
    dynamics: t.metrics?.dynamics || 'stable',
  }));
}
