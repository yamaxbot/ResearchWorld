import { CITY_CATALOG } from './data/catalog.js';
import { createDemoAiCityBundle, applyDemoPresetToBundle } from './data/demoAiCity.js';
import { createLiveCityBundle } from './data/liveCity.js';
import { renderCatalogView, renderDistrictBar } from './ui/shell.js';
import { createDemoControls } from './ui/demoControls.js';
import { createTechCardController } from './ui/techCard.js';
import { createTechListController } from './ui/techList.js';

const $ = (id) => document.getElementById(id);
const baseBundle = createDemoAiCityBundle();
let currentBundle = baseBundle,
  sceneHandle = null,
  selectedTechId = null,
  routeSequence = 0;
let isNight = false,
  reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let routeAbort = null,
  manifest = null,
  searchAbort = null;
const catalogView = $('catalog-view'),
  demoView = $('demo-view'),
  sceneContainer = $('scene-container');
const techListPanel = $('tech-list-panel'),
  legendPanel = $('legend-panel'),
  hoverTooltip = $('hover-tooltip');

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
    demoControls.setSelectedTechnology(null);
  },
  onFocus: (id) => sceneHandle?.focusBuilding(id),
  onSelectRelated: (id) => selectTechnology(id, true),
});
const demoControls = createDemoControls($('demo-controls'), {
  onPresetChange(preset, scope) {
    currentBundle = applyDemoPresetToBundle(baseBundle, preset, scope, currentBundle);
    refreshDemo();
  },
  onReset() {
    currentBundle = createDemoAiCityBundle();
    refreshDemo();
    sceneHandle?.resetOverview();
  },
});
function refreshDemo() {
  sceneHandle?.applyWorldRelease(currentBundle);
  techList.setBundle(currentBundle);
  if (selectedTechId) selectTechnology(selectedTechId);
}
function selectTechnology(id, focus = false) {
  const tech = currentBundle.technologies.find((t) => t.id === id);
  if (!tech) return;
  selectedTechId = id;
  sceneHandle?.setSelectedTechnology(id);
  techList.setSelected(id);
  demoControls.setSelectedTechnology(tech);
  techCard.openTechnologyCard(id, currentBundle, sceneHandle?.getMetricsSnapshot());
  if (focus) sceneHandle?.focusBuilding(id);
}
function toggleList(force) {
  const open = typeof force === 'boolean' ? force : techListPanel.hidden;
  techListPanel.hidden = !open;
  $('btn-toggle-list').setAttribute('aria-expanded', String(open));
}
function toggleLegend(force) {
  const open = typeof force === 'boolean' ? force : legendPanel.hidden;
  legendPanel.hidden = !open;
  $('btn-toggle-legend').setAttribute('aria-expanded', String(open));
}
function disposeScene() {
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
    ? `Обновлено ${new Date(manifest.generatedAt).toLocaleString('ru-RU')} · 40 городов`
    : 'Первый набор данных ещё готовится. Демонстрация доступна отдельно.';
}
function liveInfo(bundle) {
  $('observation-status').hidden = false;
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
  const n = bundle.referenceYear;
  $('live-city-caption').textContent = weak
    ? 'Выше здание — сильнее ранняя динамика. Индекс потенциала, не вероятность прогноза.'
    : 'Выше здание — больше научная популярность относительно тем этого направления.';
  const corpus = Object.values(bundle.coverage || {}).reduce((s, v) => s + v.actual, 0);
  const period = bundle.technologies[0]?.analytics.windowLabel || `${n - 2}–${n - 1}`;
  $('live-city-meta').textContent =
    `${bundle.technologies.length} технологий · ${corpus.toLocaleString('ru-RU')} работ в корпусе · окно ${period}`;
  $('live-city-empty').textContent = bundle.emptyReason || '';
  $('live-city-empty').hidden = !bundle.emptyReason;
}
async function mountBundle(bundle, sequence) {
  currentBundle = bundle;
  techList.setBundle(bundle);
  $('btn-toggle-list').textContent = `Список (${bundle.technologies.length})`;
  $('tech-list-heading').textContent = `Технологии города (${bundle.technologies.length})`;
  sceneContainer.setAttribute('aria-label', `Трёхмерная сцена: ${bundle.cityName}`);
  renderDistrictBar($('district-bar'), bundle.districts, (id) => sceneHandle?.focusDistrict(id));
  $('demo-controls').hidden = !bundle.isSynthetic;
  $('live-city-info').hidden = bundle.isSynthetic;
  $('data-pill').textContent = bundle.isSynthetic
    ? 'ДЕМО · синтетические данные'
    : 'OPENALEX · реальные публикации';
  $('data-pill').classList.toggle('real-data', !bundle.isSynthetic);
  $('data-pill').title = bundle.isSynthetic
    ? 'Изолированный демонстрационный набор'
    : 'Научные темы и статистика OpenAlex; тексты локального Qwen';
  $('live-legend').hidden = bundle.isSynthetic;
  $('demo-legend').hidden = !bundle.isSynthetic;
  if (!bundle.isSynthetic) liveInfo(bundle);
  try {
    const { mountCityScene } = await import('./scene/cityScene.js');
    if (sequence !== routeSequence) return;
    sceneHandle = mountCityScene(bundle, sceneContainer, {
      initialReducedMotion: reducedMotion,
      onHover(id, x, y) {
        const tech = currentBundle.technologies.find((t) => t.id === id);
        hoverTooltip.hidden = !tech;
        if (!tech) return;
        hoverTooltip.textContent = `${tech.name} · ${Math.round(tech.metrics.popularity * 100)} / 100`;
        hoverTooltip.style.left = `${Math.max(8, Math.min(innerWidth - 290, x + 14))}px`;
        hoverTooltip.style.top = `${Math.min(innerHeight - 48, y + 14)}px`;
      },
      onSelect: (id) => selectTechnology(id),
    });
    sceneHandle.setNightMode(isNight);
    $('webgl-fallback').hidden = true;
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
  const match = hash.match(/^#\/city\/([a-z-]+)\/(weak|popular)(?:\?|$)/);
  const isCity = isDemo || Boolean(match);
  document.body.dataset.view = isCity ? 'city' : 'atlas';
  document.body.dataset.cityMode = isDemo ? 'demo' : match?.[2] || '';
  catalogView.hidden = isCity;
  demoView.hidden = !isCity;
  $('scene-toolbar').hidden = !isCity;
  $('city-loading').hidden = true;
  $('live-city-info').hidden = true;
  $('observation-status').hidden = true;
  $('demo-controls').hidden = true;
  $('btn-nav-catalog').classList.toggle('primary', !isCity);
  $('btn-camera-mode').dataset.mode = 'overview';
  $('btn-camera-mode').textContent = 'Камера: Обзор';
  if (!isCity) {
    $('data-pill').textContent = '20 НАПРАВЛЕНИЙ · 40 ГОРОДОВ';
    await refreshCatalog(routeAbort.signal);
    return;
  }
  if (isDemo) {
    await mountBundle(createDemoAiCityBundle(), sequence);
    return;
  }
  $('city-loading').hidden = false;
  $('city-loading').textContent = 'Загружаем готовый город…';
  toggleList(false);
  try {
    const suffix = manifest?.releaseId ? `?release_id=${encodeURIComponent(manifest.releaseId)}` : '';
    const raw = await api(`/api/cities/${match[1]}/${match[2]}${suffix}`, routeAbort.signal);
    if (sequence !== routeSequence) return;
    await mountBundle(createLiveCityBundle(raw), sequence);
  } catch (error) {
    if (error.name === 'AbortError') return;
    $('city-loading').textContent = error.message;
    $('webgl-fallback').hidden = true;
  }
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
  sceneHandle?.setNightMode(isNight);
};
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
    techCard.closeTechnologyCard();
    toggleLegend(false);
  }
  if (['r', 'R', 'к', 'К'].includes(e.key)) sceneHandle?.resetOverview();
});
let searchTimer;
$('global-search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchAbort?.abort();
  const q = $('global-search').value.trim(),
    target = $('global-search-results');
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
  if (sceneHandle && currentBundle.isSynthetic) demoControls.updateStats(sceneHandle.getMetricsSnapshot());
  if (sceneHandle && !currentBundle.isSynthetic) {
    const stats = sceneHandle.getMetricsSnapshot();
    $('live-city-population').textContent =
      `На улицах: ${stats.pedestriansCount} пешеходов · ${stats.carsCount} автомобилей`;
  }
}, 700);
addEventListener('hashchange', () => handleRoute().catch(console.error));
handleRoute().catch(console.error);
