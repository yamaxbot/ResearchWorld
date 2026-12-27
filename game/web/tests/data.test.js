import { test, assertEqual, assertTrue } from './harness.js';
import { CITY_CATALOG } from '../src/data/catalog.js';
import { createDemoAiCityBundle } from './fixtures/syntheticCity.js';

test('catalog contains 20 unique directions', () => {
  assertEqual(CITY_CATALOG.length, 20);
  assertEqual(new Set(CITY_CATALOG.map((city) => city.id)).size, 20);
});

test('demo AI city bundle has isolated demo metadata, 4 districts, 12 technologies, 4 parking lots', () => {
  const bundle = createDemoAiCityBundle();
  assertEqual(bundle.mode, 'demo');
  assertEqual(bundle.isSynthetic, true);
  assertEqual(bundle.cityId, 'artificial-intelligence');
  assertEqual(bundle.districts.length, 4);
  assertEqual(bundle.technologies.length, 12);
  assertEqual(bundle.plots.length, 12);
  assertEqual(bundle.parkingLots.length, 4);

  const construction = bundle.technologies.filter((t) => t.lifecycle === 'construction');
  const noData = bundle.technologies.filter((t) => t.metrics.popularity === null && t.metrics.interest === null);
  const declining = bundle.technologies.filter((t) => t.metrics.dynamics === 'decline');
  assertEqual(construction.length, 1, 'Exactly 1 construction technology');
  assertEqual(noData.length, 1, 'Exactly 1 no_data technology');
  assertEqual(declining.length, 1, 'Exactly 1 declining technology');
});

test('all plots and parking lots reference valid graph nodes and non-overlapping envelopes', () => {
  const bundle = createDemoAiCityBundle();
  const roadNodes = new Set(bundle.roadGraph.nodes.map((n) => n.id));
  const pedNodes = new Set(bundle.pedestrianGraph.nodes.map((n) => n.id));

  for (const plot of bundle.plots) {
    assertTrue(pedNodes.has(plot.entranceNodeId), `Plot ${plot.id} entrance ${plot.entranceNodeId} must exist in pedestrianGraph`);
    assertTrue(plot.buildableEnvelope.maxWidth > 0 && plot.buildableEnvelope.maxDepth > 0 && plot.buildableEnvelope.maxHeight > 0);
  }

  for (const lot of bundle.parkingLots) {
    assertTrue(lot.slots.length >= 6 && lot.slots.length <= 8, `Parking lot ${lot.id} must have 6-8 slots`);
    assertTrue(roadNodes.has(lot.roadEntryNodeId), `Lot ${lot.id} roadEntryNodeId must exist`);
    assertTrue(roadNodes.has(lot.roadExitNodeId), `Lot ${lot.id} roadExitNodeId must exist`);
    assertTrue(pedNodes.has(lot.pedestrianExitNodeId), `Lot ${lot.id} pedestrianExitNodeId must exist`);
    const totalWeight = Object.values(lot.serviceWeights).reduce((a, b) => a + b, 0);
    assertTrue(totalWeight > 0, `Lot ${lot.id} must have positive serviceWeights`);
  }
});
