import * as THREE from 'three';

/** Decorative landscape only: no technology metrics, selectable objects or agent routes. */
export function buildLandscape() {
  const root = new THREE.Group();
  root.name = 'landscape_greenbelt';
  const material = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.94, flatShading: true });
  const grass = material(0x86a878);
  const sand = material(0xc9bb92);
  const water = new THREE.MeshStandardMaterial({ color: 0x62acb3, roughness: 0.38, metalness: 0.12 });
  const pathMat = material(0xd9ccb0);
  const wood = material(0x987653);
  const lampGlow = new THREE.MeshStandardMaterial({ color: 0xffedc4, emissive: 0xffd18a, emissiveIntensity: 0.1, roughness: 0.5 });
  const bark = material(0x72583e);
  const leaves = [material(0x477957), material(0x648f5d), material(0x87a86a), material(0x39796b)];
  const rockMat = material(0xa6aca1);
  const reedMat = material(0x7d9152);
  const flowerMats = [material(0xe4cf8a), material(0xc59ab5), material(0xe9e5d3)];

  // Stable decor across reloads: analytical changes never reshuffle the forest.
  let seed = 93741;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const streamZ = (x) => 134 + 14 * Math.sin(x / 48) + 5 * Math.sin(x / 23);
  const pathZ = (x) => 103 + 2 * Math.sin(x / 35);

  function ribbon(name, center, width, y, mat) {
    const positions = [];
    const indices = [];
    const count = 96;
    for (let i = 0; i <= count; i++) {
      const x = -250 + 500 * i / count;
      const z = center(x);
      positions.push(x, y, z - width / 2, x, y, z + width / 2);
      if (i < count) {
        const n = i * 2;
        indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = name;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }

  ribbon('stream_sandy_banks', streamZ, 12, 0.015, sand);
  ribbon('stream_water', streamZ, 7.5, 0.035, water);
  ribbon('riverside_promenade', pathZ, 3.2, 0.04, pathMat);

  function box(w, h, d, x, y, z, mat, parent = root) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // Paths meet the existing perimeter sidewalks, never crossing an agent road.
  for (const x of [-60, 60]) {
    box(3.2, 0.045, pathZ(x) - 90, x, 0.025, (90 + pathZ(x)) / 2, pathMat);
  }
  for (const x of [-94, 30, 104]) {
    const z = streamZ(x);
    const bridge = new THREE.Group();
    bridge.name = 'park_footbridge';
    bridge.position.set(x, 0, z);
    root.add(bridge);
    for (let i = 0; i < 17; i++) box(4.5, 0.24, 0.72, 0, 0.44, -6.4 + i * 0.8, wood, bridge);
    for (const side of [-1, 1]) {
      box(0.13, 0.14, 14, side * 2.15, 1.65, 0, wood, bridge);
      for (const p of [-6.4, -3.2, 0, 3.2, 6.4]) box(0.18, 1.4, 0.18, side * 2.15, 1, p, wood, bridge);
    }
    const nearLength = z - 7 - pathZ(x);
    box(3.1, 0.05, nearLength, x, 0.025, pathZ(x) + nearLength / 2, pathMat);
    box(3.1, 0.05, 14, x, 0.025, z + 14, pathMat);
    // Short, gentle ramps connect the raised deck to the park paths.
    for (const side of [-1, 1]) {
      const ramp = box(4.5, 0.14, 3.2, 0, 0.22, side * 8, wood, bridge);
      ramp.rotation.x = side * 0.12;
    }
  }

  const matrix = new THREE.Object3D();
  function instances(name, geometry, mat, items, castShadow = false) {
    const mesh = new THREE.InstancedMesh(geometry, mat, items.length);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    items.forEach((p, index) => {
      matrix.position.set(p.x, p.y, p.z);
      matrix.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
      matrix.scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
      matrix.updateMatrix();
      mesh.setMatrixAt(index, matrix.matrix);
    });
    mesh.computeBoundingSphere();
    root.add(mesh);
    return mesh;
  }

  // Low rolling hills frame the north side, away from all technological plots.
  const hills = [];
  for (let i = 0; i < 12; i++) {
    hills.push({ x: -220 + i * 39, y: -2, z: -172 - random() * 32,
      sx: 29 + random() * 18, sy: 7 + random() * 8, sz: 24 + random() * 15, ry: random() * Math.PI });
  }
  instances('low_poly_hills', new THREE.IcosahedronGeometry(1, 1), grass, hills);

  const trunks = [];
  const crowns = leaves.map(() => []);
  const pines = leaves.map(() => []);
  const rocks = [];
  const reeds = [];
  const flowers = flowerMats.map(() => []);

  const nearWalkway = (x, z) => Math.abs(z - pathZ(x)) < 4.8 ||
    [-94, 30, 104].some((bx) => Math.abs(x - bx) < 5 && z > 99 && z < streamZ(bx) + 24) ||
    [-60, 60].some((bx) => Math.abs(x - bx) < 4 && z > 89 && z < 108);

  // Groves of mixed trees replace uniform rows. Reserve the entire urban square.
  for (let i = 0; i < 430; i++) {
    const x = (random() - 0.5) * 430;
    const z = (random() - 0.5) * 420;
    if (Math.abs(x) < 98 && Math.abs(z) < 98) continue;
    if (Math.abs(z - streamZ(x)) < 11 || nearWalkway(x, z)) continue;
    if (z < -143 && Math.abs(x) < 245) continue; // hill silhouettes stay uncluttered
    const scale = 0.8 + random() * 1.15;
    const colorIndex = Math.floor(random() * leaves.length);
    const conifer = random() < 0.3;
    trunks.push({ x, y: 1.7 * scale, z, sx: 0.3 * scale, sy: 3.4 * scale, sz: 0.3 * scale });
    if (conifer) {
      pines[colorIndex].push({ x, y: 4.7 * scale, z, sx: 2.2 * scale, sy: 6 * scale, sz: 2.2 * scale });
    } else {
      crowns[colorIndex].push({ x, y: 4.8 * scale, z, sx: 2.7 * scale, sy: 3 * scale, sz: 2.5 * scale, ry: random() * 6 });
      crowns[colorIndex].push({ x: x + scale, y: 3.8 * scale, z: z + scale * 0.5, sx: 1.9 * scale, sy: 2 * scale, sz: 1.8 * scale });
    }
  }
  instances('grove_trunks', new THREE.CylinderGeometry(0.7, 1, 1, 5), bark, trunks, true);
  leaves.forEach((mat, i) => {
    instances('broadleaf_canopies', new THREE.IcosahedronGeometry(1, 1), mat, crowns[i], true);
    instances('pine_canopies', new THREE.ConeGeometry(1, 1, 7), mat, pines[i], true);
  });

  for (let i = 0; i < 85; i++) {
    const x = -225 + random() * 450;
    if ([-94, 30, 104].some((bx) => Math.abs(x - bx) < 7)) continue;
    const side = random() > 0.5 ? 1 : -1;
    const z = streamZ(x) + side * (5.7 + random() * 1.5);
    const s = 0.5 + random() * 1.1;
    rocks.push({ x, y: s * 0.35, z, sx: s * 1.4, sy: s * 0.7, sz: s, ry: random() * 6 });
    for (let j = 0; j < 3; j++) reeds.push({ x: x + j * 0.25, y: 0.5, z: z + 1, sx: 0.09, sy: 0.7 + random(), sz: 0.09, rz: (random() - 0.5) * 0.3 });
  }
  instances('stream_boulders', new THREE.IcosahedronGeometry(1, 0), rockMat, rocks);
  instances('stream_reeds', new THREE.ConeGeometry(1, 1, 4), reedMat, reeds);

  for (let i = 0; i < 380; i++) {
    const x = -155 + random() * 310;
    const z = 94 + random() * 68;
    if (nearWalkway(x, z) || Math.abs(z - streamZ(x)) < 10) continue;
    flowers[i % flowers.length].push({ x, y: 0.22, z, sx: 0.24, sy: 0.24, sz: 0.24 });
  }
  flowerMats.forEach((mat, i) => instances('meadow_flowers', new THREE.IcosahedronGeometry(1, 0), mat, flowers[i]));

  // Park furniture sits beside the promenade, with clear access to the paths.
  for (const x of [-155, -115, -70, -20, 35, 80, 135]) {
    const z = pathZ(x) + 2.5;
    box(0.16, 3.4, 0.16, x, 1.7, z, bark);
    box(0.8, 0.16, 0.8, x, 3.45, z, wood);
    box(0.48, 0.45, 0.48, x, 3.15, z, lampGlow);
  }
  for (const x of [-75, -30, 72]) {
    const z = pathZ(x) - 4;
    box(3, 0.2, 0.9, x, 0.7, z, wood);
    box(3, 0.65, 0.15, x, 1.05, z - 0.4, wood);
    for (const dx of [-1.1, 1.1]) box(0.18, 0.65, 0.65, x + dx, 0.32, z, bark);
  }

  return {
    group: root,
    setNightMode(night) {
      lampGlow.emissiveIntensity = night ? 2 : 0.1;
      water.color.setHex(night ? 0x315e70 : 0x62acb3);
      pathMat.color.setHex(night ? 0x7f8477 : 0xd9ccb0);
    },
  };
}
