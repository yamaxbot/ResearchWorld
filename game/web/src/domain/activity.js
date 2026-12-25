/**
 * Чистая доменная логика целевой активности, бюджета видимых агентов и спроса парковок
 * (соответствует game/docs/functions.md §5 и game/docs/world-logic.md §7).
 */

const DEFAULT_ACTIVITY_RULES = {
  version: 'demo-activity-rules-v1',
};

/** Decorative live-city population is independent of scientific scores and works without parking lots. */
export function buildLiveActivityAllocation(bundle) {
  const homes = bundle.technologies.length;
  const occupied = (bundle.blocks || []).filter((block) => block.plotIds.length > 0).length;
  // Небольшие пользовательские города (1–7 зданий, 1 квартал) получают соразмерный трафик без заторов
  const cars = !homes
    ? 0
    : homes < 8
      ? Math.min(48, Math.max(10, homes * 6))
      : Math.min(220, 64 + occupied * 12);
  const pedestrians = !homes
    ? 0
    : homes < 8
      ? Math.min(220, Math.max(24, homes * 26))
      : Math.min(1100, 260 + homes * 8);
  return {
    backgroundCars: cars,
    backgroundPedestrians: pedestrians,
    byTechnology: {},
    totalCars: cars,
    totalPedestrians: pedestrians,
  };
}

/**
 * Вычисляет аналитические цели активности вокруг здания независимо от FPS и вместимости парковок.
 */
export function deriveInterestActivity(metrics, activityRules = DEFAULT_ACTIVITY_RULES) {
  const version = activityRules?.version || DEFAULT_ACTIVITY_RULES.version;

  if (metrics.interest === null || metrics.interest === undefined) {
    return {
      technologyId: metrics.technologyId,
      interest: null,
      targetPedestrianDensity: 0,
      targetCarRate: 0,
      targetParkingOccupancy: 0,
      quality: 'no_data',
      rulesVersion: version,
    };
  }

  const raw = metrics.interest;
  const clamped = Math.min(1.0, Math.max(0.0, raw));

  return {
    technologyId: metrics.technologyId,
    interest: clamped,
    rawInterest: raw,
    targetPedestrianDensity: Number((0.15 + clamped * 0.85).toFixed(3)),
    targetCarRate: Number((0.1 + clamped * 0.9).toFixed(3)),
    targetParkingOccupancy: Number((0.15 + clamped * 0.85).toFixed(3)),
    quality: 'measured',
    rulesVersion: version,
  };
}

/**
 * Распределяет общий бюджет видимых агентов:
 * сначала выделяет фиксированный фон, остаток распределяет пропорционально известным целям
 * с детерминированным округлением (метод наибольших остатков).
 * Технологии с quality === 'no_data' получают 0 аналитических агентов.
 */
export function allocateActivityBudget(targets, budget) {
  const maxCars = Math.max(0, Math.floor(budget.maxCars ?? 24));
  const maxPedestrians = Math.max(0, Math.floor(budget.maxPedestrians ?? 48));
  const backgroundCars = Math.min(maxCars, Math.max(0, Math.floor(budget.backgroundCars ?? 4)));
  const backgroundPedestrians = Math.min(
    maxPedestrians,
    Math.max(0, Math.floor(budget.backgroundPedestrians ?? 6)),
  );

  const availCars = maxCars - backgroundCars;
  const availPeds = maxPedestrians - backgroundPedestrians;

  const sorted = [...targets].sort((a, b) => a.technologyId.localeCompare(b.technologyId));
  const measured = sorted.filter((t) => t.quality === 'measured' && (t.interest ?? 0) > 0);

  const byTechnology = {};
  for (const t of sorted) {
    byTechnology[t.technologyId] = { cars: 0, pedestrians: 0, quality: t.quality };
  }

  const distribute = (pool, weightKey, field) => {
    if (pool <= 0 || measured.length === 0) return 0;
    const totalWeight = measured.reduce((sum, t) => sum + (t[weightKey] || 0), 0);
    if (totalWeight <= 0) return 0;

    // Масштабируем общий объём пропорционально среднему интересу, чтобы при низком интересе
    // в городе реально становилось заметно меньше машин и людей
    const avgInterest = measured.reduce((s, t) => s + t.interest, 0) / measured.length;
    const activePool = Math.min(pool, Math.max(0, Math.round(pool * Math.min(1, 0.25 + avgInterest * 0.85))));

    const exact = measured.map((t) => {
      const share = (activePool * (t[weightKey] || 0)) / totalWeight;
      return { id: t.technologyId, floor: Math.floor(share), rem: share - Math.floor(share) };
    });

    let used = 0;
    for (const item of exact) {
      byTechnology[item.id][field] = item.floor;
      used += item.floor;
    }

    const leftover = activePool - used;
    exact.sort((a, b) => b.rem - a.rem || a.id.localeCompare(b.id));
    for (let i = 0; i < leftover && i < exact.length; i++) {
      byTechnology[exact[i].id][field] += 1;
      used += 1;
    }
    return used;
  };

  const assignedCars = distribute(availCars, 'targetCarRate', 'cars');
  const assignedPeds = distribute(availPeds, 'targetPedestrianDensity', 'pedestrians');

  return {
    backgroundCars,
    backgroundPedestrians,
    byTechnology,
    totalCars: backgroundCars + assignedCars,
    totalPedestrians: backgroundPedestrians + assignedPeds,
  };
}

/**
 * Рассчитывает целевую занятость общей парковки по весам обслуживания зданий (без двойного подсчёта).
 */
export function deriveParkingDemand(targetsByTechId, serviceWeights, capacity) {
  const cap = Math.max(0, Math.floor(capacity ?? 0));
  let weightedSum = 0;
  let weightTotal = 0;
  let rawWeightedInterest = 0;

  for (const [techId, weight] of Object.entries(serviceWeights || {})) {
    if (weight <= 0) continue;
    const target = targetsByTechId?.[techId];
    if (!target || target.quality !== 'measured') continue;
    weightedSum += target.targetParkingOccupancy * weight;
    rawWeightedInterest += (target.rawInterest ?? target.interest ?? 0) * weight;
    weightTotal += weight;
  }

  if (weightTotal <= 0 || cap === 0) {
    return { targetOccupancy: 0, occupiedSlotsTarget: 0, overflow: false };
  }

  const avgOccupancy = weightedSum / weightTotal;
  const avgRaw = rawWeightedInterest / weightTotal;
  const overflow = avgRaw > 1.0;
  const targetOccupancy = Math.min(1.0, Math.max(0.0, Number(avgOccupancy.toFixed(3))));
  const occupiedSlotsTarget = Math.min(cap, Math.round(targetOccupancy * cap));

  return {
    targetOccupancy,
    occupiedSlotsTarget,
    overflow,
  };
}
