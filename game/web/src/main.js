import { CITY_CATALOG } from './data/catalog.js';
import { createDemoAiCityBundle, applyDemoPresetToBundle } from './data/demoAiCity.js';
import { createLiveCityBundle } from './data/liveCity.js';
import { extractTimelineBounds, projectBundleAtYear, formatTimelineDate } from './domain/timeline.js';
import { createCustomCityStore, buildCustomCityRaw, exportCustomCityJson, parseCustomCityImport } from './domain/customCity.js';
import { renderCatalogView, renderDistrictBar } from './ui/shell.js';
import { createDemoControls } from './ui/demoControls.js';
import { createTechCardController } from './ui/techCard.js';
import { createTechListController } from './ui/techList.js';
import { createTimelinePlayer } from './ui/timelinePlayer.js';
import { createCustomCityPanel } from './ui/customCityPanel.js';
import { createFloatingPinsController } from './ui/floatingPins.js';
import { createLeaderboardController } from './ui/leaderboard.js';

const $ = (id) => document.getElementById(id);

const baseDemoBundle = createDemoAiCityBundle();
/** Локальное хранилище пользовательского города («Мой город»). */
const customStore = createCustomCityStore();
/** Кэш загруженных JSON-снимков городов, чтобы мгновенно извлекать полные ряды `yearCounts`. */
const cityJsonCache = new Map();

/** Неизменяемый базовый снимок активного города (исходные данные для проекций таймлайна). */
let baseCityBundle = baseDemoBundle;
/** Активный снимок (спроектированный на текущий год таймлайна). */
let currentBundle = baseDemoBundle;
let sceneHandle = null;
let selectedTechId = null;
let routeSequence = 0;
let isNight = false;
let hudHidden = false;
let reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let routeAbort = null;
let manifest = null;
let searchAbort = null;
let lastUiSyncAt = 0;

const catalogView = $('catalog-view');
const demoView = $('demo-view');
const sceneContainer = $('scene-container');
const techListPanel = $('tech-list-panel');
const legendPanel = $('legend-panel');
const hoverTooltip = $('hover-tooltip');

const floatingPins = createFloatingPinsController($('floating-pins-layer'), {
  onSelect: (id) => selectTechnology(id, true),
});

const leaderboard = createLeaderboardController($('leaderboard-panel'), {
  onSelect: (id) => selectTechnology(id, true),
  onClose() {
    $('btn-toggle-leaders').setAttribute('aria-pressed', 'false');
  },
});

function updateCustomCityBadge() {
  const badge = $('custom-city-count');
  if (badge) {
    badge.textContent = String(customStore.getItems().length);
  }
}

async function resolveFullTechnology(directionId, mode, techId) {
  const cacheKey = `${directionId}:${mode}`;
  if (!cityJsonCache.has(cacheKey)) {
    const suffix = manifest?.releaseId ? `?release_id=${encodeURIComponent(manifest.releaseId)}` : '';
    const raw = await api(`/api/cities/${directionId}/${mode}${suffix}`);
    cityJsonCache.set(cacheKey, raw);
  }
  const cityRaw = cityJsonCache.get(cacheKey);
  const found = (cityRaw?.technologies || []).find((t) => t.id === techId);
  if (!found) return null;
  return { ...found, directionId, mode };
}

const techList = createTechListController(
  {
    searchInput: $('tech-search'),
    districtSelect: $('district-filter'),
    listContainer: $('tech-list-items'),
  },
  {
    onSelect: (id) => selectTechnology(id, true),
  },
);

const techCard = createTechCardController($('tech-card-panel'), {
  onClose() {
    selectedTechId = null;
    sceneHandle?.setSelectedTechnology(null);
    techList.setSelected(null);
    customCityPanel.setSelected(null);
    floatingPins.setSelected(null);
    leaderboard.setSelected(null);
    demoControls.setSelectedTechnology(null);
  },
  onFocus: (id) => sceneHandle?.focusBuilding(id),
  onSelectRelated: (id) => selectTechnology(id, true),
  isInCustomCity: (id) => customStore.hasTechnology(id),
  onToggleCustomCity(tech, bundle) {
    if (customStore.hasTechnology(tech.id)) {
      customStore.removeTechnology(tech.id);
      updateCustomCityBadge();
      if (document.body.dataset.cityMode === 'custom') {
        rebuildCustomCityScene();
      }
      return false;
    }
    const baseTech = baseCityBundle.technologies.find((t) => t.id === tech.id) || tech;
    customStore.addTechnology({
      ...baseTech,
      directionId: baseTech.directionId || bundle.directionId,
      mode: baseTech.originMode || bundle.sourceMode || 'popular',
    });
    updateCustomCityBadge();
    customCityPanel.sync(customStore.load());
    return true;
  },
});

const customCityPanel = createCustomCityPanel($('custom-city-panel'), {
  async onSearch(query, signal) {
    const suffix = manifest?.releaseId ? `&release_id=${encodeURIComponent(manifest.releaseId)}` : '';
    const data = await api(`/api/search?q=${encodeURIComponent(query)}${suffix}`, signal);
    return data.results || [];
  },
  async onAdd(searchRow) {
    const full = await resolveFullTechnology(searchRow.directionId, searchRow.mode, searchRow.id);
    if (!full) return;
    const res = customStore.addTechnology(full);
    updateCustomCityBadge();
    if (res.added) {
      await rebuildCustomCityScene(full.id);
    }
  },
  onRemove(techId) {
    const res = customStore.removeTechnology(techId);
    updateCustomCityBadge();
    if (res.removed) {
      if (selectedTechId === techId) {
        techCard.closeTechnologyCard();
      }
      rebuildCustomCityScene();
    }
  },
  onClear() {
    customStore.clear();
    updateCustomCityBadge();
    techCard.closeTechnologyCard();
    rebuildCustomCityScene();
  },
  onExport() {
    const state = customStore.load();
    const jsonText = exportCustomCityJson(state);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = (state.name || 'my-city').toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-').replace(/^-|-$/g, '') || 'my-city';
    a.download = `${slug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return `Экспортировано технологий: ${state.items.length}`;
  },
  async onImport(jsonText) {
    const parsed = parseCustomCityImport(jsonText);
    if (!parsed.ok) return parsed;
    customStore.importState(parsed);
    updateCustomCityBadge();
    techCard.closeTechnologyCard();
    await rebuildCustomCityScene();
    return { ok: true, count: parsed.items.length };
  },
  onRename(name) {
    customStore.setName(name);
    if (baseCityBundle?.isCustomCity) {
      baseCityBundle = { ...baseCityBundle, cityName: name };
      currentBundle = { ...currentBundle, cityName: name };
      sceneContainer.setAttribute('aria-label', `Трёхмерная сцена: ${name}`);
    }
  },
  onSelect: (id) => selectTechnology(id, true),
  hasTechnology: (id) => customStore.hasTechnology(id),
});

const timelinePlayer = createTimelinePlayer($('timeline-dock'), {
  onTimeChange(year, meta) {
    if (!baseCityBundle) return;
    currentBundle = projectBundleAtYear(baseCityBundle, year);
    sceneHandle?.applyTimelineSnapshot(currentBundle, {
      instant: meta.scrubbing && reducedMotion,
      reconcileTraffic: !meta.playing && !meta.scrubbing,
    });
    updateTimelineSummary(currentBundle);
    updateTelemetryTimeline(year, meta.speed);

    // Во время плавного воспроизведения ограничиваем частоту обновлений DOM-списка и карточки (~8 Гц),
    // чтобы 3D-сцена удерживала стабильные 60 FPS; при паузе или клике обновляем мгновенно.
    const now = performance.now();
    if (!meta.playing || now - lastUiSyncAt >= 120) {
      lastUiSyncAt = now;
      floatingPins.updateBundle(currentBundle);
      leaderboard.update(currentBundle);
      if (selectedTechId) techCard.updateTimelineMetrics(currentBundle);
      if (!techListPanel.hidden) techList.updateBundleKeepFilters(currentBundle);
      if (!currentBundle.isSynthetic && !currentBundle.isCustomCity) updateLiveMetaLine(currentBundle);
    }
  },
});

const demoControls = createDemoControls($('demo-controls'), {
  onPresetChange(preset, scope) {
    baseCityBundle = applyDemoPresetToBundle(baseDemoBundle, preset, scope, baseCityBundle);
    const tlState = timelinePlayer.getState();
    currentBundle = projectBundleAtYear(baseCityBundle, tlState.year);
    refreshDemo();
  },
  onReset() {
    baseCityBundle = createDemoAiCityBundle();
    const bounds = timelinePlayer.mount(baseCityBundle);
    currentBundle = projectBundleAtYear(baseCityBundle, bounds.maxYear);
    updateTimelineSummary(currentBundle);
    refreshDemo();
    sceneHandle?.resetOverview();
  },
});

function refreshDemo() {
  sceneHandle?.applyWorldRelease(currentBundle);
  techList.setBundle(currentBundle);
  if (selectedTechId) selectTechnology(selectedTechId);
}

/**
 * Перестраивает 3D-сцену и таймлайн пользовательского города после добавления или удаления здания.
 *
 * @param {string|null} [focusTechId] - Если передан, плавно фокусирует камеру на новом здании.
 */
async function rebuildCustomCityScene(focusTechId = null) {
  if (document.body.dataset.cityMode !== 'custom') return;
  const sequence = ++routeSequence;
  const prevState = customStore.load();
  customCityPanel.sync(prevState);

  timelinePlayer.unmount();
  sceneHandle?.dispose();
  sceneHandle = null;
  hoverTooltip.hidden = true;

  const bundle = createLiveCityBundle(buildCustomCityRaw(prevState));
  await mountBundle(bundle, sequence, { keepCustomPanelOpen: true });
  if (sequence === routeSequence && focusTechId) {
    selectTechnology(focusTechId, true);
  }
}

function updateTimelineSummary(bundle) {
  const tl = bundle.timeline;
  if (!tl) {
    timelinePlayer.setSummary('');
    return;
  }
  const pubText = `${tl.totalAnnualPublications.toLocaleString('ru-RU')} публ./год`;
  const growthText = `рост: ${tl.growingCount} из ${bundle.technologies.length}`;
  timelinePlayer.setSummary(`${pubText} · ${growthText}`);
}

function updateTelemetryTimeline(year, speed) {
  const yearWrap = $('tel-time-wrap');
  const speedWrap = $('tel-speed-wrap');
  if (!yearWrap || !speedWrap) return;
  const active = Number.isFinite(year);
  yearWrap.hidden = !active;
  speedWrap.hidden = !active;
  if (active) {
    $('tel-year').textContent = formatTimelineDate(year);
    $('tel-speed').textContent = `${speed}x`;
  }
}

function updateTelemetryRail() {
  const isCity = document.body.dataset.view === 'city';
  if (isCity && sceneHandle) {
    const cam = sceneHandle.getCameraTelemetry();
    $('tel-k1').textContent = 'CAM X';
    $('tel-v1').textContent = `${cam.x >= 0 ? '+' : ''}${cam.x.toFixed(1)}`;
    $('tel-k2').textContent = 'CAM Z';
    $('tel-v2').textContent = `${cam.z >= 0 ? '+' : ''}${cam.z.toFixed(1)}`;
    $('tel-k3').textContent = 'BRG';
    $('tel-v3').textContent = `${String(cam.bearingDeg.toFixed(1)).padStart(5, '0')}°`;
    $('tel-k4').textContent = 'ZOOM';
    $('tel-v4').textContent = cam.zoom.toFixed(1);
    $('tel-crs').textContent = currentBundle.isCustomCity
      ? 'MY-CITY:V1'
      : currentBundle.isSynthetic
        ? 'RW-DEMO:V1'
        : 'OPENALEX:V2';
    $('tel-scale-label').textContent = `${cam.altitude} m`;
  } else {
    const scrollMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.round((window.scrollY / scrollMax) * 100);
    $('tel-k1').textContent = 'ATLAS';
    $('tel-v1').textContent = '20 × 2';
    $('tel-k2').textContent = 'SPAN';
    $('tel-v2').textContent = '2020–2026';
    $('tel-k3').textContent = 'VIEW';
    $('tel-v3').textContent = `${String(pct).padStart(3, '0')}%`;
    $('tel-k4').textContent = 'ZOOM';
    $('tel-v4').textContent = '11.0';
    $('tel-crs').textContent = 'OPENALEX:V2';
    $('tel-scale-label').textContent = '730 d';
    updateTelemetryTimeline(NaN, 1);
  }
}

function selectTechnology(id, focus = false) {
  const tech = currentBundle.technologies.find((t) => t.id === id);
  if (!tech) return;
  selectedTechId = id;
  sceneHandle?.setSelectedTechnology(id);
  techList.setSelected(id);
  customCityPanel.setSelected(id);
  floatingPins.setSelected(id);
  leaderboard.setSelected(id);
  demoControls.setSelectedTechnology(tech);
  techCard.openTechnologyCard(id, currentBundle, sceneHandle?.getMetricsSnapshot());
  if (focus) sceneHandle?.focusBuilding(id);
}

function toggleList(force) {
  const open = typeof force === 'boolean' ? force : techListPanel.hidden;
  techListPanel.hidden = !open;
  $('btn-toggle-list').setAttribute('aria-expanded', String(open));
  if (open) {
    techList.updateBundleKeepFilters(currentBundle);
  }
}

function toggleLegend(force) {
  const open = typeof force === 'boolean' ? force : legendPanel.hidden;
  legendPanel.hidden = !open;
  $('btn-toggle-legend').setAttribute('aria-expanded', String(open));
}

function disposeScene() {
  timelinePlayer.unmount();
  customCityPanel.close();
  floatingPins.clear();
  leaderboard.hide();
  sceneHandle?.dispose();
  sceneHandle = null;
  hoverTooltip.hidden = true;
  techCard.closeTechnologyCard();
  toggleLegend(false);
}

async function api(url, signal) {
  const response = await fetch(url, { signal, cache: 'no-store' });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
  return body;
}

async function refreshCatalog(signal) {
  try {
    manifest = await api('/api/catalog', signal);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    manifest = null;
  }
  const byId = new Map((manifest?.directions || []).map((d) => [d.id, d]));
  $('atlas-technology-total').textContent = manifest?.directions
    ? manifest.directions
        .reduce((total, d) => total + d.counts.weak + d.counts.popular, 0)
        .toLocaleString('ru-RU')
    : '—';
  renderCatalogView(
    $('catalog-grid'),
    CITY_CATALOG.map((d) => ({ ...d, ...byId.get(d.id), liveReady: Boolean(manifest?.releaseId) })),
  );
  $('catalog-status').textContent = manifest?.releaseId
    ? `Локальный срез ${new Date(manifest.generatedAt).toLocaleDateString('ru-RU')} · 40 городов · 2020–2026`
    : 'Локальный набор данных недоступен. Демонстрация открывается отдельно.';
}

function updateLiveMetaLine(bundle) {
  const corpus = Object.values(bundle.coverage || {}).reduce((s, v) => s + v.actual, 0);
  const yearStr = bundle.timeline ? formatTimelineDate(bundle.timeline.year) : String(bundle.referenceYear);
  const pubPart = bundle.timeline
    ? ` · ${bundle.timeline.totalAnnualPublications.toLocaleString('ru-RU')} публ. (${yearStr})`
    : '';
  $('live-city-meta').textContent =
    `${bundle.technologies.length} технологий · ${corpus.toLocaleString('ru-RU')} работ в корпусе${pubPart}`;
}

function liveInfo(bundle) {
  const hasTimeline = Boolean(bundle.timeline?.hasHistory);
  $('observation-status').hidden = hasTimeline;
  const observationDate = $('observation-date');
  observationDate.dateTime = bundle.generatedAt;
  observationDate.textContent = new Date(bundle.generatedAt).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  $('observation-mode').textContent =
    bundle.sourceMode === 'weak' ? 'Ранние сигналы роста' : 'Научная популярность';
  document.body.dataset.cityMode = bundle.sourceMode;
  $('live-city-population').textContent = '';

  const weak = bundle.sourceMode === 'weak';
  $('live-city-info').hidden = false;
  $('live-city-title').textContent = bundle.cityName;
  $('live-city-subtitle').textContent = weak ? 'Город слабых сигналов' : 'Город научной популярности';
  $('city-weak-link').href = `#/city/${bundle.directionId}/weak`;
  $('city-popular-link').href = `#/city/${bundle.directionId}/popular`;
  $('city-weak-link').classList.toggle('active', weak);
  $('city-popular-link').classList.toggle('active', !weak);
  $('live-city-caption').textContent = weak
    ? 'Выше здание — сильнее ранняя динамика. Перемотайте время, чтобы увидеть зарождение сигналов.'
    : 'Выше здание — больше объём публикаций на фиксированной шкале направления. Запустите таймлайн 2020–2026.';
  updateLiveMetaLine(bundle);
  $('live-city-empty').textContent = bundle.emptyReason || '';
  $('live-city-empty').hidden = !bundle.emptyReason;
}

async function mountBundle(bundle, sequence, opts = {}) {
  baseCityBundle = bundle;
  const bounds = extractTimelineBounds(bundle);
  currentBundle = bounds.hasHistory ? projectBundleAtYear(bundle, bounds.maxYear) : bundle;

  techList.setBundle(currentBundle);
  $('btn-toggle-list').textContent = `Список (${currentBundle.technologies.length})`;
  $('tech-list-heading').textContent = `Технологии города (${currentBundle.technologies.length})`;
  sceneContainer.setAttribute('aria-label', `Трёхмерная сцена: ${currentBundle.cityName}`);
  renderDistrictBar($('district-bar'), currentBundle.districts, (id) => sceneHandle?.focusDistrict(id));
  $('district-bar').hidden = currentBundle.districts.length === 0;

  $('demo-controls').hidden = !currentBundle.isSynthetic;
  $('live-city-info').hidden = currentBundle.isSynthetic || Boolean(currentBundle.isCustomCity);

  if (currentBundle.isCustomCity) {
    $('data-pill').textContent = `МОЙ ГОРОД · ${currentBundle.technologies.length} технологий`;
    $('data-pill').classList.add('real-data');
    $('data-pill').title = 'Ваш персональный город из выбранных технологий OpenAlex';
    if (!opts.keepCustomPanelOpen) {
      customCityPanel.open(customStore.load());
    } else {
      customCityPanel.sync(customStore.load());
    }
  } else {
    customCityPanel.close();
    $('data-pill').textContent = currentBundle.isSynthetic
      ? 'ДЕМО · синтетические данные'
      : 'OPENALEX · 2020–2026';
    $('data-pill').classList.toggle('real-data', !currentBundle.isSynthetic);
    $('data-pill').title = currentBundle.isSynthetic
      ? 'Изолированный демонстрационный набор'
      : 'Научные темы и годовая статистика OpenAlex (локальный срез)';
  }

  $('live-legend').hidden = currentBundle.isSynthetic;
  $('demo-legend').hidden = !currentBundle.isSynthetic;

  timelinePlayer.mount(baseCityBundle);
  updateTimelineSummary(currentBundle);
  floatingPins.updateBundle(currentBundle);
  leaderboard.update(currentBundle);
  if (bounds.hasHistory) {
    updateTelemetryTimeline(bounds.maxYear, timelinePlayer.getState().speed);
  } else {
    updateTelemetryTimeline(NaN, 1);
  }

  if (!currentBundle.isSynthetic && !currentBundle.isCustomCity) {
    liveInfo(currentBundle);
  }

  try {
    const { mountCityScene } = await import('./scene/cityScene.js');
    if (sequence !== routeSequence) return;
    sceneHandle = mountCityScene(currentBundle, sceneContainer, {
      initialReducedMotion: reducedMotion,
      onHover(id, x, y) {
        const tech = currentBundle.technologies.find((t) => t.id === id);
        hoverTooltip.hidden = !tech;
        if (!tech) return;
        const yearPart = currentBundle.timeline ? ` · ${formatTimelineDate(currentBundle.timeline.year)}` : '';
        const scoreText =
          tech.metrics.popularity === null
            ? 'нет данных'
            : `${Math.round(tech.metrics.popularity * 100)} / 100`;
        hoverTooltip.textContent = `${tech.name} · ${scoreText}${yearPart}`;
        hoverTooltip.style.left = `${Math.max(8, Math.min(innerWidth - 290, x + 14))}px`;
        hoverTooltip.style.top = `${Math.min(innerHeight - 48, y + 14)}px`;
      },
      onSelect: (id) => selectTechnology(id),
      onRender() {
        if (sceneHandle) {
          floatingPins.syncPositions((ids) => sceneHandle.projectBuildingAnchors(ids));
        }
      },
    });
    sceneHandle.setNightMode(isNight);
    floatingPins.syncPositions((ids) => sceneHandle.projectBuildingAnchors(ids));
    $('webgl-fallback').hidden = true;
    updateTelemetryRail();
  } catch (error) {
    if (sequence !== routeSequence) return;
    console.warn('3D unavailable', error);
    $('webgl-fallback').hidden = false;
    toggleList(true);
  }
  if (sequence !== routeSequence) return;
  $('city-loading').hidden = true;
  const selected = new URLSearchParams(location.hash.split('?')[1] || '').get('tech');
  if (selected) {
    selectTechnology(selected, true);
    toggleList(true);
  }
}

async function handleRoute() {
  const sequence = ++routeSequence;
  routeAbort?.abort();
  routeAbort = new AbortController();
  disposeScene();

  const hash = location.hash || '#/';
  const isDemo = hash.startsWith('#/demo');
  const isCustom = hash.startsWith('#/my-city');
  const match = hash.match(/^#\/city\/([a-z-]+)\/(weak|popular)(?:\?|$)/);
  const isCity = isDemo || isCustom || Boolean(match);

  document.body.dataset.view = isCity ? 'city' : 'atlas';
  document.body.dataset.cityMode = isDemo ? 'demo' : isCustom ? 'custom' : match?.[2] || '';
  document.body.dataset.night = String(isCity && isNight);
  setHudHidden(false);

  catalogView.hidden = isCity;
  demoView.hidden = !isCity;
  $('scene-toolbar').hidden = !isCity;
  $('city-loading').hidden = true;
  $('live-city-info').hidden = true;
  $('observation-status').hidden = true;
  $('demo-controls').hidden = true;
  $('btn-nav-catalog').classList.toggle('is-current', !isCity);
  $('btn-nav-custom').classList.toggle('is-current', isCustom);
  $('btn-nav-demo').classList.toggle('is-current', isDemo);
  $('btn-camera-mode').dataset.mode = 'overview';
  $('btn-camera-mode').textContent = 'Камера: Обзор';

  updateCustomCityBadge();

  if (!isCity) {
    $('data-pill').textContent = '20 НАПРАВЛЕНИЙ · 40 ГОРОДОВ';
    $('data-pill').classList.remove('real-data');
    updateTelemetryRail();
    await refreshCatalog(routeAbort.signal);
    return;
  }

  if (isDemo) {
    await mountBundle(createDemoAiCityBundle(), sequence);
    return;
  }

  if (isCustom) {
    toggleList(false);
    // Подгружаем манифест если ещё не загружен, чтобы /api/search знал актуальный releaseId
    if (!manifest) {
      try {
        manifest = await api('/api/catalog', routeAbort.signal);
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }
    if (sequence !== routeSequence) return;
    const raw = buildCustomCityRaw(customStore.load());
    await mountBundle(createLiveCityBundle(raw), sequence);
    return;
  }

  $('city-loading').hidden = false;
  $('city-loading').textContent = 'Загружаем локальный снимок города…';
  toggleList(false);

  try {
    const suffix = manifest?.releaseId ? `?release_id=${encodeURIComponent(manifest.releaseId)}` : '';
    const raw = await api(`/api/cities/${match[1]}/${match[2]}${suffix}`, routeAbort.signal);
    if (sequence !== routeSequence) return;
    cityJsonCache.set(`${match[1]}:${match[2]}`, raw);
    await mountBundle(createLiveCityBundle(raw), sequence);
  } catch (error) {
    if (error.name === 'AbortError') return;
    $('city-loading').textContent = error.message;
    $('webgl-fallback').hidden = true;
  }
}

function setHudHidden(hidden) {
  hudHidden = Boolean(hidden) && document.body.dataset.view === 'city';
  document.body.dataset.hudHidden = String(hudHidden);
  $('btn-restore-hud').hidden = !hudHidden;
  $('btn-toggle-hud')?.setAttribute('aria-pressed', String(hudHidden));
}

$('btn-overview').onclick = () => sceneHandle?.resetOverview();
$('btn-explore-directions').onclick = (event) => {
  event.preventDefault();
  $('catalog-heading').scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
};
$('btn-toggle-info').onclick = () => {
  const collapsed = $('live-city-info').classList.toggle('collapsed');
  $('btn-toggle-info').textContent = collapsed ? '+' : '−';
  $('btn-toggle-info').setAttribute('aria-expanded', String(!collapsed));
  $('btn-toggle-info').setAttribute(
    'aria-label',
    collapsed ? 'Развернуть сведения о городе' : 'Свернуть сведения о городе',
  );
};
$('btn-camera-mode').onclick = () => {
  const btn = $('btn-camera-mode');
  const mode = sceneHandle?.setCameraMode(btn.dataset.mode === 'freeFly' ? 'overview' : 'freeFly');
  btn.dataset.mode = mode || 'overview';
  btn.textContent = mode === 'freeFly' ? 'Камера: Полёт (WASD)' : 'Камера: Обзор';
};
$('btn-night').onclick = () => {
  isNight = !isNight;
  $('btn-night').textContent = isNight ? 'День' : 'Ночь';
  $('btn-night').setAttribute('aria-pressed', String(isNight));
  document.body.dataset.night = String(document.body.dataset.view === 'city' && isNight);
  sceneHandle?.setNightMode(isNight);
};
$('btn-toggle-pins').onclick = () => {
  const next = floatingPins.setEnabled(!floatingPins.isEnabled());
  $('btn-toggle-pins').setAttribute('aria-pressed', String(next));
  if (next && sceneHandle) {
    floatingPins.syncPositions((ids) => sceneHandle.projectBuildingAnchors(ids));
  }
};
$('btn-toggle-leaders').onclick = () => {
  const next = leaderboard.setVisible(!leaderboard.isVisible(), (currentBundle?.technologies?.length || 0) > 0);
  $('btn-toggle-leaders').setAttribute('aria-pressed', String(next));
  if (next) leaderboard.update(currentBundle);
};
$('btn-collapse-toolbar').onclick = () => {
  const collapsed = $('scene-toolbar').classList.toggle('collapsed');
  $('btn-collapse-toolbar').textContent = collapsed ? '+' : '−';
  $('btn-collapse-toolbar').setAttribute('aria-expanded', String(!collapsed));
};
$('btn-toggle-hud').onclick = () => setHudHidden(!hudHidden);
$('btn-restore-hud').onclick = () => setHudHidden(false);
$('btn-reduced-motion').onclick = () => {
  reducedMotion = !reducedMotion;
  $('btn-reduced-motion').setAttribute('aria-pressed', String(reducedMotion));
  sceneHandle?.setReducedMotion(reducedMotion);
};
$('btn-reduced-motion').setAttribute('aria-pressed', String(reducedMotion));
$('btn-toggle-list').onclick = () => toggleList();
$('btn-close-list').onclick = () => toggleList(false);
$('btn-toggle-legend').onclick = () => toggleLegend();
$('btn-close-legend').onclick = () => toggleLegend(false);

addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
  if (e.key === 'Escape') {
    if (hudHidden) setHudHidden(false);
    techCard.closeTechnologyCard();
    toggleLegend(false);
  }
  if (['h', 'H', 'р', 'Р'].includes(e.key) && document.body.dataset.view === 'city') {
    setHudHidden(!hudHidden);
  }
  if (['r', 'R', 'к', 'К'].includes(e.key)) sceneHandle?.resetOverview();
});

addEventListener(
  'scroll',
  () => {
    if (document.body.dataset.view !== 'city') updateTelemetryRail();
  },
  { passive: true },
);

let searchTimer;
$('global-search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchAbort?.abort();
  const q = $('global-search').value.trim();
  const target = $('global-search-results');
  target.replaceChildren();
  if (!q) return;
  searchTimer = setTimeout(async () => {
    searchAbort = new AbortController();
    target.textContent = 'Ищем в локальном индексе…';
    try {
      const data = await api(
        `/api/search?q=${encodeURIComponent(q)}${manifest?.releaseId ? '&release_id=' + encodeURIComponent(manifest.releaseId) : ''}`,
        searchAbort.signal,
      );
      target.replaceChildren();
      if (!data.results.length) {
        target.textContent = 'Не найдено. Попробуйте другое название технологии.';
        return;
      }
      for (const row of data.results) {
        const a = document.createElement('a');
        a.className = 'global-result';
        a.href = `#/city/${row.directionId}/${row.mode}?tech=${encodeURIComponent(row.id)}`;
        const name = document.createElement('strong');
        name.textContent = row.name;
        const meta = document.createElement('span');
        meta.textContent = `${CITY_CATALOG.find((d) => d.id === row.directionId)?.name} · ${row.mode === 'weak' ? 'Слабый сигнал' : 'Научная популярность'} · ${Math.round(row.score)} / 100`;
        a.append(name, meta);
        target.append(a);
      }
    } catch (error) {
      if (error.name !== 'AbortError') target.textContent = 'Поиск пока недоступен.';
    }
  }, 300);
});

setInterval(() => {
  if (sceneHandle && currentBundle.isSynthetic) {
    demoControls.updateStats(sceneHandle.getMetricsSnapshot());
  }
  if (sceneHandle && !currentBundle.isSynthetic && !currentBundle.isCustomCity) {
    const stats = sceneHandle.getMetricsSnapshot();
    $('live-city-population').textContent =
      `На улицах: ${stats.pedestriansCount} пешеходов · ${stats.carsCount} автомобилей`;
  }
  if (sceneHandle && document.body.dataset.view === 'city') {
    updateTelemetryRail();
  }
}, 400);

addEventListener('hashchange', () => handleRoute().catch(console.error));
handleRoute().catch(console.error);
