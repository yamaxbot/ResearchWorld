import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Batched countryside: draw calls stay bounded as the urban area grows. */
export function buildNatureBelt(plan) {
  const group = new THREE.Group();
  group.name = 'nature-belt';
  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true });
  const banks = mat(0xb7b68a),
    path = mat(0xcbbd97),
    wood = mat(0xa17c54);
  const water = new THREE.MeshStandardMaterial({ color: 0x58aeb9, roughness: 0.36, metalness: 0.12 });
  const greens = [0x537b45, 0x668d4d, 0x417653, 0x779950].map(mat);
  const crops = [0xb9b96a, 0x9ca85a, 0xcbb776].map(mat);
  const cropRows = mat(0x899957),
    bark = mat(0x746047),
    stone = mat(0x8e9788),
    reed = mat(0x87965b);
  const batches = new Map(),
    transform = new THREE.Object3D();
  function box(w, h, d, x, y, z, material, yaw = 0) {
    transform.position.set(x, y, z);
    transform.rotation.set(0, yaw, 0);
    transform.scale.set(1, 1, 1);
    transform.updateMatrix();
    const geometry = new THREE.BoxGeometry(w, h, d).applyMatrix4(transform.matrix);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  }
  function ribbon(points, width, y, material) {
    const vertices = [],
      indices = [];
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(points.length - 1, i + 1)];
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = ((-(b.z - a.z) / length) * width) / 2,
        nz = (((b.x - a.x) / length) * width) / 2;
      vertices.push(p.x + nx, y, p.z + nz, p.x - nx, y, p.z - nz);
      if (i) {
        const j = i * 2;
        indices.push(j - 2, j, j - 1, j - 1, j, j + 1);
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  ribbon(plan.stream.points, plan.stream.bankWidth, 0.012, banks);
  ribbon(plan.stream.points, plan.stream.waterWidth, 0.035, water);
  ribbon(plan.trail, 3.2, 0.045, path);
  ribbon(plan.connector, 3.2, 0.045, path);
  for (const field of plan.fields) {
    box(field.width, 0.06, field.depth, field.x, 0.015, field.z, crops[field.crop]);
    const horizontal = field.width > field.depth;
    const across = horizontal ? field.depth : field.width;
    for (let offset = -across / 2 + 2; offset < across / 2 - 1; offset += 3.8) {
      box(
        horizontal ? field.width - 3 : 0.7,
        0.15,
        horizontal ? 0.7 : field.depth - 3,
        field.x + (horizontal ? 0 : offset),
        0.1,
        field.z + (horizontal ? offset : 0),
        cropRows,
      );
    }
  }
  for (const b of plan.bridges) {
    box(4.4, 0.4, 21, b.x, 0.55, b.z, wood);
    for (const side of [-1, 1]) {
      box(0.16, 0.18, 21, b.x + side * 2.1, 1.85, b.z, wood);
      for (let dz = -9; dz <= 9; dz += 3) box(0.2, 1.5, 0.2, b.x + side * 2.1, 1.05, b.z + dz, wood);
      box(4.4, 0.24, 5, b.x, 0.23, b.z + side * 12.5, wood, 0);
    }
    // Both bridge approaches meet the riverside trail and the meadow beyond it.
    box(3.2, 0.06, 13, b.x, 0.045, b.z - 17, path);
    box(3.2, 0.06, 13, b.x, 0.045, b.z + 17, path);
  }
  for (const [material, geometries] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries, false), material);
    geometries.forEach((g) => g.dispose());
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  function instances(name, geometry, material, items, place) {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.name = name;
    items.forEach((item, i) => {
      transform.rotation.set(0, i * 2.399, 0);
      transform.scale.set(1, 1, 1);
      place(item);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  instances('forest-trunks', new THREE.CylinderGeometry(0.3, 0.5, 4, 5), bark, plan.trees, (t) => {
    transform.position.set(t.x, t.scale * 2, t.z);
    transform.scale.setScalar(t.scale);
  });
  for (let tint = 0; tint < greens.length; tint++) {
    for (const kind of ['pine', 'broadleaf']) {
      const trees = plan.trees.filter((t) => t.tint === tint && t.kind === kind);
      const geometry =
        kind === 'pine' ? new THREE.ConeGeometry(3.4, 10, 7) : new THREE.IcosahedronGeometry(4.1, 1);
      instances(`forest-${kind}-${tint}`, geometry, greens[tint], trees, (t) => {
        transform.position.set(t.x, t.scale * (kind === 'pine' ? 7 : 6), t.z);
        transform.scale.set(t.scale, t.scale * (kind === 'pine' ? 1 : 1.1), t.scale);
      });
    }
  }
  instances('meadow-hills', new THREE.IcosahedronGeometry(1, 1), greens[1], plan.hills, (h) => {
    transform.position.set(h.x, -h.height * 0.35, h.z);
    transform.scale.set(h.radius, h.height, h.radius * 0.75);
  });
  instances('stream-rocks', new THREE.IcosahedronGeometry(1, 0), stone, plan.rocks, (r) => {
    transform.position.set(r.x, r.scale * 0.3, r.z);
    transform.scale.set(r.scale * 1.5, r.scale, r.scale);
  });
  instances('stream-reeds', new THREE.ConeGeometry(0.8, 2.2, 5), reed, plan.reeds, (r) => {
    transform.position.set(r.x, r.scale, r.z);
    transform.scale.setScalar(r.scale);
  });
  return {
    group,
    setNightMode(night) {
      water.color.setHex(night ? 0x315e6e : 0x58aeb9);
    },
  };
}
