import { CITY_CATALOG } from '../data/catalog.js';

/** Ключ хранения пользовательского города в localStorage. */
export const CUSTOM_CITY_STORAGE_KEY = 'researchworld:custom-city:v1';

/** Название пользовательского города по умолчанию. */
export const DEFAULT_CUSTOM_CITY_NAME = 'Мой город технологий';

const DIRECTION_NAME_BY_ID = new Map(CITY_CATALOG.map((d) => [d.id, d.name]));

function defaultState() {
  return {
    version: 1,
    name: DEFAULT_CUSTOM_CITY_NAME,
    nextSlot: 0,
    items: [],
  };
}

function getDefaultStorage() {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Создаёт персистентное хранилище пользовательского города («Мой город»).
 * Поддерживает инъекцию `storage` для детерминированного модульного тестирования.
 *
 * @param {Pick<Storage, 'getItem'|'setItem'|'removeItem'>|null} [storage]
 */
export function createCustomCityStore(storage = getDefaultStorage()) {
  function readState() {
    if (!storage) return defaultState();
    try {
      const raw = storage.getItem(CUSTOM_CITY_STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
        return defaultState();
      }
      const items = parsed.items
        .filter((it) => it && typeof it.id === 'string' && it.snapshot && typeof it.snapshot === 'object')
        .map((it, idx) => ({
          id: it.id,
          directionId: it.directionId || it.snapshot.directionId || 'custom',
          mode: it.mode === 'weak' ? 'weak' : 'popular',
          slot: Number.isInteger(it.slot) && it.slot >= 0 ? it.slot : idx,
          addedAt: it.addedAt || new Date().toISOString(),
          snapshot: it.snapshot,
        }));
      const maxSlot = items.reduce((m, it) => Math.max(m, it.slot), -1);
      const nextSlot = Number.isInteger(parsed.nextSlot) && parsed.nextSlot > maxSlot ? parsed.nextSlot : maxSlot + 1;
      const name =
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim().slice(0, 80)
          : DEFAULT_CUSTOM_CITY_NAME;
      return { version: 1, name, nextSlot, items };
    } catch {
      return defaultState();
    }
  }

  function writeState(state) {
    if (!storage) return;
    try {
      storage.setItem(CUSTOM_CITY_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Переполнение квоты или приватный режим браузера не должны ломать приложение
    }
  }

  let state = readState();

  return {
    load() {
      state = readState();
      return {
        ...state,
        items: state.items.map((it) => ({ ...it })),
      };
    },
    getName() {
      return state.name;
    },
    setName(nextName) {
      const cleaned = typeof nextName === 'string' ? nextName.trim().slice(0, 80) : '';
      state = {
        ...state,
        name: cleaned || DEFAULT_CUSTOM_CITY_NAME,
      };
      writeState(state);
      return state.name;
    },
    getItems() {
      return state.items.map((it) => ({ ...it }));
    },
    hasTechnology(techId) {
      return state.items.some((it) => it.id === techId);
    },
    /**
     * Добавляет технологию в пользовательский город со стабильным участком (`slot`).
     * Повторное добавление того же `id` игнорируется.
     *
     * @param {object} techSnapshot - Полный объект технологии (с `yearCounts`, `analytics`, `evidence`).
     * @returns {{ added: boolean, item: object|null, items: object[] }}
     */
    addTechnology(techSnapshot) {
      if (!techSnapshot || typeof techSnapshot.id !== 'string') {
        return { added: false, item: null, items: this.getItems() };
      }
      const existing = state.items.find((it) => it.id === techSnapshot.id);
      if (existing) {
        return { added: false, item: { ...existing }, items: this.getItems() };
      }
      const item = {
        id: techSnapshot.id,
        directionId: techSnapshot.directionId || 'custom',
        mode: techSnapshot.mode === 'weak' ? 'weak' : 'popular',
        slot: state.nextSlot,
        addedAt: new Date().toISOString(),
        snapshot: {
          ...techSnapshot,
          yearCounts: { ...(techSnapshot.yearCounts || {}) },
          analytics: { ...(techSnapshot.analytics || {}) },
          evidence: Array.isArray(techSnapshot.evidence) ? techSnapshot.evidence.map((e) => ({ ...e })) : [],
        },
      };
      state = {
        ...state,
        nextSlot: state.nextSlot + 1,
        items: [...state.items, item],
      };
      writeState(state);
      return { added: true, item: { ...item }, items: this.getItems() };
    },
    /**
     * Удаляет технологию из пользовательского города, сохраняя участки (`slot`) остальных зданий неизменными.
     *
     * @param {string} techId
     * @returns {{ removed: boolean, items: object[] }}
     */
    removeTechnology(techId) {
      const prevLen = state.items.length;
      const nextItems = state.items.filter((it) => it.id !== techId);
      if (nextItems.length === prevLen) {
        return { removed: false, items: this.getItems() };
      }
      state = {
        ...state,
        items: nextItems,
      };
      writeState(state);
      return { removed: true, items: this.getItems() };
    },
    clear() {
      state = {
        ...state,
        nextSlot: 0,
        items: [],
      };
      writeState(state);
      return this.getItems();
    },
    /**
     * Загружает проверенное состояние города (результат `parseCustomCityImport`) и сохраняет его.
     *
     * @param {{ name: string, items: Array<object> }} parsed
     */
    importState(parsed) {
      if (!parsed || !Array.isArray(parsed.items)) return this.load();
      const name =
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim().slice(0, 80)
          : DEFAULT_CUSTOM_CITY_NAME;
      const items = parsed.items.map((it, idx) => ({
        id: it.id,
        directionId: it.directionId || it.snapshot?.directionId || 'custom',
        mode: it.mode === 'weak' ? 'weak' : 'popular',
        slot: Number.isInteger(it.slot) && it.slot >= 0 ? it.slot : idx,
        addedAt: it.addedAt || new Date().toISOString(),
        snapshot: {
          ...it.snapshot,
          yearCounts: { ...(it.snapshot?.yearCounts || {}) },
          analytics: { ...(it.snapshot?.analytics || {}) },
          evidence: Array.isArray(it.snapshot?.evidence)
            ? it.snapshot.evidence.map((e) => ({ ...e }))
            : [],
        },
      }));
      const maxSlot = items.reduce((m, it) => Math.max(m, it.slot), -1);
      state = {
        version: 1,
        name,
        nextSlot: maxSlot + 1,
        items,
      };
      writeState(state);
      return this.load();
    },
  };
}

/**
 * Сериализует пользовательский город в переносимый JSON-файл с версией схемы.
 *
 * @param {{ name: string, items: Array<object> }} storeState
 * @returns {string}
 */
export function exportCustomCityJson(storeState) {
  const payload = {
    schema: 'researchworld-custom-city',
    version: 1,
    exportedAt: new Date().toISOString(),
    name: storeState?.name || DEFAULT_CUSTOM_CITY_NAME,
    items: (storeState?.items || []).map((it) => ({
      id: it.id,
      directionId: it.directionId || 'custom',
      mode: it.mode === 'weak' ? 'weak' : 'popular',
      slot: it.slot,
      addedAt: it.addedAt,
      snapshot: it.snapshot,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Безопасно проверяет и разбирает импортируемый JSON-файл «Моего города».
 * Никогда не бросает исключений; гарантирует уникальность `id` и корректные слоты.
 *
 * @param {string} jsonText
 * @returns {{ ok: true, name: string, items: Array<object> } | { ok: false, error: string }}
 */
export function parseCustomCityImport(jsonText) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, error: 'Пустой файл импорта.' };
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Некорректный JSON-файл.' };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
    return { ok: false, error: 'Файл не соответствует формату «Моего города» ResearchWorld.' };
  }
  if (parsed.schema && parsed.schema !== 'researchworld-custom-city') {
    return { ok: false, error: 'Неизвестная схема файла.' };
  }

  const seenIds = new Set();
  const usedSlots = new Set();
  let fallbackSlot = 0;
  const items = [];

  for (const raw of parsed.items) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id.trim()) continue;
    const id = raw.id.trim();
    if (seenIds.has(id)) continue;
    if (!raw.snapshot || typeof raw.snapshot !== 'object') continue;

    seenIds.add(id);
    let slot = Number.isInteger(raw.slot) && raw.slot >= 0 && !usedSlots.has(raw.slot) ? raw.slot : null;
    if (slot === null) {
      while (usedSlots.has(fallbackSlot)) fallbackSlot++;
      slot = fallbackSlot++;
    }
    usedSlots.add(slot);

    items.push({
      id,
      directionId: typeof raw.directionId === 'string' && raw.directionId ? raw.directionId : 'custom',
      mode: raw.mode === 'weak' ? 'weak' : 'popular',
      slot,
      addedAt: typeof raw.addedAt === 'string' ? raw.addedAt : new Date().toISOString(),
      snapshot: {
        ...raw.snapshot,
        id,
        name: typeof raw.snapshot.name === 'string' && raw.snapshot.name.trim() ? raw.snapshot.name.trim() : id,
        yearCounts:
          raw.snapshot.yearCounts && typeof raw.snapshot.yearCounts === 'object'
            ? { ...raw.snapshot.yearCounts }
            : {},
        analytics:
          raw.snapshot.analytics && typeof raw.snapshot.analytics === 'object'
            ? { ...raw.snapshot.analytics }
            : {},
        evidence: Array.isArray(raw.snapshot.evidence) ? raw.snapshot.evidence.slice(0, 12) : [],
      },
    });
  }

  const name =
    typeof parsed.name === 'string' && parsed.name.trim()
      ? parsed.name.trim().slice(0, 80)
      : DEFAULT_CUSTOM_CITY_NAME;

  return { ok: true, name, items };
}

/**
 * Преобразует сохранённый пользовательский город в сырой снимок, совместимый с `createLiveCityBundle`
 * и движком временной шкалы `timeline.js`.
 *
 * Районы внутри пользовательского города соответствуют научным направлениям добавленных технологий,
 * а шкала `normalization.maxVolume` вычисляется по максимуму среди выбранных технологий.
 *
 * @param {{ name: string, items: Array<{ id: string, directionId: string, mode: string, slot: number, snapshot: object }> }} storeState
 * @returns {object}
 */
export function buildCustomCityRaw(storeState) {
  const items = Array.isArray(storeState?.items) ? storeState.items : [];

  // Единая шкала нормализации для всех выбранных технологий (даже из разных направлений)
  let maxVolume = 1000;
  for (const item of items) {
    const snap = item.snapshot || {};
    const recent = Number(snap.analytics?.recentVolume) || 0;
    const ycVals = Object.values(snap.yearCounts || {}).map((v) => Number(v) || 0);
    const maxAnnual = ycVals.length ? Math.max(...ycVals) * 2 : 0;
    maxVolume = Math.max(maxVolume, recent, maxAnnual);
  }

  const technologies = items.map((item) => {
    const snap = item.snapshot || {};
    const dirId = item.directionId || snap.directionId || 'custom';
    const dirName = DIRECTION_NAME_BY_ID.get(dirId) || snap.districtName || 'Мои технологии';
    return {
      ...snap,
      id: item.id,
      directionId: dirId,
      originMode: item.mode,
      slot: item.slot,
      districtId: dirId,
      districtName: dirName,
      score: Number.isFinite(snap.score) ? snap.score : 50,
      analytics: {
        recentVolume: 0,
        previousVolume: 0,
        growth: 0,
        acceleration: 0,
        potential: 0,
        popularity: 50,
        ...(snap.analytics || {}),
      },
      yearCounts: { ...(snap.yearCounts || {}) },
      evidence: Array.isArray(snap.evidence) ? snap.evidence : [],
    };
  });

  return {
    contractVersion: 1,
    releaseId: 'custom-city-local',
    directionId: 'my-city',
    cityId: 'my-city',
    cityName: storeState?.name || DEFAULT_CUSTOM_CITY_NAME,
    mode: 'popular',
    isCustomCity: true,
    isSynthetic: false,
    generatedAt: new Date().toISOString(),
    referenceYear: 2026,
    normalization: {
      version: 'custom-city-shared-v1',
      maxVolume,
      popularCut: Math.round(maxVolume * 0.25),
      scope: 'my-city',
    },
    coverage: {},
    technologies,
    emptyReason:
      technologies.length === 0
        ? 'Добавьте интересующие технологии через поиск слева — они сразу появятся как 3D-здания и начнут расти на временной шкале.'
        : null,
  };
}
