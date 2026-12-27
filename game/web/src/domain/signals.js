// Road space is measured in metres, time in simulation seconds.
export const STOP_CENTER = 13;

export const axisOf = seg => seg.startX === seg.endX ? 'z' : 'x';

// Let one vehicle at a time clear an uncontrolled junction.
export function occupiedJunctions(cars) {
  const occupied = new Set();
  for (const car of cars) {
    const edge = car.route?.segments[car.segmentIdx];
    if (!edge) continue;
    if (car.segmentDist < 9) occupied.add(edge.fromId);
    if (edge.length - car.segmentDist < STOP_CENTER) occupied.add(edge.toId);
  }
  return occupied;
}

export function permittedSpeed(car, seg, speed, dt, occupied, lanes) {
  const distance = seg.length - STOP_CENTER - car.segmentDist;
  let clearance = Infinity;
  for (const peer of lanes.get(seg.edgeId) || []) {
    if (peer === car || peer.route?.segments[peer.segmentIdx]?.edgeId !== seg.edgeId) continue;
    const gap = peer.segmentDist - car.segmentDist;
    if (gap > 0 || (gap === 0 && peer.id < car.id)) clearance = Math.min(clearance, gap - 7.5);
  }
  const exit = car.route.segments[car.segmentIdx + 1] || car.continuation?.segments[0];
  if (distance >= 0) {
    const blocked = occupied.has(seg.toId) ||
      lanes.get(exit?.edgeId)?.some(peer => peer.segmentDist < 24);
    if (blocked) clearance = Math.min(clearance, distance);
  }
  clearance = Math.max(0, clearance);
  const next = Math.min(speed, car.speed + 3.6 * dt, Math.sqrt(9 * clearance), clearance / dt);
  if (distance >= 0 && next * dt > distance) occupied.add(seg.toId);
  return next;
}

// Replace the discontinuity between two offset lanes with a quadratic turn.
export function roundTurn(car) {
  const seg = car.route.segments[car.segmentIdx];
  const entering = car.segmentDist > seg.length - 7;
  if (!entering && car.segmentDist >= 7) return;
  const a = entering ? seg : car.route.segments[car.segmentIdx - 1] || car.previousEdge;
  const b = entering ? car.route.segments[car.segmentIdx + 1] || car.continuation?.segments[0] : seg;
  if (!a || !b || axisOf(a) === axisOf(b)) return;
  const t = (7 + car.segmentDist - (entering ? seg.length : 0)) / 14;
  function point(axis) {
    const p = a['end'+axis] - 7 * (a['end'+axis] - a['start'+axis]) / a.length;
    const q = b['start'+axis] + 7 * (b['end'+axis] - b['start'+axis]) / b.length;
    const c = a['start'+axis] === a['end'+axis] ? a['end'+axis] : b['start'+axis];
    car[axis.toLowerCase()] = p*(1-t)**2 + 2*c*t*(1-t) + q*t*t;
    return (c-p)*(1-t) + (q-c)*t;
  }
  car.yaw = Math.atan2(point('X'), point('Z'));
}
