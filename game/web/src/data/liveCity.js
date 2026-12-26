import { createNatureBeltPlan } from './natureBelt.js';

export const BLOCK_PITCH = 156;
const HOME_OFFSETS = [
  [-40, -40],
  [0, -40],
  [40, -40],
  [40, 0],
  [40, 40],
  [0, 40],
  [-40, 40],
  [-40, 0],
];

/** Stable neighborhoods: eight homes around a shared courtyard, streets around the whole block. */
function spiralCell(slot) {
  if (slot === 0) return { x: 0, z: 0 };
  const k = Math.ceil((Math.sqrt(slot + 1) - 1) / 2);
  const side = 2 * k;
  const offset = (2 * k + 1) ** 2 - 1 - slot;
  let x, z;
  if (offset < side) {
    x = k - offset;
    z = -k;
  } else if (offset < side * 2) {
    x = -k;
    z = -k + offset - side;
  } else if (offset < side * 3) {
    x = -k + offset - side * 2;
    z = k;
  } else {
    x = k;
    z = k - offset + side * 3;
  }
  return { x, z };
}

export function slotPosition(slot) {
  const cell = spiralCell(Math.floor(slot / HOME_OFFSETS.length));
  const offset = HOME_OFFSETS[slot % HOME_OFFSETS.length];
  return { x: cell.x * BLOCK_PITCH + offset[0], z: cell.z * BLOCK_PITCH + offset[1] };
}

function buildNeighborhoods(plots) {
  const occupied = new Map();
  for (const plot of plots) {
    const index = Math.floor(plot.slot / HOME_OFFSETS.length);
    const cell = spiralCell(index),
      key = `${cell.x}:${cell.z}`;
    if (!occupied.has(key))
      occupied.set(key, {
        id: `block_${index}`,
        column: cell.x,
        row: cell.z,
        center: { x: cell.x * BLOCK_PITCH, z: cell.z * BLOCK_PITCH },
        plotIds: [],
      });
    occupied.get(key).plotIds.push(plot.id);
  }
  const values = [...occupied.values()];
  const minCol = values.length ? Math.min(...values.map((b) => b.column)) : 0;
  const maxCol = values.length ? Math.max(...values.map((b) => b.column)) : 0;
  const minRow = values.length ? Math.min(...values.map((b) => b.row)) : 0;
  const maxRow = values.length ? Math.max(...values.map((b) => b.row)) : 0;
  const blocks = [];
  for (let col = minCol; col <= maxCol; col++)
    for (let row = minRow; row <= maxRow; row++) {
      const key = `${col}:${row}`;
      blocks.push(
        occupied.get(key) || {
          id: `park_${col}_${row}`,
          column: col,
          row,
          center: { x: col * BLOCK_PITCH, z: row * BLOCK_PITCH },
          plotIds: [],
        },
      );
    }
  const roadNodes = [],
    roadEdges = [],
    pedNodes = [],
    pedEdges = [],
    areas = [],
    crosswalks = [];
  function link(edges, a, b, speed = 1.5) {
    edges.push({ from: a, to: b, speedLimit: speed, laneOffset: speed > 2 ? 2.8 : 0 });
    edges.push({ from: b, to: a, speedLimit: speed, laneOffset: speed > 2 ? 2.8 : 0 });
  }
  const entries = [];
  for (let col = minCol; col <= maxCol + 1; col++)
    for (let row = minRow; row <= maxRow + 1; row++) {
      const id = `r_${col}_${row}`;
      roadNodes.push({
        id,
        x: col * BLOCK_PITCH - BLOCK_PITCH / 2,
        z: row * BLOCK_PITCH - BLOCK_PITCH / 2,
        kind: 'intersection',
      });
      if (col > minCol) link(roadEdges, id, `r_${col - 1}_${row}`, 11);
      if (row > minRow) link(roadEdges, id, `r_${col}_${row - 1}`, 11);
      if (col === minCol || col === maxCol + 1 || row === minRow || row === maxRow + 1) entries.push(id);
    }
  const perimeter = [
    [-64, -64],
    [-20, -64],
    [0, -64],
    [20, -64],
    [64, -64],
    [64, -20],
    [64, 0],
    [64, 20],
    [64, 64],
    [20, 64],
    [0, 64],
    [-20, 64],
    [-64, 64],
    [-64, 20],
    [-64, 0],
    [-64, -20],
  ];
  const byCell = new Map(blocks.map((b) => [`${b.column}:${b.row}`, b]));
  const plotById = new Map(plots.map((p) => [p.id, p]));
  for (const block of blocks) {
    const area = [];
    const add = (id, x, z, kind = 'sidewalk') => {
      pedNodes.push({ id, x: block.center.x + x, z: block.center.z + z, kind });
      area.push(id);
      return id;
    };
    const walk = perimeter.map(([x, z], i) => add(`p_${block.id}_w${i}`, x, z));
    for (let i = 0; i < walk.length; i++) link(pedEdges, walk[i], walk[(i + 1) % walk.length]);
    const hub = add(`p_${block.id}_hub`, 0, 0, 'park');
    // A continuous square promenade. Split each side at the access lanes
    // so people can reach an entrance without cutting through planted beds.
    const corners = new Map(), gates = new Map(), taps = new Map();
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const key = sx + ':' + sz;
        const corner = add('corner_' + block.id + key, sx * 20, sz * 20, 'park');
        corners.set(key, corner);
        link(pedEdges, hub, corner);
        const vertical = sz < 0 ? (sx < 0 ? 1 : 3) : sx < 0 ? 11 : 9;
        const horizontal = sx < 0 ? (sz < 0 ? 15 : 13) : sz < 0 ? 5 : 7;
        link(pedEdges, corner, walk[vertical]);
        const tap = add('tap_' + block.id + key, sx * 40, sz * 20);
        taps.set(key, tap);
        link(pedEdges, corner, tap);
        link(pedEdges, tap, walk[horizontal]);
      }
    }
    for (const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const key = x + ':' + z;
      const gate = add('gate_' + block.id + key, x * 20, z * 20, 'park');
      gates.set(key,gate);
      link(pedEdges,hub,gate);
      for (const sign of [-1,1]) {
        link(pedEdges,gate,corners.get((x || sign) + ':' + (z || sign)));
      }
    }
    for (const plotId of block.plotIds) {
      const plot = plotById.get(plotId);
      const dx = Math.sign(plot.position.x - block.center.x);
      const dz = Math.sign(plot.position.z - block.center.z);
      const key = dx + ':' + dz;
      add(plot.entranceNodeId, dx * (dz ? 40 : 26), dz * 26, 'entrance');
      link(pedEdges, plot.entranceNodeId, (dx && dz ? taps : gates).get(key));
    }
    const east = byCell.get(`${block.column + 1}:${block.row}`),
      south = byCell.get(`${block.column}:${block.row + 1}`);
    if (east) {
      link(pedEdges, walk[6], `p_${east.id}_w14`);
      crosswalks.push({ x: block.center.x + 78, z: block.center.z, axis: 'x' });
    }
    if (south) {
      link(pedEdges, walk[10], `p_${south.id}_w2`);
      crosswalks.push({ x: block.center.x, z: block.center.z + 78, axis: 'z' });
    }
    areas.push({ id: block.id, nodeIds: area });
  }
  const bounds = {
    minX: minCol * BLOCK_PITCH - 108,
    maxX: maxCol * BLOCK_PITCH + 108,
    minZ: minRow * BLOCK_PITCH - 108,
    maxZ: maxRow * BLOCK_PITCH + 108,
  };
  return { blocks, roadNodes, roadEdges, pedNodes, pedEdges, areas, crosswalks, entries, bounds };
}

export function createLiveCityBundle(raw) {
  const colors = ['#38bdf8', '#818cf8', '#34d399', '#f59e0b', '#f472b6', '#22d3ee'];
  const districts = new Map();
  const manifest = { neutralAssetId: 'buildings/building_08', neutralSchemeIdx: 4, byTechnology: {} };
  const plots = [];
  const seed = [...String(raw.directionId || raw.cityId) + raw.mode]
    .reduce((n,c) => (Math.imul(n,31) + c.charCodeAt(0)) >>> 0, 0);
  const technologies = raw.technologies.map((t, i) => {
    const position = slotPosition(t.slot);
    const [localX, localZ] = HOME_OFFSETS[t.slot % HOME_OFFSETS.length];
    const yaw = localZ ? (localZ < 0 ? 0 : Math.PI) : localX < 0 ? Math.PI / 2 : -Math.PI / 2;
    const districtId = t.districtId || 'research';
    if (!districts.has(districtId)) {
      districts.set(districtId, {
        id: districtId,
        name: t.districtName || 'Исследования',
        shortName: t.districtName || 'Исследования',
        accentColor: colors[districts.size % colors.length],
        labelPos: { ...position },
        cameraTarget: { ...position, y: 8 },
      });
    }
    const assetFamily = {
      tiers: [[1,15],[16,15],[31,20]].map(([base,size]) => {
        const index = base + (seed + t.slot * 7) % size;
        return 'buildings/building_' + String(index).padStart(2,'0');
      }),
      schemeIdx: Number(t.id.replace(/\D/g, '')) % 8,
    };
    manifest.byTechnology[t.id] = assetFamily;
    plots.push({
      id: `plot_${t.id}`,
      districtId,
      position,
      slot: t.slot,
      yaw,
      buildableEnvelope: { maxWidth: 27, maxDepth: 27, maxHeight: 90 },
      entranceNodeId: `ent_${t.id}`,
    });
    return {
      ...t,
      districtId,
      plotId: `plot_${t.id}`,
      lifecycle: 'active',
      assetFamily,
      metrics: {
        popularity: t.score / 100,
        interest: t.score / 100,
        spread: null,
        maturity: null,
        pace: null,
        dynamics: t.analytics.growth > 0.1 ? 'growth' : t.analytics.growth < -0.1 ? 'decline' : 'stable',
      },
      narrative: {
        overview:
          t.description ||
          'Русское описание ещё не подготовлено. Ниже доступны исходная тема и публикации OpenAlex.',
        tasks: t.originalName,
        applications: [],
        limitations: [],
        sources: [],
        relatedIds: [],
      },
    };
  });
  const network = buildNeighborhoods(plots);
  const { bounds } = network;
  const center = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
  const extent = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 0.58;
  const natureBelt = createNatureBeltPlan(bounds, raw.directionId || raw.cityId || raw.id);
  return {
    ...raw,
    sourceMode: raw.mode,
    mode: 'live',
    mapRevision: 'live-neighborhoods-v2',
    isSynthetic: false,
    assetManifest: manifest,
    plots,
    technologies,
    districts: [...districts.values()],
    parkingLots: [],
    parks: [],
    blocks: network.blocks,
    crosswalks: network.crosswalks,
    pedestrianAreas: network.areas,
    extent,
    mapCenter: center,
    bounds,
    natureBelt,
    explorationBounds: natureBelt.outerBounds,
    startCamera: {
      position: { x: center.x + extent * .79, y: extent * 1.45, z: center.z + extent * 1.31 },
      target: { x: center.x, y: 10, z: center.z },
    },
    roadGraph: {
      version: 'live-neighborhoods-v2',
      nodes: network.roadNodes,
      edges: network.roadEdges,
      entryNodeIds: network.entries,
    },
    pedestrianGraph: { version: 'live-courtyards-v2', nodes: network.pedNodes, edges: network.pedEdges },
  };
}
