/**
 * Локальное состояние и бронирование парковочных мест.
 * Соответствует reserveParkingSlot / releaseParkingSlot из game/docs/functions.md §5.
 */

export function createParkingState(parkingLots) {
  const lots = {};
  for (const lot of parkingLots || []) {
    lots[lot.id] = {
      id: lot.id,
      name: lot.name,
      districtId: lot.districtId,
      capacity: lot.slots.length,
      slots: lot.slots.map((s) => ({
        ...s,
        reservedBy: null,
        reservationId: null,
      })),
    };
  }
  return {
    lots,
    reservations: {},
    agentReservations: {},
    nextReservationSeq: 1,
  };
}

/**
 * Резервирует свободное место на парковке.
 * Один агент может иметь не более одной активной резервации; слот никогда не делится.
 */
export function reserveParkingSlot(parkingState, agentId, lotId) {
  const lot = parkingState?.lots?.[lotId];
  if (!lot) {
    return { ok: false, code: 'lot_not_found' };
  }

  // Если у агента уже есть активная резервация, возвращаем её (не создаём дубликат)
  const existingId = parkingState.agentReservations[agentId];
  if (existingId && parkingState.reservations[existingId]) {
    const existing = parkingState.reservations[existingId];
    return {
      ok: true,
      reservationId: existingId,
      lotId: existing.lotId,
      slotId: existing.slotId,
      position: { x: existing.x, z: existing.z },
      yaw: existing.yaw,
    };
  }

  const freeSlot = lot.slots.find((s) => s.reservedBy === null);
  if (!freeSlot) {
    return { ok: false, code: 'parking_full' };
  }

  const reservationId = `res_${parkingState.nextReservationSeq++}`;
  freeSlot.reservedBy = agentId;
  freeSlot.reservationId = reservationId;

  parkingState.reservations[reservationId] = {
    reservationId,
    agentId,
    lotId,
    slotId: freeSlot.slotId,
    x: freeSlot.x,
    z: freeSlot.z,
    yaw: freeSlot.yaw,
  };
  parkingState.agentReservations[agentId] = reservationId;

  return {
    ok: true,
    reservationId,
    lotId,
    slotId: freeSlot.slotId,
    position: { x: freeSlot.x, z: freeSlot.z },
    yaw: freeSlot.yaw,
  };
}

/**
 * Идемпотентно освобождает парковочное место.
 */
export function releaseParkingSlot(parkingState, reservationId) {
  if (!parkingState || !reservationId) {
    return { ok: true, released: false };
  }

  const record = parkingState.reservations[reservationId];
  if (!record) {
    return { ok: true, released: false };
  }

  const lot = parkingState.lots[record.lotId];
  if (lot) {
    const slot = lot.slots.find((s) => s.slotId === record.slotId);
    if (slot && slot.reservationId === reservationId) {
      slot.reservedBy = null;
      slot.reservationId = null;
    }
  }

  if (parkingState.agentReservations[record.agentId] === reservationId) {
    delete parkingState.agentReservations[record.agentId];
  }
  delete parkingState.reservations[reservationId];

  return { ok: true, released: true };
}

export function getParkingSummary(parkingState) {
  const result = {};
  for (const [lotId, lot] of Object.entries(parkingState.lots)) {
    const occupied = lot.slots.filter((s) => s.reservedBy !== null).length;
    result[lotId] = {
      lotId,
      name: lot.name,
      districtId: lot.districtId,
      occupied,
      capacity: lot.capacity,
      occupancyRatio: lot.capacity > 0 ? Number((occupied / lot.capacity).toFixed(2)) : 0,
    };
  }
  return result;
}
