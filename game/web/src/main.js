import { CITY_CATALOG } from './data/catalog.js';
import { createDemoAiCityBundle, applyDemoPresetToBundle } from './data/demoAiCity.js';
import { mountCityScene } from './scene/cityScene.js';
import { renderCatalogView, renderDistrictBar } from './ui/shell.js';
import { createDemoControls } from './ui/demoControls.js';
import { createTechCardController } from './ui/techCard.js';
import { createTechListController } from './ui/techList.js';

/**
 * Точка входа ResearchWorld Demo City (#/ — каталог 20 городов, #/demo — 3D-город ИИ).
 */

const baseBundle = createDemoAiCityBundle();
let currentBundle = baseBundle;
let sceneHandle = null;
let statsIntervalId = null;

let isNight = false;
let reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false;
let selectedTechId = null;

// DOM-элементы
const catalogView = document.getElementById('catalog-view');
const demoView = document.getElementById('demo-view');
const sceneToolbar = document.getElementById('scene-toolbar');
const catalogGrid = document.getElementById('catalog-grid');
const sceneContainer = document.getElementById('scene-container');
const webglFallback = document.getElementById('webgl-fallback');
const districtBar = document.getElementById('district-bar');
const techListPanel = document.getElementById('tech-list-panel');
const techCardPanel = document.getElementById('tech-card-panel');
const legendPanel = document.getElementById('legend-panel');
const demoControlsEl = document.getElementById('demo-controls');
const hoverTooltip = document.getElementById('hover-tooltip');

const btnNavCatalog = document.getElementById('btn-nav-catalog');
const btnNavDemo = document.getElementById('btn-nav-demo');
const btnOverview = document.getElementById('btn-overview');
const btnCameraMode = document.getElementById('btn-camera-mode');
const btnNight = document.getElementById('btn-night');
const btnReducedMotion = document.getElementById('btn-reduced-motion');
const btnToggleList = document.getElementById('btn-toggle-list');
const btnToggleLegend = document.getElementById('btn-toggle-legend');
const btnCloseList = document.getElementById('btn-close-list');
const btnCloseLegend = document.getElementById('btn-close-legend');

// Каталог 20 городов
renderCatalogView(catalogGrid, CITY_CATALOG);

// Контроллеры UI
const techList = createTechListController(
  {
    searchInput: document.getElementById('tech-search'),
    districtSelect: document.getElementById('district-filter'),
    listContainer: document.getElementById('tech-list-items'),
  },
  {
    onSelect(techId) {
      selectTechnology(techId, true);
    },
  }
);

const techCard = createTechCardController(techCardPanel, {
  onClose() {
    selectedTechId = null;
    sceneHandle?.setSelectedTechnology(null);
    techList.setSelected(null);
    demoControls.setSelectedTechnology(null);
  },
  onFocus(techId) {
    sceneHandle?.focusBuilding(techId);
  },
  onSelectRelated(techId) {
    selectTechnology(techId, true);
  },
});

const demoControls = createDemoControls(demoControlsEl, {
  onPresetChange(preset, scopeTechId) {
    currentBundle = applyDemoPresetToBundle(baseBundle, preset, scopeTechId, currentBundle);
    sceneHandle?.applyWorldRelease(currentBundle);
    techList.setBundle(currentBundle);
    if (selectedTechId) {
      const selTech = currentBundle.technologies.find((t) => t.id === selectedTechId);
      demoControls.setSelectedTechnology(selTech);
      techCard.openTechnologyCard(selectedTechId, currentBundle, sceneHandle?.getMetricsSnapshot());
    }
  },
  onReset() {
    currentBundle = createDemoAiCityBundle();
    sceneHandle?.applyWorldRelease(currentBundle);
    sceneHandle?.resetOverview();
    techList.setBundle(currentBundle);
    if (selectedTechId) {
      const selTech = currentBundle.technologies.find((t) => t.id === selectedTechId);
      demoControls.setSelectedTechnology(selTech);
      techCard.openTechnologyCard(selectedTechId, currentBundle, sceneHandle?.getMetricsSnapshot());
    }
  },
});

function selectTechnology(techId, shouldFocus = false) {
  selectedTechId = techId;
  const tech = currentBundle.technologies.find((t) => t.id === techId);
  if (!tech) return;
  sceneHandle?.setSelectedTechnology(techId);
  techList.setSelected(techId);
  demoControls.setSelectedTechnology(tech);
  techCard.openTechnologyCard(techId, currentBundle, sceneHandle?.getMetricsSnapshot());
  if (shouldFocus) {
    sceneHandle?.focusBuilding(techId);
  }
}

function updateReducedMotionButton() {
  btnReducedMotion.classList.toggle('active', reducedMotion);
  btnReducedMotion.setAttribute('aria-pressed', String(reducedMotion));
}
updateReducedMotionButton();

// Обработчики верхней панели сцены
btnOverview.addEventListener('click', () => sceneHandle?.resetOverview());

btnCameraMode.addEventListener('click', () => {
  if (!sceneHandle) return;
  const next = sceneHandle.setCameraMode(btnCameraMode.dataset.mode === 'freeFly' ? 'overview' : 'freeFly');
  btnCameraMode.dataset.mode = next;
  btnCameraMode.textContent = next === 'freeFly' ? 'Камера: Полёт (WASD)' : 'Камера: Обзор';
  btnCameraMode.classList.toggle('active', next === 'freeFly');
});

btnNight.addEventListener('click', () => {
  isNight = !isNight;
  btnNight.classList.toggle('active', isNight);
  btnNight.setAttribute('aria-pressed', String(isNight));
  btnNight.textContent = isNight ? 'День' : 'Ночь';
  sceneHandle?.setNightMode(isNight);
});

btnReducedMotion.addEventListener('click', () => {
  reducedMotion = !reducedMotion;
  updateReducedMotionButton();
  sceneHandle?.setReducedMotion(reducedMotion);
});

const toggleList = (force) => {
  const nextOpen = typeof force === 'boolean' ? force : techListPanel.hidden;
  techListPanel.hidden = !nextOpen;
  btnToggleList.classList.toggle('active', nextOpen);
  btnToggleList.setAttribute('aria-expanded', String(nextOpen));
};
btnToggleList.addEventListener('click', () => toggleList());
btnCloseList.addEventListener('click', () => toggleList(false));

const toggleLegend = (force) => {
  const nextOpen = typeof force === 'boolean' ? force : legendPanel.hidden;
  legendPanel.hidden = !nextOpen;
  btnToggleLegend.classList.toggle('active', nextOpen);
  btnToggleLegend.setAttribute('aria-expanded', String(nextOpen));
};
btnToggleLegend.addEventListener('click', () => toggleLegend());
btnCloseLegend.addEventListener('click', () => toggleLegend(false));

// Горячие клавиши (Esc — закрыть карточку/легенду, R — общий вид)
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (e.key === 'Escape') {
    if (!legendPanel.hidden) toggleLegend(false);
    else if (!techCardPanel.hidden) techCard.closeTechnologyCard();
  } else if ((e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') && sceneHandle) {
    sceneHandle.resetOverview();
  }
});

// Проверка поддержки WebGL2/WebGL
function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

function enterDemoRoute() {
  catalogView.hidden = true;
  demoView.hidden = false;
  sceneToolbar.hidden = false;
  btnNavCatalog.classList.remove('primary');
  btnNavDemo.classList.add('primary');

  techList.setBundle(currentBundle);
  renderDistrictBar(districtBar, currentBundle.districts, (districtId) => {
    sceneHandle?.focusDistrict(districtId);
  });

  if (!sceneHandle) {
    if (hasWebGL()) {
      webglFallback.hidden = true;
      sceneHandle = mountCityScene(currentBundle, sceneContainer, {
        initialReducedMotion: reducedMotion,
        onHover(techId, clientX, clientY) {
          if (!techId) {
            hoverTooltip.hidden = true;
            return;
          }
          const tech = currentBundle.technologies.find((t) => t.id === techId);
          const dist = tech && currentBundle.districts.find((d) => d.id === tech.districtId);
          if (!tech) return;
          hoverTooltip.textContent = `${tech.name} · ${dist?.shortName || ''}`;
          hoverTooltip.style.left = `${Math.min(window.innerWidth - 270, clientX + 14)}px`;
          hoverTooltip.style.top = `${Math.min(window.innerHeight - 48, clientY + 14)}px`;
          hoverTooltip.hidden = false;
        },
        onSelect(techId) {
          hoverTooltip.hidden = true;
          selectTechnology(techId, false);
        },
      });
      if (isNight) sceneHandle.setNightMode(true);
    } else {
      webglFallback.hidden = false;
      toggleList(true);
    }
  }

  if (!statsIntervalId) {
    statsIntervalId = window.setInterval(() => {
      if (sceneHandle) {
        demoControls.updateStats(sceneHandle.getMetricsSnapshot());
      }
    }, 600);
  }
}

function enterCatalogRoute() {
  demoView.hidden = true;
  sceneToolbar.hidden = true;
  catalogView.hidden = false;
  btnNavCatalog.classList.add('primary');
  btnNavDemo.classList.remove('primary');
  hoverTooltip.hidden = true;
  techCard.closeTechnologyCard();
  toggleLegend(false);

  if (statsIntervalId) {
    clearInterval(statsIntervalId);
    statsIntervalId = null;
  }
  if (sceneHandle) {
    sceneHandle.dispose();
    sceneHandle = null;
  }
  btnCameraMode.dataset.mode = 'overview';
  btnCameraMode.textContent = 'Камера: Обзор';
  btnCameraMode.classList.remove('active');
}

function handleRoute() {
  const hash = window.location.hash || '#/';
  if (hash.startsWith('#/demo')) {
    enterDemoRoute();
  } else {
    enterCatalogRoute();
  }
}

window.addEventListener('hashchange', handleRoute);
handleRoute();
