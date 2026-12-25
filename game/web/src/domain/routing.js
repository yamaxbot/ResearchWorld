/**
 * Поиск маршрута по направленному графу дорог (RoadGraph) и пешеходному графу (PedestrianGraph).
 * Соответствует findRoute из game/docs/functions.md §5.
 */

export function findRoute(graph, startNodeId, endNodeId, agentType = 'car') {
  const graphVersion = graph?.version || 'unknown';
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    return { ok: false, code: 'no_path', segments: [], totalLength: 0, graphVersion };
  }

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  if (!nodeMap.has(startNodeId) || !nodeMap.has(endNodeId)) {
    return { ok: false, code: 'no_path', segments: [], totalLength: 0, graphVersion };
  }

  if (startNodeId === endNodeId) {
    const n = nodeMap.get(startNodeId);
    return {
      ok: true,
      segments: [
        {
          edgeId: `${startNodeId}->${endNodeId}`,
          fromId: startNodeId,
          toId: endNodeId,
          startX: n.x,
          startZ: n.z,
          endX: n.x,
          endZ: n.z,
          length: 0,
          speedLimit: agentType === 'car' ? 10 : 1.6,
        },
      ],
      totalLength: 0,
      graphVersion,
    };
  }

  // Список смежности
  const adj = new Map();
  for (const edge of graph.edges) {
    if (!adj.has(edge.from)) adj.set(edge.from, []);
    adj.get(edge.from).push(edge);
  }

  // Дейкстра по евклидовой длине сегментов
  const dist = new Map([[startNodeId, 0]]);
  const prev = new Map();
  const visited = new Set();

  while (true) {
    let current = null;
    let bestD = Infinity;
    for (const [id, d] of dist.entries()) {
      if (!visited.has(id) && d < bestD) {
        bestD = d;
        current = id;
      }
    }
    if (current === null) break;
    if (current === endNodeId) break;
    visited.add(current);

    const curNode = nodeMap.get(current);
    const neighbors = adj.get(current) || [];
    for (const edge of neighbors) {
      if (visited.has(edge.to)) continue;
      const nextNode = nodeMap.get(edge.to);
      if (!nextNode) continue;
      const segLen = Math.hypot(nextNode.x - curNode.x, nextNode.z - curNode.z);
      const nd = bestD + segLen;
      if (nd < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, nd);
        prev.set(edge.to, { from: current, edge, segLen });
      }
    }
  }

  if (!prev.has(endNodeId)) {
    return { ok: false, code: 'no_path', segments: [], totalLength: 0, graphVersion };
  }

  // Восстановление пути
  const rawSteps = [];
  let cursor = endNodeId;
  while (cursor !== startNodeId) {
    const step = prev.get(cursor);
    rawSteps.push({ ...step, to: cursor });
    cursor = step.from;
  }
  rawSteps.reverse();

  let totalLength = 0;
  const segments = rawSteps.map((step) => {
    const a = nodeMap.get(step.from);
    const b = nodeMap.get(step.to);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    // Правостороннее смещение полосы для машин: вектор вправо от направления (dx, dz) в XZ — это (-dz/len, dx/len)
    const offset = agentType === 'car' ? step.edge.laneOffset || 0 : 0;
    const ox = (-dz / len) * offset;
    const oz = (dx / len) * offset;

    totalLength += step.segLen;
    return {
      edgeId: `${step.from}->${step.to}`,
      fromId: step.from,
      toId: step.to,
      startX: a.x + ox,
      startZ: a.z + oz,
      endX: b.x + ox,
      endZ: b.z + oz,
      length: step.segLen,
      speedLimit: step.edge.speedLimit || (agentType === 'car' ? 10 : 1.6),
    };
  });

  return {
    ok: true,
    segments,
    totalLength: Number(totalLength.toFixed(2)),
    graphVersion,
  };
}
