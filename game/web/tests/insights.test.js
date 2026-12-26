import { test, assertTrue, assertEqual } from './harness.js';
import { createTechCardController } from '../src/ui/techCard.js';
import { createLiveCityBundle } from '../src/data/liveCity.js';

function card(insights, callbacks = {}) {
  const panel = document.createElement('aside');
  const bundle = createLiveCityBundle({
    directionId: 'test',
    mode: 'weak',
    timeline: { year: 2026, maxYear: 2026 },
    technologies: [0, 1].map((slot) => ({
      id: 'T' + slot, name: 'Topic ' + slot, slot, score: 40, analytics: {}, insights,
    })),
  });
  const controller = createTechCardController(panel, callbacks);
  controller.openTechnologyCard('T0', bundle);
  return { panel, bundle, controller };
}

test('release insights separate observed zeros, unavailable data and unsafe links', () => {
  const { panel } = card({
    metrics: {
      funding: { value: 0, unit: 'USD', url: 'javascript:alert(1)', source: '<img>', period: '2024' },
      fwci: { value: 1.5, url: 'https://openalex.org/', source: 'OpenAlex', scope: '3 работы' },
    },
    activity: [{ days: 90, count: 1, previous: 0 }, { days: 180, count: null, previous: null }],
  });
  const root = panel.querySelector('.rw-insights');
  assertTrue(root);
  assertTrue(root.textContent.includes('0 USD'));
  assertTrue(root.textContent.includes('1,5'));
  assertTrue(root.textContent.includes('3 работы'));
  assertTrue(root.textContent.includes('Нет данных'));
  assertTrue(!root.querySelector('img, a[href^="javascript:"]'));
  assertTrue(root.querySelector('a[href="https://openalex.org/"]'));
  assertTrue(!/Infinity|NaN|undefined/.test(root.textContent));
});

test('co-occurrence graph navigates locally and opens outside topics on OpenAlex', () => {
  let selected;
  const { panel } = card({
    sample: 2, links: [{ id: 'T1', count: 2 }, { id: 'T2', name: 'Outside', count: 1 }],
    signals: [{title: 'Гипотеза', reason: 'Причина'}],
  }, { onSelectRelated: (id) => { selected = id; } });
  const root = panel.querySelector('.rw-insights');
  assertTrue(root.textContent.includes('Причина'));
  root.querySelector('.rw-graph button').click();
  assertEqual(selected, 'T1');
  assertEqual(root.querySelector('.rw-graph a').href, 'https://openalex.org/topics/T2');
});

test('historical projection hides release metrics without losing expanded sections', () => {
  const { panel, controller, bundle } = card({ sample: 2 });
  const root = panel.querySelector('.rw-insights');
  const detail = root.querySelector('details');
  detail.open = true;
  bundle.timeline.year = 2025.9;
  controller.updateTimelineMetrics(bundle);
  assertTrue(root.hidden);
  bundle.timeline.year = 2026;
  controller.updateTimelineMetrics(bundle);
  assertTrue(!root.hidden && detail.open);
  assertTrue(!card().panel.querySelector('.rw-insights'));
});
