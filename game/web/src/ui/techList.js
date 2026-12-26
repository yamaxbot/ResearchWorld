import { layerLabel } from './layers.js';
/**
 * Доступный список и поиск технологий (работает с клавиатуры и в fallback-режиме без WebGL).
 */
export function createTechListController(elements, callbacks) {
  const { searchInput, districtSelect, listContainer } = elements;
  const signals = document.getElementById('signal-filter');
  signals?.addEventListener('change', render);
  let bundle = null;
  let selectedId = null;

  function populateDistrictOptions(districts) {
    districtSelect.innerHTML = '';
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = `Все районы (${districts.length})`;
    districtSelect.appendChild(allOpt);
    for (const d of districts) {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.name;
      districtSelect.appendChild(opt);
    }
  }

  function render() {
    if (!bundle) return;
    const query = (searchInput.value || '').trim().toLowerCase();
    const districtFilter = districtSelect.value || 'all';
    const districtById = new Map(bundle.districts.map((d) => [d.id, d]));

    listContainer.innerHTML = '';
    const filtered = bundle.technologies.filter((t) => {
      if (signals?.value && !signals.hidden && !t.insights?.signals?.some(s =>
        signals.value === '*' || signals.value === s.title)) return false;
      if (districtFilter !== 'all' && t.districtId !== districtFilter) return false;
      if (!query) return true;
      const dName = (districtById.get(t.districtId)?.name || '').toLowerCase();
      return (
        t.name.toLowerCase().includes(query) ||
        dName.includes(query) ||
        (t.originalName || '').toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'tech-list-sub';
      empty.style.padding = '12px';
      empty.textContent = 'Ничего не найдено по вашему запросу.';
      listContainer.appendChild(empty);
      return;
    }

    for (const tech of filtered) {
      const district = districtById.get(tech.districtId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = tech.id === selectedId ? 'tech-list-btn active' : 'tech-list-btn';
      btn.dataset.technologyId = tech.id;

      const row1 = document.createElement('div');
      row1.className = 'tech-list-row';

      const title = document.createElement('span');
      title.className = 'tech-list-title';
      title.textContent = tech.name;

      const badge = document.createElement('span');
      badge.className = `tag ${tech.metrics.dynamics}`;
      badge.textContent =
        tech.metrics.popularity === null
          ? 'Нет данных'
          : tech.lifecycle === 'construction'
            ? 'Стройка'
            : `${Math.round(tech.metrics.popularity * 100)} / 100`;

      const value = layerLabel(tech, bundle);
      if (value) {
        badge.title = value;
        const metric = tech.insights?.metrics?.[document.documentElement.dataset.rwLayer];
        badge.textContent = metric?.value >= 10000
          ? metric.value.toLocaleString('ru-RU', { notation: 'compact', maximumFractionDigits: 1 }) + ' ' + metric.unit
          : value.slice(value.lastIndexOf(' · ') + 3);
      }
      row1.append(title, badge);

      const sub = document.createElement('div');
      sub.className = 'tech-list-sub';
      sub.textContent = district?.name || tech.districtId;

      if (signals && !signals.hidden && tech.insights?.signals?.length) {
        sub.textContent += ' · ' + tech.insights.signals.map(s => s.title).join(' · ');
      }
      btn.append(row1, sub);
      btn.addEventListener('click', () => callbacks.onSelect?.(tech.id));
      listContainer.appendChild(btn);
    }
  }

  searchInput.addEventListener('input', render);
  districtSelect.addEventListener('change', render);

  return {
    setBundle(nextBundle) {
      bundle = nextBundle;
      searchInput.value = '';
      populateDistrictOptions(bundle.districts);
      render();
    },
    /** Обновляет метрики и динамику в списке при перемотке времени, сохраняя фильтры и прокрутку. */
    updateBundleKeepFilters(nextBundle) {
      bundle = nextBundle;
      const prevScroll = listContainer.scrollTop;
      render();
      listContainer.scrollTop = prevScroll;
    },
    setSelected(techId) {
      selectedId = techId || null;
      render();
    },
  };
}
