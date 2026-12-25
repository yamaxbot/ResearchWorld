import { test, assertTrue, assertEqual } from './harness.js';
import { createLiveCityBundle, slotPosition } from '../src/data/liveCity.js';
import { buildLiveActivityAllocation } from '../src/domain/activity.js';
import { createSimulation, updateTraffic } from '../src/domain/simulation.js';
import { createNatureBeltPlan } from '../src/data/natureBelt.js';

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

test('eight homes share one large block and roads stay outside every building envelope', () => {
  const bundle = createLiveCityBundle({
    directionId: 'energy',
    mode: 'popular',
    technologies: Array.from({ length: 16 }, (_, i) => topic(i)),
  });
  assertEqual(bundle.blocks.length, 2);
  assertTrue(bundle.blocks.every((block) => block.plotIds.length === 8));
  const nodes = new Map(bundle.roadGraph.nodes.map((n) => [n.id, n]));
  for (const edge of bundle.roadGraph.edges) {
    const a = nodes.get(edge.from),
      b = nodes.get(edge.to);
    for (const plot of bundle.plots) {
      const { x, z } = plot.position;
      const crosses =
        Math.abs(a.x - b.x) < 0.01
          ? Math.abs(x - a.x) < plot.buildableEnvelope.maxWidth / 2 + 6 &&
            z > Math.min(a.z, b.z) - 6 &&
            z < Math.max(a.z, b.z) + 6
          : Math.abs(z - a.z) < plot.buildableEnvelope.maxDepth / 2 + 6 &&
            x > Math.min(a.x, b.x) - 6 &&
            x < Math.max(a.x, b.x) + 6;
      assertTrue(!crosses, `Road crosses ${plot.id}`);
    }
  }
  assertTrue(
    bundle.roadGraph.nodes.length < bundle.plots.length,
    'Roads surround groups, not individual homes',
  );
});

test('busy live city spawns hundreds of walkers and dozens of cars with connected courtyard routes', () => {
  const bundle = createLiveCityBundle({
    directionId: 'robotics',
    mode: 'weak',
    technologies: Array.from({ length: 10 }, (_, i) => topic(i)),
  });
  const allocation = buildLiveActivityAllocation(bundle);
  assertTrue(allocation.totalPedestrians >= 300);
  assertTrue(allocation.totalCars >= 70);
  const sim = createSimulation(bundle, allocation, 2026);
  assertEqual(sim.pedestrians.length, allocation.totalPedestrians);
  assertEqual(sim.cars.length, allocation.totalCars);
  for (let i = 0; i < 200; i++) updateTraffic(sim, 0.05);
  assertEqual(sim.pedestrians.length, allocation.totalPedestrians);
  assertTrue(sim.cars.length >= 70);
  for (const agent of [...sim.cars, ...sim.pedestrians]) {
    assertTrue(Number.isFinite(agent.x) && Number.isFinite(agent.z));
    assertTrue(agent.x >= bundle.bounds.minX && agent.x <= bundle.bounds.maxX);
    assertTrue(agent.z >= bundle.bounds.minZ && agent.z <= bundle.bounds.maxZ);
  }
});

test('courtyard walking paths never pass through a building footprint', () => {
  const bundle = createLiveCityBundle({
    directionId: 'robotics',
    mode: 'popular',
    technologies: Array.from({ length: 24 }, (_, i) => topic(i)),
  });
  const nodes = new Map(bundle.pedestrianGraph.nodes.map((n) => [n.id, n]));
  function crosses(a, b, plot) {
    let low = 0,
      high = 1;
    for (const axis of ['x', 'z']) {
      const min = plot.position[axis] - 13.4,
        max = plot.position[axis] + 13.4,
        delta = b[axis] - a[axis];
      if (Math.abs(delta) < 1e-8) {
        if (a[axis] <= min || a[axis] >= max) return false;
        continue;
      }
      const ends = [(min - a[axis]) / delta, (max - a[axis]) / delta].sort((x, y) => x - y);
      low = Math.max(low, ends[0]);
      high = Math.min(high, ends[1]);
      if (low >= high) return false;
    }
    return high > 0 && low < 1;
  }
  for (const edge of bundle.pedestrianGraph.edges)
    for (const plot of bundle.plots) {
      assertTrue(!crosses(nodes.get(edge.from), nodes.get(edge.to), plot), `Walking path crosses ${plot.id}`);
    }
});

test('every city has fields and forest on all four sides with a stream outside the urban area', () => {
  for (const bounds of [
    { minX: -108, maxX: 108, minZ: -108, maxZ: 108 },
    { minX: 100, maxX: 1100, minZ: -900, maxZ: -300 },
    { minX: -1800, maxX: 1800, minZ: -1200, maxZ: 1800 },
  ]) {
    const plan = createNatureBeltPlan(bounds, 'robotics');
    assertTrue(plan.trees.length >= 400);
    for (const side of ['north', 'south', 'east', 'west']) {
      assertTrue(
        plan.fields.some((f) => f.side === side),
        `Missing fields: ${side}`,
      );
      assertTrue(plan.trees.filter((t) => t.side === side).length >= 20, `Missing forest: ${side}`);
    }
    for (const tree of plan.trees) {
      assertTrue(
        tree.x < bounds.minX - 10 ||
          tree.x > bounds.maxX + 10 ||
          tree.z < bounds.minZ - 10 ||
          tree.z > bounds.maxZ + 10,
      );
    }
    for (const point of plan.stream.points)
      assertTrue(point.z - plan.stream.bankWidth / 2 > bounds.maxZ + 20);
    for (const field of plan.fields) {
      assertTrue(
        field.x + field.width / 2 < bounds.minX ||
          field.x - field.width / 2 > bounds.maxX ||
          field.z + field.depth / 2 < bounds.minZ ||
          field.z - field.depth / 2 > bounds.maxZ,
      );
    }
    assertTrue(plan.outerBounds.minX < bounds.minX && plan.outerBounds.maxX > bounds.maxX);
    assertTrue(plan.outerBounds.minZ < bounds.minZ && plan.outerBounds.maxZ > bounds.maxZ);
  }
});

test('nature is deterministic and expands with the city instead of appearing inside new quarters', () => {
  const small = { minX: -108, maxX: 108, minZ: -108, maxZ: 108 };
  assertEqual(
    JSON.stringify(createNatureBeltPlan(small, 'energy')),
    JSON.stringify(createNatureBeltPlan(small, 'energy')),
  );
  const large = { minX: -500, maxX: 1000, minZ: -800, maxZ: 500 };
  const plan = createNatureBeltPlan(large, 'energy');
  assertTrue(plan.outerBounds.maxX > 1000);
  assertTrue(plan.stream.points.every((p) => p.z > 500));
});
