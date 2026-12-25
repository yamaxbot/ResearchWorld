import { test, assertTrue, assertEqual } from './harness.js';
import { createLiveCityBundle, slotPosition } from '../src/data/liveCity.js';

const topic = (slot) => ({
  id: `T${slot}`,
  slot,
  name: `Technology ${slot}`,
  districtId: 'research',
  districtName: 'Research',
  description: '',
  evidence: [],
  score: 50,
  analytics: { growth: 0.3, popularity: 50, potential: 40, recentVolume: 100 },
  yearCounts: {},
});

test('live layout grows without overlaps and preserves existing positions', () => {
  const raw = {
    directionId: 'robotics',
    cityName: 'Robotics',
    mode: 'popular',
    releaseId: 'x',
    generatedAt: '2026',
    technologies: Array.from({ length: 1000 }, (_, i) => topic(i)),
  };
  const bundle = createLiveCityBundle(raw);
  assertEqual(bundle.plots.length, 1000);
  const coords = new Set(bundle.plots.map((p) => `${p.position.x},${p.position.z}`));
  assertEqual(coords.size, 1000);
  for (const p of bundle.plots) {
    assertTrue(p.position.x > bundle.bounds.minX && p.position.x < bundle.bounds.maxX);
    assertTrue(p.position.z > bundle.bounds.minZ && p.position.z < bundle.bounds.maxZ);
  }
  assertEqual(
    JSON.stringify(slotPosition(9)),
    JSON.stringify(createLiveCityBundle({ ...raw, technologies: [topic(9)] }).plots[0].position),
  );
});

test('empty live city has valid bounds and contains no invented technologies', () => {
  const bundle = createLiveCityBundle({ directionId: 'energy', mode: 'weak', technologies: [] });
  assertEqual(bundle.technologies.length, 0);
  assertTrue(bundle.bounds.maxX > bundle.bounds.minX);
  assertTrue(bundle.roadGraph.nodes.length >= 4);
});
