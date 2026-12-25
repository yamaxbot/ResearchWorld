/** Stable square spiral: new plots expand the city without moving old plots. */
export function slotPosition(slot) {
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
  return { x: x * 38, z: z * 38 };
}

export function createLiveCityBundle(raw) {
  const colors = ['#38bdf8', '#818cf8', '#34d399', '#f59e0b', '#f472b6', '#22d3ee'];
  const districts = new Map();
  const manifest = { neutralAssetId: 'buildings/building_08', neutralSchemeIdx: 4, byTechnology: {} };
  const plots = [];
  const technologies = raw.technologies.map((t, i) => {
    const position = slotPosition(t.slot);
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
      tiers: ['buildings/building_08', 'buildings/building_21', 'buildings/building_45'],
      schemeIdx: Number(t.id.replace(/\D/g, '')) % 8,
    };
    manifest.byTechnology[t.id] = assetFamily;
    plots.push({
      id: `plot_${t.id}`,
      districtId,
      position,
      yaw: 0,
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
  const extent = Math.max(
    76,
    ...plots.map((p) => Math.max(Math.abs(p.position.x), Math.abs(p.position.z)) + 38),
  );
  const half = Math.ceil(extent / 38);
  const roadNodes = [],
    pedNodes = [],
    roadEdges = [],
    pedEdges = [];
  const link = (edges, a, b, speed) => {
    edges.push({ from: a, to: b, speedLimit: speed, laneOffset: speed > 2 ? 2 : 0 });
    edges.push({ from: b, to: a, speedLimit: speed, laneOffset: speed > 2 ? 2 : 0 });
  };
  for (let x = -half; x <= half; x++)
    for (let z = -half; z <= half; z++) {
      const id = `r_${x}_${z}`;
      roadNodes.push({ id, x: x * 38 + 19, z: z * 38 + 19, kind: 'intersection' });
      pedNodes.push({ id: 'p' + id, x: x * 38 + 14, z: z * 38 + 14, kind: 'sidewalk' });
      if (x > -half) {
        link(roadEdges, id, `r_${x - 1}_${z}`, 10);
        link(pedEdges, 'p' + id, `pr_${x - 1}_${z}`, 1.5);
      }
      if (z > -half) {
        link(roadEdges, id, `r_${x}_${z - 1}`, 10);
        link(pedEdges, 'p' + id, `pr_${x}_${z - 1}`, 1.5);
      }
    }
  for (const plot of plots) {
    const x = Math.round(plot.position.x / 38),
      z = Math.round(plot.position.z / 38);
    pedNodes.push({
      id: plot.entranceNodeId,
      x: plot.position.x + 10,
      z: plot.position.z + 13,
      kind: 'entrance',
    });
    link(pedEdges, plot.entranceNodeId, `pr_${x}_${z}`, 1.5);
  }
  return {
    ...raw,
    sourceMode: raw.mode,
    mode: 'live',
    isSynthetic: false,
    assetManifest: manifest,
    plots,
    technologies,
    districts: [...districts.values()],
    parkingLots: [],
    parks: [],
    extent: extent + 24,
    bounds: { minX: -extent - 30, maxX: extent + 30, minZ: -extent - 30, maxZ: extent + 30 },
    startCamera: {
      position: { x: extent * 1.25, y: extent * 1.1, z: extent * 1.25 },
      target: { x: 0, y: 10, z: 0 },
    },
    roadGraph: {
      version: 'live-grid-v1',
      nodes: roadNodes,
      edges: roadEdges,
      entryNodeIds: [
        roadNodes[0].id,
        roadNodes[roadNodes.length - 1].id,
        `r_${-half}_${half}`,
        `r_${half}_${-half}`,
      ],
    },
    pedestrianGraph: { nodes: pedNodes, edges: pedEdges },
  };
}
