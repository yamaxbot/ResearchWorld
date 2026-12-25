import { CITY_CATALOG } from '../data/catalog.js';

const DIRECTION_BY_ID = new Map(CITY_CATALOG.map((d) => [d.id, d.name]));

const QUICK_TOPICS = ['ИИ', 'роботы', 'квантовые', 'аккумуляторы', 'биотехнологии', 'нейроинтерфейсы'];

/**
 * Панель конструктора «Мой город» в стиле Felt:
 * - редактируемое название города (сохраняется в localStorage),
 * - постоянный поиск технологий по всем 20 направлениям с быстрыми подсказками,
 * - добавление/удаление зданий в один клик и список собранных технологий.
 *
 * Все пользовательские и внешние строки выводятся строго через `textContent`.
 *
 * @param {HTMLElement} panelEl
 * @param {{
 *   onSearch: (query: string, signal: AbortSignal) => Promise<Array<object>>,
 *   onAdd: (searchRow: object) => Promise<void>,
 *   onRemove: (techId: string) => void,
 *   onClear: () => void,
 *   onRename: (name: string) => void,
 *   onSelect: (techId: string) => void,
 *   hasTechnology: (techId: string) => boolean,
 * }} callbacks
 */
export function createCustomCityPanel(panelEl, callbacks) {
  let cityName = 'Мой город технологий';
  let savedItems = [];
  let searchResults = [];
  let selectedId = null;
  let searchStatus = '';
  let collapsed = false;
  let searchTimer = 0;
  let searchAbort = null;
  const pendingIds = new Set();

  // Живые DOM-ссылки, чтобы ввод в поле поиска не терял фокус при перерисовке результатов
  let nameInput = null;
  let searchInput = null;
  let resultsBox = null;
  let savedHeading = null;
  let savedBox = null;
  let clearBtn = null;
  let exportBtn = null;
  let importInput = null;
  let ioStatusEl = null;
  let collapseBtn = null;
  let bodyWrap = null;

  function buildShell() {
    panelEl.replaceChildren();

    const head = document.createElement('div');
    head.className = 'panel-head custom-panel-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'custom-title-wrap';

    const kicker = document.createElement('span');
    kicker.className = 'custom-kicker';
    kicker.textContent = '✦ КОНСТРУКТОР ГОРОДА';

    nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.id = 'custom-city-name-input';
    nameInput.className = 'custom-name-input';
    nameInput.maxLength = 80;
    nameInput.setAttribute('aria-label', 'Название вашего города');
    nameInput.value = cityName;
    nameInput.addEventListener('change', () => {
      cityName = nameInput.value.trim() || 'Мой город технологий';
      nameInput.value = cityName;
      callbacks.onRename?.(cityName);
    });

    titleWrap.append(kicker, nameInput);

    collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'icon-btn';
    collapseBtn.id = 'btn-collapse-custom';
    collapseBtn.setAttribute('aria-expanded', 'true');
    collapseBtn.setAttribute('aria-label', 'Свернуть панель конструктора');
    collapseBtn.textContent = '−';
    collapseBtn.addEventListener('click', () => {
      collapsed = !collapsed;
      panelEl.classList.toggle('collapsed', collapsed);
      collapseBtn.textContent = collapsed ? '+' : '−';
      collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    });

    head.append(titleWrap, collapseBtn);
    panelEl.appendChild(head);

    bodyWrap = document.createElement('div');
    bodyWrap.className = 'custom-panel-body';

    // Блок постоянного поиска технологий
    const searchSection = document.createElement('section');
    searchSection.className = 'custom-search-section';

    const searchLabel = document.createElement('label');
    searchLabel.htmlFor = 'custom-tech-search';
    searchLabel.className = 'custom-section-label';
    searchLabel.textContent = 'ПОСТОЯННЫЙ ПОИСК ТЕХНОЛОГИЙ';

    searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.id = 'custom-tech-search';
    searchInput.className = 'custom-search-input';
    searchInput.placeholder = 'Найти технологию (ИИ, роботы, батареи…)';
    searchInput.maxLength = 200;
    searchInput.autocomplete = 'off';
    searchInput.addEventListener('input', () => scheduleSearch(searchInput.value));

    const chips = document.createElement('div');
    chips.className = 'custom-quick-chips';
    for (const topic of QUICK_TOPICS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'custom-chip';
      chip.textContent = topic;
      chip.addEventListener('click', () => {
        searchInput.value = topic;
        runSearch(topic);
      });
      chips.appendChild(chip);
    }

    resultsBox = document.createElement('div');
    resultsBox.id = 'custom-search-results';
    resultsBox.className = 'custom-search-results';
    resultsBox.setAttribute('aria-live', 'polite');

    searchSection.append(searchLabel, searchInput, chips, resultsBox);

    // Блок собранных зданий
    const savedSection = document.createElement('section');
    savedSection.className = 'custom-saved-section';

    const savedHeadRow = document.createElement('div');
    savedHeadRow.className = 'custom-saved-head';

    savedHeading = document.createElement('span');
    savedHeading.className = 'custom-section-label';

    clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.id = 'btn-clear-custom-city';
    clearBtn.className = 'custom-clear-btn';
    clearBtn.textContent = 'Очистить';
    clearBtn.addEventListener('click', () => callbacks.onClear?.());

    savedHeadRow.append(savedHeading, clearBtn);

    // Панель экспорта и импорта JSON «Моего города»
    const ioBar = document.createElement('div');
    ioBar.className = 'custom-io-bar';

    exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.id = 'btn-export-custom-json';
    exportBtn.className = 'custom-io-btn';
    exportBtn.textContent = '↓ Экспорт JSON';
    exportBtn.addEventListener('click', () => {
      const msg = callbacks.onExport?.();
      showIoStatus(msg || 'Файл JSON сохранён.', false);
    });

    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.id = 'btn-import-custom-json';
    importBtn.className = 'custom-io-btn';
    importBtn.textContent = '↑ Импорт JSON';

    importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.id = 'input-import-custom-json';
    importInput.accept = '.json,application/json';
    importInput.hidden = true;
    importInput.addEventListener('change', async () => {
      const file = importInput.files?.[0];
      importInput.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const res = await callbacks.onImport?.(text);
        if (res?.ok) {
          showIoStatus(`Импортировано технологий: ${res.count}`, false);
        } else {
          showIoStatus(res?.error || 'Не удалось импортировать файл.', true);
        }
      } catch {
        showIoStatus('Ошибка чтения файла.', true);
      }
    });

    importBtn.addEventListener('click', () => importInput.click());

    ioBar.append(exportBtn, importBtn, importInput);

    ioStatusEl = document.createElement('p');
    ioStatusEl.id = 'custom-io-status';
    ioStatusEl.className = 'custom-io-status';
    ioStatusEl.hidden = true;

    savedBox = document.createElement('div');
    savedBox.id = 'custom-saved-list';
    savedBox.className = 'custom-saved-list';

    savedSection.append(savedHeadRow, ioBar, ioStatusEl, savedBox);

    bodyWrap.append(searchSection, savedSection);
    panelEl.appendChild(bodyWrap);
  }

  function scheduleSearch(rawQuery) {
    clearTimeout(searchTimer);
    const q = (rawQuery || '').trim();
    if (!q) {
      searchAbort?.abort();
      searchResults = [];
      searchStatus = '';
      renderResults();
      return;
    }
    searchTimer = setTimeout(() => runSearch(q), 220);
  }

  async function runSearch(query) {
    const q = (query || '').trim();
    if (!q) return;
    searchAbort?.abort();
    searchAbort = new AbortController();
    searchStatus = 'Ищем в локальном атласе…';
    renderResults();
    try {
      const rows = await callbacks.onSearch(q, searchAbort.signal);
      // Убираем дубликаты по id (если тема встречается в нескольких направлениях)
      const seen = new Set();
      searchResults = [];
      for (const row of rows || []) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        searchResults.push(row);
        if (searchResults.length >= 12) break;
      }
      searchStatus = searchResults.length ? '' : 'Ничего не найдено. Попробуйте другой запрос.';
      renderResults();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      searchResults = [];
      searchStatus = 'Поиск временно недоступен.';
      renderResults();
    }
  }

  function renderResults() {
    if (!resultsBox) return;
    resultsBox.replaceChildren();

    if (searchStatus) {
      const msg = document.createElement('p');
      msg.className = 'custom-status-note';
      msg.textContent = searchStatus;
      resultsBox.appendChild(msg);
      return;
    }

    for (const row of searchResults) {
      const item = document.createElement('div');
      item.className = 'custom-result-row';

      const info = document.createElement('div');
      info.className = 'custom-row-info';

      const title = document.createElement('strong');
      title.className = 'custom-row-title';
      title.textContent = row.name;

      const meta = document.createElement('span');
      meta.className = 'custom-row-meta';
      const dirName = DIRECTION_BY_ID.get(row.directionId) || row.directionId;
      const modeLabel = row.mode === 'weak' ? 'Слабый сигнал' : 'Популярность';
      meta.textContent = `${dirName} · ${modeLabel}`;

      info.append(title, meta);

      const inCity = callbacks.hasTechnology(row.id);
      const isBusy = pendingIds.has(row.id);
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = inCity ? 'custom-add-btn added' : 'custom-add-btn';
      actionBtn.disabled = isBusy;
      actionBtn.dataset.techId = row.id;
      actionBtn.textContent = isBusy ? '…' : inCity ? '✓ В городе' : '+ Добавить';
      actionBtn.addEventListener('click', async () => {
        if (callbacks.hasTechnology(row.id)) {
          callbacks.onRemove(row.id);
          return;
        }
        pendingIds.add(row.id);
        renderResults();
        try {
          await callbacks.onAdd(row);
        } finally {
          pendingIds.delete(row.id);
          renderResults();
        }
      });

      item.append(info, actionBtn);
      resultsBox.appendChild(item);
    }
  }

  function showIoStatus(message, isError = false) {
    if (!ioStatusEl) return;
    ioStatusEl.textContent = message || '';
    ioStatusEl.classList.toggle('error', Boolean(isError));
    ioStatusEl.hidden = !message;
  }

  function renderSaved() {
    if (!savedHeading || !savedBox || !clearBtn) return;
    savedHeading.textContent = `ТЕХНОЛОГИИ В МОЁМ ГОРОДЕ (${savedItems.length})`;
    clearBtn.hidden = savedItems.length === 0;
    if (exportBtn) exportBtn.disabled = savedItems.length === 0;
    savedBox.replaceChildren();

    if (savedItems.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'custom-empty-note';
      empty.textContent =
        'Пока город пуст. Выберите тему выше или найдите любую технологию — здание сразу появится на 3D-карте.';
      savedBox.appendChild(empty);
      return;
    }

    for (const item of savedItems) {
      const row = document.createElement('div');
      row.className = item.id === selectedId ? 'custom-saved-row active' : 'custom-saved-row';

      const focusBtn = document.createElement('button');
      focusBtn.type = 'button';
      focusBtn.className = 'custom-saved-focus';

      const title = document.createElement('strong');
      title.textContent = item.snapshot?.name || item.id;

      const sub = document.createElement('span');
      const dirName = DIRECTION_BY_ID.get(item.directionId) || item.directionId;
      sub.textContent = dirName;

      focusBtn.append(title, sub);
      focusBtn.addEventListener('click', () => callbacks.onSelect?.(item.id));

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'icon-btn custom-remove-btn';
      removeBtn.setAttribute('aria-label', `Удалить ${item.snapshot?.name || item.id}`);
      removeBtn.textContent = '✕';
      removeBtn.addEventListener('click', () => callbacks.onRemove?.(item.id));

      row.append(focusBtn, removeBtn);
      savedBox.appendChild(row);
    }
  }

  buildShell();

  return {
    open(storeState) {
      cityName = storeState?.name || 'Мой город технологий';
      savedItems = storeState?.items || [];
      if (nameInput && document.activeElement !== nameInput) {
        nameInput.value = cityName;
      }
      collapsed = false;
      panelEl.classList.remove('collapsed');
      if (collapseBtn) {
        collapseBtn.textContent = '−';
        collapseBtn.setAttribute('aria-expanded', 'true');
      }
      renderSaved();
      renderResults();
      panelEl.hidden = false;
    },
    sync(storeState) {
      cityName = storeState?.name || cityName;
      savedItems = storeState?.items || [];
      if (nameInput && document.activeElement !== nameInput) {
        nameInput.value = cityName;
      }
      renderSaved();
      renderResults();
    },
    setSelected(techId) {
      selectedId = techId || null;
      renderSaved();
    },
    close() {
      searchAbort?.abort();
      clearTimeout(searchTimer);
      panelEl.hidden = true;
    },
  };
}
