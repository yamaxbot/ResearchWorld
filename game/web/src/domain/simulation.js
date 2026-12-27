/**
 * Чистая локальная симуляция машин и пешеходов без зависимости от Three.js и DOM.
 * Соответствует createSimulation / spawnAgents / updateTraffic / reconcileAgents
 * из game/docs/functions.md §5.
 */

import { STOP_CENTER, occupiedJunctions, permittedSpeed, roundTurn } from './signals.js';
import { findRoute } from './routing.js';
import { createParkingState, reserveParkingSlot, releaseParkingSlot } from './parking.js';

export const MAX_DT = 0.05;
const CAR_SAFE_GAP = 8.0;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickRandom(rand, list) {
  if (!list || list.length === 0) return null;
  return list[Math.floor(rand() * list.length)];
}

function computeSegmentYaw(seg) {
  return Math.atan2(seg.endX - seg.startX, seg.endZ - seg.startZ);
}

/** Плавный поворот угла по кратчайшей дуге, чтобы машины и люди не «дёргались» на поворотах. */
function lerpAngle(current, target, alpha) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

/**
 * Подбирает продолжение маршрута машины без мгновенного разворота на 180° через встречную полосу.
 */
function pickNextCarRoute(sim, lastNodeId, prevFromId) {
  const entries = sim.bundle.roadGraph.entryNodeIds.filter((e) => e !== lastNodeId);
  if (entries.length === 0) return { ok: false };

  // Перемешиваем кандидатов детерминированным PRNG и выбираем первый маршрут без разворота на 180°
  const candidates = [...entries];
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(sim.rand() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  let fallback = null;
  for (const nextEnd of candidates) {
    const route = findRoute(sim.bundle.roadGraph, lastNodeId, nextEnd, 'car');
    if (!route.ok || route.segments.length === 0) continue;
    if (!prevFromId || route.segments[0].toId !== prevFromId) {
      return route;
    }
    if (!fallback) fallback = route;
  }
  return fallback || { ok: false };
}

/**
 * Подбирает следующую точку прогулки пешехода в пределах квартала или города,
 * чтобы люди естественно гуляли, а не ходили бесконечно туда-обратно между двумя точками.
 */
function pickNextPedestrianTarget(sim, currentNodeId, prevStartId) {
  const pedNodes = sim.bundle.pedestrianGraph.nodes;
  let pool = null;
  if (sim.bundle.mode === 'live' && sim.bundle.pedestrianAreas?.length && sim.rand() < 0.85) {
    const ownArea = sim.bundle.pedestrianAreas.find((a) => a.nodeIds.includes(currentNodeId));
    if (ownArea && ownArea.nodeIds.length > 2) {
      const idSet = new Set(ownArea.nodeIds);
      pool = pedNodes.filter((n) => idSet.has(n.id) && n.id !== currentNodeId);
    }
  }
  if (!pool || pool.length === 0) {
    pool = pedNodes.filter((n) => n.id !== currentNodeId && (n.kind === 'sidewalk' || n.kind === 'park'));
  }
  const preferred = pool.filter((n) => n.id !== prevStartId);
  const chosen = pickRandom(sim.rand, preferred.length ? preferred : pool);
  return chosen?.id || prevStartId;
}

function findLotForTechnology(bundle, techId) {
  const tech = bundle.technologies.find((t) => t.id === techId);
  if (!tech) return null;
  return bundle.parkingLots.find((l) => l.districtId === tech.districtId) || null;
}

function buildCarAgent(sim, techId, isBackground, startParked = false) {
  const id = `car_${sim.nextAgentSeq++}`;
  const modelIdx = Math.floor(sim.rand() * 9); // 0..8 (легковые/такси/фургоны; автобус реже)
  const schemeIdx = Math.floor(sim.rand() * 10);

  if (isBackground) {
    const entries = sim.bundle.roadGraph.entryNodeIds;
    const startNode = pickRandom(sim.rand, entries);
    const others = entries.filter((e) => e !== startNode);
    const endNode = pickRandom(sim.rand, others);
    const route = findRoute(sim.bundle.roadGraph, startNode, endNode, 'car');
    if (!route.ok || route.segments.length === 0) return null;

    // При старте города (simTime === 0) распределяем машины по дорогам, чтобы город сразу жил.
    // Во время работы (simTime > 0) новые машины въезжают строго с начала маршрута на границе города,
    // а не материализуются посреди дороги.
    const isInitialFill = sim.simTime === 0;
    const segIdx = isInitialFill ? Math.floor(sim.rand() * route.segments.length) : 0;
    const seg = route.segments[segIdx];
    const progress = sim.bundle.mode === 'live'
      ? 15 + (isInitialFill ? sim.rand() * (seg.length - 32) : 0)
      : isInitialFill ? sim.rand() * seg.length : 0;
    if (
      sim.cars.some((car) => {
        const current = car.route?.segments[car.segmentIdx];
        return current?.edgeId === seg.edgeId && Math.abs(car.segmentDist - progress) < CAR_SAFE_GAP;
      })
    ) {
      return null;
    }
    const t = seg.length > 0 ? progress / seg.length : 0;

    return {
      id,
      technologyId: null,
      isBackground: true,
      modelIdx,
      schemeIdx,
      state: 'driving',
      route,
      segmentIdx: segIdx,
      segmentDist: progress,
      x: seg.startX + (seg.endX - seg.startX) * t,
      z: seg.startZ + (seg.endZ - seg.startZ) * t,
      yaw: computeSegmentYaw(seg),
      speed: seg.speedLimit * 0.85,
      reservationId: null,
      lotId: null,
      dwellRemaining: 0,
    };
  }

  // Аналитическая машина, едущая к парковке своего района
  const primaryLot = findLotForTechnology(sim.bundle, techId);
  const candidateLots = primaryLot
    ? [primaryLot, ...sim.bundle.parkingLots.filter((l) => l.id !== primaryLot.id)]
    : sim.bundle.parkingLots;

  let reservation = null;
  let chosenLot = null;
  for (const lot of candidateLots) {
    const res = reserveParkingSlot(sim.parkingState, id, lot.id);
    if (res.ok) {
      reservation = res;
      chosenLot = lot;
      break;
    }
  }
  if (!reservation || !chosenLot) return null;

  if (startParked) {
    return {
      id,
      technologyId: techId,
      isBackground: false,
      modelIdx,
      schemeIdx,
      state: 'parked',
      route: null,
      segmentIdx: 0,
      segmentDist: 0,
      x: reservation.position.x,
      z: reservation.position.z,
      yaw: reservation.yaw,
      speed: 0,
      reservationId: reservation.reservationId,
      lotId: chosenLot.id,
      dwellRemaining: 6 + sim.rand() * 14,
    };
  }

  const startNode = pickRandom(sim.rand, sim.bundle.roadGraph.entryNodeIds);
  const route = findRoute(sim.bundle.roadGraph, startNode, chosenLot.roadEntryNodeId, 'car');
  if (!route.ok || route.segments.length === 0) {
    releaseParkingSlot(sim.parkingState, reservation.reservationId);
    return null;
  }

  const seg = route.segments[0];
  return {
    id,
    technologyId: techId,
    isBackground: false,
    modelIdx,
    schemeIdx,
    state: 'drivingToParking',
    route,
    segmentIdx: 0,
    segmentDist: 0,
    x: seg.startX,
    z: seg.startZ,
    yaw: computeSegmentYaw(seg),
    speed: seg.speedLimit * 0.8,
    reservationId: reservation.reservationId,
    lotId: chosenLot.id,
    dwellRemaining: 8 + sim.rand() * 12,
  };
}

function buildPedestrianAgent(sim, techId, isBackground) {
  const id = `ped_${sim.nextAgentSeq++}`;
  const modelIdx = Math.floor(sim.rand() * 10);
  const schemeIdx = Math.floor(sim.rand() * 10);

  const pedNodes = sim.bundle.pedestrianGraph.nodes;
  let startId = null;
  let endId = null;

  if (!isBackground && techId) {
    const tech = sim.bundle.technologies.find((t) => t.id === techId);
    const plot = tech && sim.bundle.plots.find((p) => p.id === tech.plotId);
    const lot = tech && sim.bundle.parkingLots.find((l) => l.districtId === tech.districtId);
    const parkNode = tech && `p_${tech.districtId}_park`;
    if (plot && lot) {
      const originPool = [lot.pedestrianExitNodeId, parkNode].filter(Boolean);
      const fromOrigin = sim.rand() < 0.55;
      startId = fromOrigin ? pickRandom(sim.rand, originPool) : plot.entranceNodeId;
      endId = fromOrigin ? plot.entranceNodeId : pickRandom(sim.rand, originPool);
    }
  }

  if (!startId || !endId || startId === endId) {
    const area =
      sim.bundle.mode === 'live' && sim.rand() < 0.9
        ? pickRandom(sim.rand, sim.bundle.pedestrianAreas)
        : null;
    const localIds = area ? new Set(area.nodeIds) : null;
    const sidewalkNodes = pedNodes.filter((n) =>
      localIds ? localIds.has(n.id) : n.kind === 'sidewalk' || n.kind === 'park',
    );
    startId = pickRandom(sim.rand, sidewalkNodes)?.id;
    const others = sidewalkNodes.filter((n) => n.id !== startId);
    endId = pickRandom(sim.rand, others)?.id;
  }

  const route = findRoute(sim.bundle.pedestrianGraph, startId, endId, 'pedestrian');
  if (!route.ok || route.segments.length === 0) return null;

  const isInitialFill = sim.simTime === 0;
  const segIdx = isInitialFill ? Math.floor(sim.rand() * route.segments.length) : 0;
  const seg = route.segments[segIdx];
  const progress = isInitialFill ? sim.rand() * seg.length : 0;
  const t = seg.length > 0 ? progress / seg.length : 0;

  return {
    id,
    technologyId: isBackground ? null : techId,
    isBackground,
    modelIdx,
    schemeIdx,
    state: 'walking',
    route,
    segmentIdx: segIdx,
    segmentDist: progress,
    x: seg.startX + (seg.endX - seg.startX) * t,
    z: seg.startZ + (seg.endZ - seg.startZ) * t,
    yaw: computeSegmentYaw(seg),
    speed: 1.35 + sim.rand() * 0.45,
    walkingLane: sim.bundle.mode === 'live' ? .35 + sim.rand() * .43 : 0,
    walkPhase: sim.rand() * Math.PI * 2,
    dwellRemaining: 0,
    startNodeId: startId,
    endNodeId: endId,
  };
}

export function spawnAgents(simulation, allocation) {
  const skipped = [];
  let spawnedCars = 0;
  let spawnedPedestrians = 0;

  // Фоновые машины
  const curBgCars = simulation.cars.filter((c) => c.isBackground).length;
  for (let i = curBgCars; i < (allocation.backgroundCars || 0); i++) {
    let car = null;
    for (let attempt = 0; attempt < (simulation.bundle.mode === 'live' ? 24 : 1) && !car; attempt++)
      car = buildCarAgent(simulation, null, true, false);
    if (car) {
      simulation.cars.push(car);
      spawnedCars++;
    } else {
      skipped.push({ type: 'car', reason: 'no_path' });
    }
  }

  // Аналитические машины по технологиям (часть сразу припаркована для наглядности)
  for (const [techId, counts] of Object.entries(allocation.byTechnology || {})) {
    const cur = simulation.cars.filter((c) => !c.isBackground && c.technologyId === techId).length;
    for (let i = cur; i < (counts.cars || 0); i++) {
      const startParked = simulation.simTime === 0 && simulation.rand() < 0.55;
      const car = buildCarAgent(simulation, techId, false, startParked);
      if (car) {
        simulation.cars.push(car);
        spawnedCars++;
      } else {
        skipped.push({ type: 'car', technologyId: techId, reason: 'parking_full' });
      }
    }
  }

  // Фоновые пешеходы
  const curBgPeds = simulation.pedestrians.filter((p) => p.isBackground).length;
  for (let i = curBgPeds; i < (allocation.backgroundPedestrians || 0); i++) {
    const ped = buildPedestrianAgent(simulation, null, true);
    if (ped) {
      simulation.pedestrians.push(ped);
      spawnedPedestrians++;
    } else {
      skipped.push({ type: 'pedestrian', reason: 'no_path' });
    }
  }

  // Аналитические пешеходы по технологиям
  for (const [techId, counts] of Object.entries(allocation.byTechnology || {})) {
    const cur = simulation.pedestrians.filter((p) => !p.isBackground && p.technologyId === techId).length;
    for (let i = cur; i < (counts.pedestrians || 0); i++) {
      const ped = buildPedestrianAgent(simulation, techId, false);
      if (ped) {
        simulation.pedestrians.push(ped);
        spawnedPedestrians++;
      } else {
        skipped.push({ type: 'pedestrian', technologyId: techId, reason: 'no_path' });
      }
    }
  }

  return { spawnedCars, spawnedPedestrians, skipped };
}

export function createSimulation(bundle, allocation, seed = 2026) {
  const simulation = {
    bundle,
    mapRevision: bundle.mapRevision,
    seed,
    rand: mulberry32(seed),
    parkingState: createParkingState(bundle.parkingLots),
    cars: [],
    pedestrians: [],
    allocation,
    simTime: 0,
    nextAgentSeq: 1,
  };
  spawnAgents(simulation, allocation);
  return simulation;
}

/**
 * Приводит количество агентов в соответствие с новым ActivityAllocation.
 * При удалении машин гарантированно освобождает их парковочные резервации.
 */
export function reconcileAgents(simulation, newAllocation) {
  simulation.allocation = newAllocation;

  // Подрезаем лишние фоновые машины
  let bgCarsCount = simulation.cars.filter((c) => c.isBackground).length;
  const targetBgCars = newAllocation.backgroundCars || 0;
  if (bgCarsCount > targetBgCars) {
    simulation.cars = simulation.cars.filter((c) => {
      if (c.isBackground && bgCarsCount > targetBgCars) {
        bgCarsCount--;
        return false;
      }
      return true;
    });
  }

  // Подрезаем лишние аналитические машины по каждой технологии с освобождением парковок
  const remainingByTech = {};
  for (const c of simulation.cars) {
    if (!c.isBackground && c.technologyId) {
      remainingByTech[c.technologyId] = (remainingByTech[c.technologyId] || 0) + 1;
    }
  }

  const keptCars = [];
  for (const car of simulation.cars) {
    if (car.isBackground) {
      keptCars.push(car);
      continue;
    }
    const target = newAllocation.byTechnology?.[car.technologyId]?.cars || 0;
    if ((remainingByTech[car.technologyId] || 0) > target) {
      remainingByTech[car.technologyId]--;
      if (car.reservationId) {
        releaseParkingSlot(simulation.parkingState, car.reservationId);
      }
      continue;
    }
    keptCars.push(car);
  }
  simulation.cars = keptCars;

  // Подрезаем лишних фоновых пешеходов
  let bgPedCount = simulation.pedestrians.filter((p) => p.isBackground).length;
  const targetBgPeds = newAllocation.backgroundPedestrians || 0;
  if (bgPedCount > targetBgPeds) {
    simulation.pedestrians = simulation.pedestrians.filter((p) => {
      if (p.isBackground && bgPedCount > targetBgPeds) {
        bgPedCount--;
        return false;
      }
      return true;
    });
  }

  // Подрезаем лишних аналитических пешеходов
  const pedByTech = {};
  for (const p of simulation.pedestrians) {
    if (!p.isBackground && p.technologyId) {
      pedByTech[p.technologyId] = (pedByTech[p.technologyId] || 0) + 1;
    }
  }
  simulation.pedestrians = simulation.pedestrians.filter((p) => {
    if (p.isBackground) return true;
    const target = newAllocation.byTechnology?.[p.technologyId]?.pedestrians || 0;
    if ((pedByTech[p.technologyId] || 0) > target) {
      pedByTech[p.technologyId]--;
      return false;
    }
    return true;
  });

  // Доспавниваем недостающих агентов
  spawnAgents(simulation, newAllocation);
}

function advanceAlongRoute(agent, dt, speedOverride = null) {
  const segments = agent.route?.segments;
  if (!segments || segments.length === 0) return true;

  let move = (speedOverride ?? agent.speed) * dt;
  while (move > 0 && agent.segmentIdx < segments.length) {
    const seg = segments[agent.segmentIdx];
    const rem = seg.length - agent.segmentDist;
    if (move < rem) {
      agent.segmentDist += move;
      move = 0;
    } else {
      move -= rem;
      agent.segmentIdx++;
      agent.segmentDist = 0;
    }
  }

  if (agent.segmentIdx >= segments.length) {
    const last = segments[segments.length - 1];
    agent.x = last.endX;
    agent.z = last.endZ;
    agent.yaw = computeSegmentYaw(last);
    return true; // маршрут завершён
  }

  const seg = segments[agent.segmentIdx];
  const t = seg.length > 0 ? agent.segmentDist / seg.length : 0;
  agent.x = seg.startX + (seg.endX - seg.startX) * t;
  agent.z = seg.startZ + (seg.endZ - seg.startZ) * t;
  if (agent.walkingLane && seg.length > 0) {
    // Stay to the right, tapering to the shared node at each turn.
    const offset = agent.walkingLane * Math.min(1, agent.segmentDist/2, (seg.length-agent.segmentDist)/2);
    agent.x -= (seg.endZ-seg.startZ) * offset / seg.length;
    agent.z += (seg.endX-seg.startX) * offset / seg.length;
  }
  const targetYaw = computeSegmentYaw(seg);
  agent.yaw = lerpAngle(agent.yaw, targetYaw, Math.min(1, dt * 10));
  return false;
}

/**
 * Шаг локальной симуляции с жёстким ограничением deltaSeconds <= MAX_DT (защита от скрытой вкладки).
 */
export function updateTraffic(simulation, rawDeltaSeconds) {
  if (!Number.isFinite(rawDeltaSeconds) || rawDeltaSeconds <= 0) return;
  const dt = Math.min(MAX_DT, rawDeltaSeconds);
  simulation.simTime += dt;

  // Карта активных машин по текущему ребру для простого соблюдения интервала
  const carsByEdge = new Map();
  for (const car of simulation.cars) {
    if (car.state === 'driving' || car.state === 'drivingToParking' || car.state === 'exiting') {
      const seg = car.route?.segments?.[car.segmentIdx];
      if (seg) {
        if (!carsByEdge.has(seg.edgeId)) carsByEdge.set(seg.edgeId, []);
        carsByEdge.get(seg.edgeId).push(car);
      }
    }
  }

  const occupied = simulation.bundle.mode === 'live' ? occupiedJunctions(simulation.cars) : null;
  const aliveCars = [];
  for (const car of simulation.cars) {
    if (car.state === 'parked') {
      car.speed = 0;
      car.dwellRemaining -= dt;
      if (car.dwellRemaining <= 0) {
        // Освобождаем парковку и строим маршрут на выезд
        const lot = simulation.bundle.parkingLots.find((l) => l.id === car.lotId);
        if (car.reservationId) {
          releaseParkingSlot(simulation.parkingState, car.reservationId);
          car.reservationId = null;
        }
        const exitNode = pickRandom(simulation.rand, simulation.bundle.roadGraph.entryNodeIds);
        const route = lot
          ? findRoute(simulation.bundle.roadGraph, lot.roadExitNodeId, exitNode, 'car')
          : { ok: false };
        if (route.ok && route.segments.length > 0) {
          car.state = 'exiting';
          car.route = route;
          car.segmentIdx = 0;
          car.segmentDist = 0;
          car.speed = route.segments[0].speedLimit * 0.85;
          aliveCars.push(car);
        }
      } else {
        aliveCars.push(car);
      }
      continue;
    }

    // Проверка дистанции до впереди идущей машины на том же сегменте
    const curSeg = car.route?.segments?.[car.segmentIdx];
    let effSpeed = curSeg ? curSeg.speedLimit * 0.85 : car.speed;
    if (curSeg && occupied && car.state === 'driving') {
      if (car.segmentIdx === car.route.segments.length - 1 && !car.continuation) {
        car.continuation = pickNextCarRoute(simulation, curSeg.toId, curSeg.fromId);
      }
      // When queues spill back, divert before the stop line instead of filling
      // a cycle of blocked exits. Only ambient cars have no fixed destination.
      if (car.segmentDist >= curSeg.length - 27 && car.segmentDist <= curSeg.length - STOP_CENTER) {
        const exit = car.route.segments[car.segmentIdx+1] || car.continuation?.segments[0];
        const load = edgeId => carsByEdge.get(edgeId)?.length || 0;
        if (exit && load(exit.edgeId) >= 10) {
          const graph = simulation.bundle.roadGraph;
          const options = graph.edges.filter(e => e.from===curSeg.toId && e.to!==curSeg.fromId);
          const cost = e => load(e.from+'->'+e.to);
          options.sort((a,b)=>cost(a)-cost(b));
          if (options.length && cost(options[0])+2 < load(exit.edgeId)) {
            car.route.segments.length = car.segmentIdx+1;
            car.continuation = findRoute(graph,curSeg.toId,options[0].to,'car');
          }
        }
      }
      effSpeed = permittedSpeed(car, curSeg, effSpeed, dt, occupied, carsByEdge);
    } else if (curSeg) {
      const peers = carsByEdge.get(curSeg.edgeId) || [];
      for (const other of peers) {
        if (other.id === car.id) continue;
        const ahead = other.segmentDist - car.segmentDist;
        if ((ahead > 0 && ahead < CAR_SAFE_GAP) || (ahead === 0 && other.id < car.id)) {
          effSpeed = Math.min(effSpeed, ahead < CAR_SAFE_GAP * 0.55 ? 0 : effSpeed * 0.35);
        }
      }
    }
    car.speed = effSpeed;

    const arrived = advanceAlongRoute(car, dt, effSpeed);
    if (!arrived) {
      if (occupied && car.state === 'driving') roundTurn(car);
      aliveCars.push(car);
      continue;
    }

    if (car.state === 'drivingToParking') {
      const res = car.reservationId ? simulation.parkingState.reservations[car.reservationId] : null;
      if (res) {
        car.state = 'parked';
        car.x = res.x;
        car.z = res.z;
        car.yaw = res.yaw;
        car.speed = 0;
        car.route = null;
        aliveCars.push(car);
      }
    } else if (car.state === 'driving') {
      // Фоновая машина продолжает движение по связному маршруту без мгновенного разворота на 180°
      const lastSeg = car.route.segments[car.route.segments.length - 1];
      const nextRoute = car.continuation || pickNextCarRoute(simulation, lastSeg.toId, lastSeg.fromId);
      car.previousEdge = lastSeg;
      car.continuation = null;
      if (nextRoute.ok && nextRoute.segments.length > 0) {
        car.route = nextRoute;
        car.segmentIdx = 0;
        car.segmentDist = 0;
        if (occupied) roundTurn(car);
        aliveCars.push(car);
      }
    }
    // Если state === 'exiting' и arrived — машина уехала с карты (removed)
  }
  simulation.cars = aliveCars;

  // Обновление пешеходов
  for (const ped of simulation.pedestrians) {
    if (ped.state === 'dwelling') {
      ped.dwellRemaining -= dt;
      if (ped.dwellRemaining <= 0) {
        // Выбираем новую естественную цель прогулки вместо бесконечного маятника между двумя точками
        const nextEndId = ped.isBackground
          ? pickNextPedestrianTarget(simulation, ped.endNodeId, ped.startNodeId)
          : ped.startNodeId;
        const nextRoute = findRoute(
          simulation.bundle.pedestrianGraph,
          ped.endNodeId,
          nextEndId,
          'pedestrian',
        );
        if (nextRoute.ok && nextRoute.segments.length > 0) {
          ped.startNodeId = ped.endNodeId;
          ped.endNodeId = nextEndId;
          ped.route = nextRoute;
          ped.segmentIdx = 0;
          ped.segmentDist = 0;
          ped.state = 'walking';
        }
      }
      continue;
    }

    ped.walkPhase += dt * ped.speed * 5.2;
    const arrived = advanceAlongRoute(ped, dt, ped.speed);
    if (arrived) {
      ped.state = 'dwelling';
      ped.dwellRemaining = 1.5 + simulation.rand() * 3.5;
    }
  }

  // Плавное восполнение уехавших машин через границы карты с интервалом (без вспышек спавна на каждом кадре)
  const targetTotalCars = simulation.allocation?.totalCars || 0;
  if (
    simulation.cars.length < targetTotalCars &&
    simulation.simTime - (simulation.lastRespawnAt || 0) >= 0.6
  ) {
    simulation.lastRespawnAt = simulation.simTime;
    const singleCarBudget = {
      ...simulation.allocation,
      backgroundCars: Math.min(
        simulation.allocation?.backgroundCars || 0,
        simulation.cars.filter((c) => c.isBackground).length + 1,
      ),
    };
    spawnAgents(simulation, singleCarBudget);
  }
}
