import { test, assertEqual, assertTrue } from './harness.js';
import { createDemoAiCityBundle } from './fixtures/syntheticCity.js';
import { deriveInterestActivity, allocateActivityBudget } from '../src/domain/activity.js';
import { findRoute } from '../src/domain/routing.js';
import {
  createParkingState,
  reserveParkingSlot,
  releaseParkingSlot,
} from '../src/domain/parking.js';
import {
  createSimulation,
  updateTraffic,
  reconcileAgents,
} from '../src/domain/simulation.js';

test('findRoute finds valid paths on roadGraph and pedestrianGraph and returns no_path for unreachable', () => {
  const bundle = createDemoAiCityBundle();
  const rStart = bundle.roadGraph.nodes[0].id;
  const rEnd = bundle.roadGraph.nodes[4].id;
  const roadRes = findRoute(bundle.roadGraph, rStart, rEnd, 'car');
  assertEqual(roadRes.ok, true);
  assertTrue(roadRes.segments.length >= 1);
  assertTrue(roadRes.totalLength > 0);

  const pStart = bundle.plots[0].entranceNodeId;
  const pEnd = bundle.parkingLots[0].pedestrianExitNodeId;
  const pedRes = findRoute(bundle.pedestrianGraph, pStart, pEnd, 'pedestrian');
  assertEqual(pedRes.ok, true);
  assertTrue(pedRes.segments.length >= 1);

  const missing = findRoute(bundle.roadGraph, rStart, 'non_existent_node', 'car');
  assertEqual(missing.ok, false);
  assertEqual(missing.code, 'no_path');
});

test('parking reservation prevents double-booking, handles full lot, and releases idempotently (Review Focus #2)', () => {
  const bundle = createDemoAiCityBundle();
  const lot = bundle.parkingLots[0];
  const parking = createParkingState([lot]);

  const reservations = [];
  for (let i = 0; i < lot.slots.length; i++) {
    const res = reserveParkingSlot(parking, `car_${i}`, lot.id);
    assertEqual(res.ok, true, `Slot ${i} should reserve`);
    reservations.push(res.reservationId);
  }

  const slotIds = new Set(Object.values(parking.reservations).map((r) => r.slotId));
  assertEqual(slotIds.size, lot.slots.length, 'Every reserved car must get a distinct slot');

  const full = reserveParkingSlot(parking, 'car_overflow', lot.id);
  assertEqual(full.ok, false);
  assertEqual(full.code, 'parking_full');

  const rel1 = releaseParkingSlot(parking, reservations[0]);
  const rel2 = releaseParkingSlot(parking, reservations[0]);
  assertEqual(rel1.ok, true);
  assertEqual(rel1.released, true);
  assertEqual(rel2.ok, true);
  assertEqual(rel2.released, false, 'Second release must be idempotent');

  const reused = reserveParkingSlot(parking, 'car_overflow', lot.id);
  assertEqual(reused.ok, true, 'Freed slot must be reusable');
});

test('updateTraffic clamps huge deltaSeconds (hidden tab) and keeps agents inside map bounds (Review Focus #3)', () => {
  const bundle = createDemoAiCityBundle();
  const targets = bundle.technologies.map((t) =>
    deriveInterestActivity({ technologyId: t.id, interest: t.metrics.interest }, { version: 'v1' })
  );
  const allocation = allocateActivityBudget(targets, {
    maxCars: 20,
    maxPedestrians: 36,
    backgroundCars: 4,
    backgroundPedestrians: 6,
  });

  const sim = createSimulation(bundle, allocation, 42);
  assertTrue(sim.cars.length > 0, 'Simulation should spawn cars');
  assertTrue(sim.pedestrians.length > 0, 'Simulation should spawn pedestrians');

  // Simulate returning from a hidden browser tab after 120 seconds
  updateTraffic(sim, 120);

  for (const car of sim.cars) {
    assertTrue(Number.isFinite(car.x) && Number.isFinite(car.z), 'Car coords must stay finite');
    assertTrue(Math.abs(car.x) <= 115 && Math.abs(car.z) <= 115, 'Car must stay within map bounds');
  }
  for (const ped of sim.pedestrians) {
    assertTrue(Number.isFinite(ped.x) && Number.isFinite(ped.z), 'Pedestrian coords must stay finite');
    assertTrue(Math.abs(ped.x) <= 115 && Math.abs(ped.z) <= 115, 'Pedestrian must stay within map bounds');
  }
});

test('reconcileAgents releases parking reservations when car budget drops (Review Focus #2)', () => {
  const bundle = createDemoAiCityBundle();
  const targets = bundle.technologies.map((t) =>
    deriveInterestActivity({ technologyId: t.id, interest: t.metrics.interest }, { version: 'v1' })
  );
  const highAlloc = allocateActivityBudget(targets, {
    maxCars: 22,
    maxPedestrians: 40,
    backgroundCars: 4,
    backgroundPedestrians: 6,
  });
  const sim = createSimulation(bundle, highAlloc, 7);
  for (let i = 0; i < 20; i++) updateTraffic(sim, 0.05);

  const zeroAlloc = {
    backgroundCars: 0,
    backgroundPedestrians: 0,
    byTechnology: {},
    totalCars: 0,
    totalPedestrians: 0,
  };
  reconcileAgents(sim, zeroAlloc);
  assertEqual(sim.cars.length, 0, 'All cars removed on zero allocation');
  assertEqual(Object.keys(sim.parkingState.reservations).length, 0, 'No leaked parking reservations');
});

test('two cars spawned at segmentDist 0 on the same edge separate instead of overlapping forever', () => {
  const bundle = createDemoAiCityBundle();
  const route = findRoute(bundle.roadGraph, 'r_nw', 'r_ne', 'car');
  assertEqual(route.ok, true);
  const sim = createSimulation(bundle, { backgroundCars: 0, backgroundPedestrians: 0, byTechnology: {}, totalCars: 0, totalPedestrians: 0 }, 11);
  sim.cars = [
    { id: 'car_1', isBackground: true, state: 'driving', route, segmentIdx: 0, segmentDist: 0, x: route.segments[0].startX, z: route.segments[0].startZ, yaw: 0, speed: 10, reservationId: null, lotId: null, dwellRemaining: 0 },
    { id: 'car_2', isBackground: true, state: 'driving', route, segmentIdx: 0, segmentDist: 0, x: route.segments[0].startX, z: route.segments[0].startZ, yaw: 0, speed: 10, reservationId: null, lotId: null, dwellRemaining: 0 },
  ];
  updateTraffic(sim, 0.05);
  assertTrue(sim.cars[0].segmentDist > sim.cars[1].segmentDist, 'Leading car must advance while trailing car yields');
});

test('cars spawned after simTime > 0 enter from route start instead of popping mid-road', () => {
  const bundle = createDemoAiCityBundle();
  const sim = createSimulation(
    bundle,
    { backgroundCars: 0, backgroundPedestrians: 0, byTechnology: {}, totalCars: 0, totalPedestrians: 0 },
    19,
  );
  // Advance simulation time past t=0, then request new background cars
  updateTraffic(sim, 0.05);
  reconcileAgents(sim, {
    backgroundCars: 8,
    backgroundPedestrians: 0,
    byTechnology: {},
    totalCars: 8,
    totalPedestrians: 0,
  });
  assertTrue(sim.cars.length > 0, 'Should spawn new cars');
  for (const car of sim.cars) {
    assertEqual(car.segmentIdx, 0, `Car ${car.id} should enter at segmentIdx 0, not mid-route`);
    assertEqual(car.segmentDist, 0, `Car ${car.id} should enter at segmentDist 0, not mid-road`);
  }
});

test('background cars avoid instant 180-degree U-turns at perimeter intersections', () => {
  const bundle = createDemoAiCityBundle();
  const route = findRoute(bundle.roadGraph, 'r_nw', 'r_ne', 'car');
  const lastSeg = route.segments[route.segments.length - 1];
  const sim = createSimulation(
    bundle,
    { backgroundCars: 0, backgroundPedestrians: 0, byTechnology: {}, totalCars: 0, totalPedestrians: 0 },
    31,
  );
  // Place 12 cars right at the end of r_nw -> r_ne and tick once so they choose their next route
  for (let i = 0; i < 12; i++) {
    sim.cars = [
      {
        id: `car_uturn_${i}`,
        isBackground: true,
        state: 'driving',
        route,
        segmentIdx: route.segments.length - 1,
        segmentDist: lastSeg.length - 0.05,
        x: lastSeg.endX,
        z: lastSeg.endZ,
        yaw: 0,
        speed: 12,
        reservationId: null,
        lotId: null,
        dwellRemaining: 0,
      },
    ];
    updateTraffic(sim, 0.05);
    const car = sim.cars[0];
    assertTrue(Boolean(car && car.route?.segments?.length > 0), 'Car should continue smoothly');
    const nextFirst = car.route.segments[0];
    assertTrue(
      nextFirst.toId !== lastSeg.fromId,
      `Car ${car.id} made an instant 180° U-turn back to ${lastSeg.fromId}`,
    );
  }
});

test('existing cars and pedestrians never teleport discontinuously across frames', () => {
  const bundle = createDemoAiCityBundle();
  const sim = createSimulation(
    bundle,
    { backgroundCars: 6, backgroundPedestrians: 12, byTechnology: {}, totalCars: 6, totalPedestrians: 12 },
    42,
  );
  for (let step = 0; step < 120; step++) {
    const prevCarPos = new Map(sim.cars.map((c) => [c.id, { x: c.x, z: c.z }]));
    const prevPedPos = new Map(sim.pedestrians.map((p) => [p.id, { x: p.x, z: p.z }]));
    updateTraffic(sim, 0.05);
    for (const c of sim.cars) {
      const prev = prevCarPos.get(c.id);
      if (!prev) continue;
      const dist = Math.hypot(c.x - prev.x, c.z - prev.z);
      assertTrue(dist < 6.5, `Car ${c.id} teleported ${dist.toFixed(2)}m in one 50ms tick`);
    }
    for (const p of sim.pedestrians) {
      const prev = prevPedPos.get(p.id);
      if (!prev) continue;
      const dist = Math.hypot(p.x - prev.x, p.z - prev.z);
      assertTrue(dist < 2.0, `Pedestrian ${p.id} teleported ${dist.toFixed(2)}m in one 50ms tick`);
    }
  }
});
