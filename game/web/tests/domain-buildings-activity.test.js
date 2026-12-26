import { test, assertEqual, assertTrue } from './harness.js';
import { createDemoAiCityBundle } from './fixtures/syntheticCity.js';
import {
  deriveBuildingState,
  selectBuildingAsset,
  validateBuildingEnvelope,
} from '../src/domain/buildingState.js';
import {
  deriveInterestActivity,
  allocateActivityBudget,
  deriveParkingDemand,
} from '../src/domain/activity.js';

test('deriveBuildingState is monotonic with popularity and caps height at plot envelope (Review Focus #4)', () => {
  const bundle = createDemoAiCityBundle();
  const plot = bundle.plots[0];
  const rules = { version: 'demo-rules-1', minHeight: 12 };

  const low = deriveBuildingState(
    { technologyId: 't1', popularity: 0.2, spread: 0.3, maturity: 2, dynamics: 'stable', lifecycle: 'active' },
    rules,
    plot,
    bundle.assetManifest
  );
  const mid = deriveBuildingState(
    { technologyId: 't1', popularity: 0.6, spread: 0.6, maturity: 2, dynamics: 'growth', lifecycle: 'active' },
    rules,
    plot,
    bundle.assetManifest
  );
  const over = deriveBuildingState(
    { technologyId: 't1', popularity: 1.35, spread: 1.2, maturity: 4, dynamics: 'growth', lifecycle: 'active' },
    rules,
    plot,
    bundle.assetManifest
  );

  assertTrue(low.targetHeight < mid.targetHeight, 'Higher popularity must yield taller targetHeight');
  assertTrue(mid.targetHeight <= over.targetHeight, 'Very high popularity must not shrink targetHeight');
  assertTrue(over.targetHeight <= plot.buildableEnvelope.maxHeight, 'Height must not exceed plot maxHeight');
  assertEqual(over.capped, true, 'Popularity > 1.0 must set capped: true');
  assertEqual(over.rawPopularity, 1.35, 'rawPopularity must preserve uncapped number for card');

  const valid = validateBuildingEnvelope({ width: 20, depth: 18 }, over, plot);
  assertEqual(valid.ok, true);

  const invalid = validateBuildingEnvelope({ width: 40, depth: 18 }, over, plot);
  assertEqual(invalid.ok, false);
  assertEqual(invalid.errors[0].code, 'out_of_bounds');
});

test('no_data technology yields neutral state, neutral asset, and zero analytical agent weight (Review Focus #1)', () => {
  const bundle = createDemoAiCityBundle();
  const noDataTech = bundle.technologies.find((t) => t.metrics.popularity === null);
  const plot = bundle.plots.find((p) => p.id === noDataTech.plotId);
  const rules = { version: 'demo-rules-1', minHeight: 12 };

  const bState = deriveBuildingState(
    { technologyId: noDataTech.id, ...noDataTech.metrics, lifecycle: noDataTech.lifecycle },
    rules,
    plot,
    bundle.assetManifest
  );
  assertEqual(bState.quality, 'no_data');
  assertEqual(bState.capped, false);

  const asset = selectBuildingAsset(bState, bundle.assetManifest, { neutralSchemeIdx: 4 });
  assertEqual(asset.isNeutral, true);
  assertTrue(typeof asset.assetId === 'string' && asset.assetId.startsWith('buildings/'));

  const activity = deriveInterestActivity(
    { technologyId: noDataTech.id, interest: null },
    { version: 'demo-activity-1' }
  );
  assertEqual(activity.quality, 'no_data');
  assertEqual(activity.interest, null);

  const allocation = allocateActivityBudget(
    [activity],
    { maxCars: 24, maxPedestrians: 48, backgroundCars: 4, backgroundPedestrians: 6 }
  );
  assertEqual(allocation.byTechnology[noDataTech.id].cars, 0, 'no_data gets 0 analytical cars');
  assertEqual(allocation.byTechnology[noDataTech.id].pedestrians, 0, 'no_data gets 0 analytical pedestrians');
  assertEqual(allocation.backgroundCars, 4);
  assertEqual(allocation.backgroundPedestrians, 6);
});

test('allocateActivityBudget respects global caps and is deterministic', () => {
  const targets = [
    deriveInterestActivity({ technologyId: 'a', interest: 0.9 }, { version: 'v1' }),
    deriveInterestActivity({ technologyId: 'b', interest: 0.5 }, { version: 'v1' }),
    deriveInterestActivity({ technologyId: 'c', interest: 0.2 }, { version: 'v1' }),
  ];
  const budget = { maxCars: 20, maxPedestrians: 40, backgroundCars: 4, backgroundPedestrians: 6 };
  const a1 = allocateActivityBudget(targets, budget);
  const a2 = allocateActivityBudget(targets, budget);

  assertTrue(a1.totalCars <= budget.maxCars, 'totalCars must not exceed maxCars');
  assertTrue(a1.totalPedestrians <= budget.maxPedestrians, 'totalPedestrians must not exceed maxPedestrians');
  assertEqual(JSON.stringify(a1), JSON.stringify(a2), 'Allocation must be deterministic');
  assertTrue(a1.byTechnology.a.pedestrians >= a1.byTechnology.b.pedestrians);
  assertTrue(a1.byTechnology.b.pedestrians >= a1.byTechnology.c.pedestrians);
});

test('deriveParkingDemand computes bounded weighted occupancy without double-counting', () => {
  const targets = {
    t1: deriveInterestActivity({ technologyId: 't1', interest: 0.8 }, { version: 'v1' }),
    t2: deriveInterestActivity({ technologyId: 't2', interest: 0.4 }, { version: 'v1' }),
  };
  const demand = deriveParkingDemand(targets, { t1: 0.5, t2: 0.5 }, 8);
  assertTrue(demand.targetOccupancy >= 0 && demand.targetOccupancy <= 1);
  assertTrue(demand.occupiedSlotsTarget >= 0 && demand.occupiedSlotsTarget <= 8);
  assertEqual(demand.overflow, false);

  const highTargets = {
    t1: deriveInterestActivity({ technologyId: 't1', interest: 1.4 }, { version: 'v1' }),
  };
  const overflowDemand = deriveParkingDemand(highTargets, { t1: 1.0 }, 6);
  assertEqual(overflowDemand.targetOccupancy, 1);
  assertEqual(overflowDemand.overflow, true);
});
