import { test, assertEqual, assertTrue } from './harness.js';
import { CITY_CATALOG } from '../src/data/catalog.js';
import { createDemoAiCityBundle, applyDemoPresetToBundle } from '../src/data/demoAiCity.js';

test('catalog contains all 20 cities and only artificial-intelligence is ready', () => {
  assertEqual(CITY_CATALOG.length, 20, 'Catalog must have 20 cities');
  const ready = CITY_CATALOG.filter((c) => c.ready);
  assertEqual(ready.length, 1, 'Exactly one city must be ready');
  assertEqual(ready[0].id, 'artificial-intelligence');
  const notReady = CITY_CATALOG.filter((c) => !c.ready);
  assertEqual(notReady.length, 19);
  assertTrue(notReady.every((c) => typeof c.statusLabel === 'string' && c.statusLabel.length > 0));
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

test('applyDemoPresetToBundle scales measured technologies and preserves null for no_data', () => {
  const base = createDemoAiCityBundle();
  const high = applyDemoPresetToBundle(base, 'high', null);
  const low = applyDemoPresetToBundle(base, 'low', null);

  assertTrue(high.releaseId !== base.releaseId, 'Preset must produce new releaseId');

  for (let i = 0; i < base.technologies.length; i++) {
    const bTech = base.technologies[i];
    const hTech = high.technologies[i];
    const lTech = low.technologies[i];
    if (bTech.metrics.popularity === null) {
      assertEqual(hTech.metrics.popularity, null, 'no_data popularity must remain null on high preset');
      assertEqual(hTech.metrics.interest, null, 'no_data interest must remain null on high preset');
      assertEqual(lTech.metrics.popularity, null, 'no_data popularity must remain null on low preset');
    } else {
      assertTrue(hTech.metrics.popularity > bTech.metrics.popularity, `High preset must increase popularity for ${bTech.id}`);
      assertTrue(lTech.metrics.popularity < bTech.metrics.popularity, `Low preset must decrease popularity for ${bTech.id}`);
      assertEqual(hTech.metrics.maturity, bTech.metrics.maturity, 'Preset must not change maturity');
      assertEqual(hTech.metrics.dynamics, bTech.metrics.dynamics, 'Preset must not change dynamics');
      assertEqual(hTech.lifecycle, bTech.lifecycle, 'Preset must not change lifecycle');
    }
  }
});

test('single-building preset preserves other buildings state from currentBundle', () => {
  const base = createDemoAiCityBundle();
  const cityHigh = applyDemoPresetToBundle(base, 'high', null);
  const targetId = 'tech-llm-core';
  const otherId = 'tech-cv-medseg';
  const mixed = applyDemoPresetToBundle(base, 'low', targetId, cityHigh);

  const mixedTarget = mixed.technologies.find((t) => t.id === targetId);
  const mixedOther = mixed.technologies.find((t) => t.id === otherId);
  const highOther = cityHigh.technologies.find((t) => t.id === otherId);
  const baseTarget = base.technologies.find((t) => t.id === targetId);

  assertTrue(mixedTarget.metrics.popularity < baseTarget.metrics.popularity, 'Target building must drop on low preset');
  assertEqual(mixedOther.metrics.popularity, highOther.metrics.popularity, 'Other buildings must retain city-wide high preset');
});
