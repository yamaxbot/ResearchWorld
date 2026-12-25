import { selectGrowthPins } from '../domain/timeline.js';

/**
 * Плавающие 2D-пины Felt поверх 3D-сцены над крышами топ-5 растущих или лидирующих башен.
 * Переиспользует DOM-элементы по `techId` и позиционируется через `translate3d` на 60 FPS.
 *
 * @param {HTMLElement} layerEl
 * @param {{ onSelect?: (techId: string) => void }} [callbacks]
 */
export function createFloatingPinsController(layerEl, callbacks = {}) {
  let enabled = true;
  let selectedId = null;
  let currentPins = [];
  const nodeById = new Map();

  function shortTitle(name) {
    if (!name) return '';
    return name.length > 26 ? `${name.slice(0, 25).trim()}…` : name;
  }

  function formatBadge(pin) {
    if (pin.growthPct >= 15) return `+${pin.growthPct}%`;
    if (pin.growthPct <= -15) return `${pin.growthPct}%`;
    return `${pin.score}`;
  }

  function rebuildDom() {
    const activeIds = new Set(currentPins.map((p) => p.id));

    for (const [id, el] of nodeById.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        nodeById.delete(id);
      }
    }

    for (const pin of currentPins) {
      let el = nodeById.get(pin.id);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = 'felt-pin';
        el.dataset.techId = pin.id;

        const dot = document.createElement('span');
        dot.className = 'felt-pin-dot';

        const label = document.createElement('span');
        label.className = 'felt-pin-label';

        const metric = document.createElement('span');
        metric.className = 'felt-pin-metric';

        el.append(dot, label, metric);
        el.addEventListener('click', () => callbacks.onSelect?.(pin.id));
        layerEl.appendChild(el);
        nodeById.set(pin.id, el);
      }

      el.classList.toggle('selected', pin.id === selectedId);
      el.classList.toggle('growth', pin.dynamics === 'growth');
      el.classList.toggle('decline', pin.dynamics === 'decline');
      el.title = `${pin.name} (${formatBadge(pin)})`;

      const label = el.querySelector('.felt-pin-label');
      const metric = el.querySelector('.felt-pin-metric');
      if (label) label.textContent = shortTitle(pin.name);
      if (metric) metric.textContent = formatBadge(pin);
    }
  }

  return {
    setEnabled(nextEnabled) {
      enabled = Boolean(nextEnabled);
      layerEl.hidden = !enabled;
      return enabled;
    },
    isEnabled() {
      return enabled;
    },
    setSelected(techId) {
      selectedId = techId || null;
      for (const [id, el] of nodeById.entries()) {
        el.classList.toggle('selected', id === selectedId);
      }
    },
    updateBundle(bundle, limit = 5) {
      currentPins = selectGrowthPins(bundle, limit);
      rebuildDom();
    },
    /**
     * Обновляет экранные координаты пинов на каждом кадре 3D-рендера.
     *
     * @param {(techIds: string[]) => Map<string, { x: number, y: number, visible: boolean }>} projectFn
     */
    syncPositions(projectFn) {
      if (!enabled || !projectFn || currentPins.length === 0) return;
      const anchors = projectFn(currentPins.map((p) => p.id));
      for (const pin of currentPins) {
        const el = nodeById.get(pin.id);
        const pos = anchors.get(pin.id);
        if (!el) continue;
        if (!pos || !pos.visible) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    },
    clear() {
      currentPins = [];
      for (const el of nodeById.values()) el.remove();
      nodeById.clear();
    },
  };
}
