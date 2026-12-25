/**
 * Панель демонстрационных переключателей интереса («Низкий», «Базовый», «Высокий», «Сбросить»).
 * Меняет только локальное состояние демо, не публикует WorldRelease.
 */
export function createDemoControls(containerEl, callbacks) {
  let activePreset = 'base';
  let scope = 'city'; // 'city' | 'selected'
  let selectedTech = null;
  let stats = { carsCount: 0, parkedCarsCount: 0, pedestriansCount: 0 };

  function render() {
    containerEl.innerHTML = '';

    const scopeGroup = document.createElement('div');
    scopeGroup.className = 'demo-controls-group';

    const scopeLabel = document.createElement('span');
    scopeLabel.className = 'demo-controls-label';
    scopeLabel.textContent = 'Интерес (демо):';
    scopeGroup.appendChild(scopeLabel);

    const btnCity = document.createElement('button');
    btnCity.type = 'button';
    btnCity.className = scope === 'city' ? 'tool-btn active' : 'tool-btn';
    btnCity.textContent = 'Весь город';
    btnCity.addEventListener('click', () => {
      scope = 'city';
      callbacks.onScopeChange?.(scope);
      render();
    });

    const btnSelected = document.createElement('button');
    btnSelected.type = 'button';
    btnSelected.className = scope === 'selected' ? 'tool-btn active' : 'tool-btn';
    btnSelected.disabled = !selectedTech;
    btnSelected.textContent = selectedTech ? `Здание: ${selectedTech.name.slice(0, 18)}…` : 'Выбранное здание';
    btnSelected.addEventListener('click', () => {
      if (!selectedTech) return;
      scope = 'selected';
      callbacks.onScopeChange?.(scope);
      render();
    });

    scopeGroup.append(btnCity, btnSelected);
    containerEl.appendChild(scopeGroup);

    const isSelectedNoData = scope === 'selected' && selectedTech && selectedTech.metrics.interest === null;

    const presetGroup = document.createElement('div');
    presetGroup.className = 'demo-controls-group';

    const presets = [
      { id: 'low', label: 'Низкий интерес' },
      { id: 'base', label: 'Базовый' },
      { id: 'high', label: 'Высокий интерес' },
    ];

    for (const p of presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = activePreset === p.id ? 'tool-btn active' : 'tool-btn';
      btn.disabled = Boolean(isSelectedNoData);
      btn.dataset.preset = p.id;
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        activePreset = p.id;
        callbacks.onPresetChange?.(p.id, scope === 'selected' ? selectedTech?.id : null);
        render();
      });
      presetGroup.appendChild(btn);
    }

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'tool-btn';
    resetBtn.id = 'btn-demo-reset';
    resetBtn.textContent = 'Сбросить пример';
    resetBtn.addEventListener('click', () => {
      activePreset = 'base';
      scope = 'city';
      callbacks.onReset?.();
      render();
    });
    presetGroup.appendChild(resetBtn);
    containerEl.appendChild(presetGroup);

    if (isSelectedNoData) {
      const note = document.createElement('span');
      note.className = 'demo-note';
      note.textContent = 'Нет данных об интересе — переключение для этого здания отключено';
      containerEl.appendChild(note);
    }

    const statsEl = document.createElement('div');
    statsEl.className = 'demo-stats';
    statsEl.textContent = `Машины: ${stats.carsCount} (на парковке: ${stats.parkedCarsCount}) · Пешеходы: ${stats.pedestriansCount}`;
    containerEl.appendChild(statsEl);

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'icon-btn demo-collapse-btn';
    collapseBtn.setAttribute('aria-expanded', String(!containerEl.classList.contains('collapsed')));
    collapseBtn.title = 'Свернуть / развернуть демо-панель';
    collapseBtn.textContent = containerEl.classList.contains('collapsed') ? '+' : '−';
    collapseBtn.addEventListener('click', () => {
      const collapsed = containerEl.classList.toggle('collapsed');
      collapseBtn.textContent = collapsed ? '+' : '−';
      collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    });
    containerEl.appendChild(collapseBtn);
  }

  render();

  return {
    setSelectedTechnology(tech) {
      selectedTech = tech || null;
      if (!selectedTech && scope === 'selected') scope = 'city';
      render();
    },
    setPreset(preset) {
      activePreset = preset;
      render();
    },
    updateStats(nextStats) {
      stats = nextStats;
      const statsEl = containerEl.querySelector('.demo-stats');
      if (statsEl) {
        statsEl.textContent = `Машины: ${stats.carsCount} (на парковке: ${stats.parkedCarsCount}) · Пешеходы: ${stats.pedestriansCount}`;
      }
    },
  };
}
