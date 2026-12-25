import { test, assertTrue, assertEqual } from './harness.js';
import {
  DEFAULT_CUSTOM_CITY_NAME,
  createCustomCityStore,
  buildCustomCityRaw,
  exportCustomCityJson,
  parseCustomCityImport,
} from '../src/domain/customCity.js';
import { createLiveCityBundle } from '../src/data/liveCity.js';
import { extractTimelineBounds, projectBundleAtYear } from '../src/domain/timeline.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function sampleTech(id, directionId, vol2026 = 25000) {
  return {
    id,
    directionId,
    mode: 'popular',
    name: `Технология ${id}`,
    originalName: `Topic ${id}`,
    description: 'Описание технологии',
    score: 88,
    evidence: [],
    yearCounts: {
      2020: Math.round(vol2026 * 0.1),
      2021: Math.round(vol2026 * 0.15),
      2022: Math.round(vol2026 * 0.25),
      2023: Math.round(vol2026 * 0.4),
      2024: Math.round(vol2026 * 0.6),
      2025: Math.round(vol2026 * 0.8),
      2026: vol2026,
    },
    analytics: {
      recentVolume: Math.round(vol2026 * 1.8),
      previousVolume: Math.round(vol2026 * 0.65),
      growth: 1.4,
      acceleration: 0.2,
      potential: 60,
      popularity: 88,
    },
  };
}

test('custom city store initializes cleanly and handles corrupt storage safely', () => {
  const storage = createMemoryStorage();
  const store = createCustomCityStore(storage);
  assertEqual(store.getName(), DEFAULT_CUSTOM_CITY_NAME);
  assertEqual(store.getItems().length, 0);

  storage.setItem('researchworld:custom-city:v1', '{invalid-json');
  const recovered = createCustomCityStore(storage);
  assertEqual(recovered.getName(), DEFAULT_CUSTOM_CITY_NAME);
  assertEqual(recovered.getItems().length, 0);
});

test('custom city store adds unique technologies with stable slots and preserves slots on removal', () => {
  const storage = createMemoryStorage();
  const store = createCustomCityStore(storage);
  store.setName('Лаборатория будущего');
  assertEqual(store.getName(), 'Лаборатория будущего');

  const r1 = store.addTechnology(sampleTech('T100', 'artificial-intelligence', 50000));
  const r2 = store.addTechnology(sampleTech('T200', 'robotics', 20000));
  const dup = store.addTechnology(sampleTech('T100', 'artificial-intelligence', 50000));

  assertEqual(r1.added, true);
  assertEqual(r2.added, true);
  assertEqual(dup.added, false);
  assertEqual(r1.item.slot, 0);
  assertEqual(r2.item.slot, 1);
  assertTrue(store.hasTechnology('T100'));
  assertEqual(store.getItems().length, 2);

  // Removing slot 0 must NOT shift slot 1
  const rem = store.removeTechnology('T100');
  assertEqual(rem.removed, true);
  assertEqual(store.getItems().length, 1);
  assertEqual(store.getItems()[0].slot, 1);

  // Adding a new technology gets slot 2 (monotonic, never collides)
  const r3 = store.addTechnology(sampleTech('T300', 'quantum-technologies', 12000));
  assertEqual(r3.item.slot, 2);

  // Reloading from same storage restores name & items
  const reloaded = createCustomCityStore(storage);
  assertEqual(reloaded.getName(), 'Лаборатория будущего');
  assertEqual(reloaded.getItems().length, 2);
});

test('buildCustomCityRaw integrates with createLiveCityBundle and 2020-2026 timeline projection', () => {
  const storage = createMemoryStorage();
  const store = createCustomCityStore(storage);
  store.setName('Мой атлас');
  store.addTechnology(sampleTech('T100', 'artificial-intelligence', 60000));
  store.addTechnology(sampleTech('T200', 'biotechnology', 15000));

  const raw = buildCustomCityRaw(store.load());
  assertEqual(raw.cityName, 'Мой атлас');
  assertEqual(raw.isCustomCity, true);
  assertEqual(raw.technologies.length, 2);

  const bundle = createLiveCityBundle(raw);
  assertEqual(bundle.plots.length, 2);
  assertEqual(bundle.districts.length, 2);

  const bounds = extractTimelineBounds(bundle);
  assertEqual(bounds.minYear, 2020);
  assertEqual(bounds.maxYear, 2026);
  assertTrue(bounds.hasHistory);

  const p2020 = projectBundleAtYear(bundle, 2020);
  const p2026 = projectBundleAtYear(bundle, 2026);
  assertTrue(p2026.technologies[0].score > p2020.technologies[0].score);
});

test('custom city JSON export and import round-trips cleanly and rejects invalid payloads', () => {
  const storage = createMemoryStorage();
  const store = createCustomCityStore(storage);
  store.setName('Экспортный город');
  store.addTechnology(sampleTech('T100', 'artificial-intelligence', 60000));
  store.addTechnology(sampleTech('T200', 'robotics', 20000));

  const jsonText = exportCustomCityJson(store.load());
  const parsed = parseCustomCityImport(jsonText);
  assertEqual(parsed.ok, true);
  assertEqual(parsed.name, 'Экспортный город');
  assertEqual(parsed.items.length, 2);
  assertEqual(parsed.items[0].id, 'T100');

  // Importing into a fresh store restores exact city name and technologies
  const freshStore = createCustomCityStore(createMemoryStorage());
  freshStore.importState(parsed);
  assertEqual(freshStore.getName(), 'Экспортный город');
  assertEqual(freshStore.getItems().length, 2);
  assertTrue(freshStore.hasTechnology('T200'));

  // Invalid JSON or wrong schema returns clean error without throwing
  assertEqual(parseCustomCityImport('{broken').ok, false);
  assertEqual(parseCustomCityImport(JSON.stringify({ wrong: true })).ok, false);
});
