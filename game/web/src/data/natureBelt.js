/** Stable scenery outside the analytical city; never occupies a technology plot. */
export function createNatureBeltPlan(bounds, seed = 'researchworld') {
  let state = 2166136261;
  for (const char of String(seed)) state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const width = bounds.maxX - bounds.minX,
    depth = bounds.maxZ - bounds.minZ;
  const cx = (bounds.minX + bounds.maxX) / 2,
    cz = (bounds.minZ + bounds.maxZ) / 2;
  const beltWidth = Math.min(420, Math.max(240, Math.max(width, depth) * 0.5));
  const outerBounds = {
    minX: bounds.minX - beltWidth,
    maxX: bounds.maxX + beltWidth,
    minZ: bounds.minZ - beltWidth,
    maxZ: bounds.maxZ + beltWidth,
  };
  const fields = [];
  for (const side of ['north', 'south', 'east', 'west']) {
    const horizontal = side === 'north' || side === 'south';
    const sign = side === 'north' || side === 'west' ? -1 : 1;
    for (const offset of [-0.25, 0.25]) {
      fields.push({
        side,
        x: horizontal ? cx + width * offset : (sign < 0 ? bounds.minX : bounds.maxX) + sign * 47,
        z: horizontal ? (sign < 0 ? bounds.minZ : bounds.maxZ) + sign * 47 : cz + depth * offset,
        width: horizontal ? width * 0.4 : 54,
        depth: horizontal ? 54 : depth * 0.4,
        crop: Math.floor(random() * 3),
      });
    }
  }
  const phase = random() * Math.PI * 2;
  const streamZ = (x) =>
    bounds.maxZ + beltWidth * 0.53 + 15 * Math.sin((x - cx) / 75 + phase) + 5 * Math.sin(x / 29);
  const points = Array.from({ length: 129 }, (_, i) => {
    const x = outerBounds.minX + 8 + ((outerBounds.maxX - outerBounds.minX - 16) * i) / 128;
    return { x, z: streamZ(x) };
  });
  const bridges = [-0.28, 0.28].map((t) => ({ x: cx + width * t, z: streamZ(cx + width * t) }));
  const trees = [];
  const perSide = Math.ceil(Math.min(2400, Math.max(640, (width + depth) * 0.7)) / 4);
  for (const side of ['north', 'south', 'east', 'west']) {
    const horizontal = side === 'north' || side === 'south';
    const sign = side === 'north' || side === 'west' ? -1 : 1;
    let count = 0;
    for (let attempt = 0; count < perSide && attempt < perSide * 30; attempt++) {
      // Three broad groves leave irregular meadow clearings between them.
      const cluster = (count % 3) - 1;
      const along =
        cluster * ((horizontal ? width : depth) + beltWidth) * 0.33 +
        (random() - 0.5) * ((horizontal ? width : depth) + beltWidth) * 0.38;
      const distance = beltWidth * (0.32 + random() * 0.61);
      const x = horizontal ? cx + along : (sign < 0 ? bounds.minX : bounds.maxX) + sign * distance;
      const z = horizontal ? (sign < 0 ? bounds.minZ : bounds.maxZ) + sign * distance : cz + along;
      if (
        x < outerBounds.minX + 8 ||
        x > outerBounds.maxX - 8 ||
        z < outerBounds.minZ + 8 ||
        z > outerBounds.maxZ - 8
      )
        continue;
      if (fields.some((f) => Math.abs(f.x - x) < f.width / 2 + 9 && Math.abs(f.z - z) < f.depth / 2 + 9))
        continue;
      if (Math.abs(z - streamZ(x)) < 27 || Math.abs(z - (streamZ(x) - 21)) < 5) continue;
      if (Math.abs(x - cx) < 6 && z > bounds.maxZ && z < streamZ(x)) continue;
      if (bridges.some((b) => Math.abs(x - b.x) < 7 && Math.abs(z - b.z) < 34)) continue;
      trees.push({
        x,
        z,
        side,
        scale: 0.85 + random() * 1.5,
        kind: random() < 0.48 ? 'pine' : 'broadleaf',
        tint: Math.floor(random() * 4),
      });
      count++;
    }
  }
  const rocks = [],
    reeds = [];
  for (let i = 0; i < 95; i++) {
    const x = outerBounds.minX + 15 + random() * (outerBounds.maxX - outerBounds.minX - 30);
    if (bridges.some((b) => Math.abs(b.x - x) < 8)) continue;
    const z = streamZ(x) + (random() < 0.5 ? -1 : 1) * (8.5 + random() * 3);
    rocks.push({ x, z, scale: 0.4 + random() * 1.1 });
    reeds.push({ x: x + 2, z, scale: 0.7 + random() * 0.8 });
  }
  const hills = Array.from({ length: 11 }, (_, i) => ({
    x: outerBounds.minX + 35 + ((outerBounds.maxX - outerBounds.minX - 70) * i) / 10,
    z: bounds.minZ - beltWidth * (0.83 + random() * 0.12),
    radius: 32 + random() * 35,
    height: 13 + random() * 16,
  }));
  return {
    outerBounds,
    beltWidth,
    fields,
    trees,
    hills,
    rocks,
    reeds,
    bridges,
    stream: { points, bankWidth: 17, waterWidth: 10 },
    trail: points.map((p) => ({ x: p.x, z: p.z - 21 })),
    connector: [
      { x: cx, z: bounds.maxZ - 10 },
      { x: cx, z: streamZ(cx) - 21 },
    ],
  };
}
