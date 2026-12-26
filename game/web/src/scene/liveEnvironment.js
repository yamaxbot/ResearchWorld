import { scenery } from './scenery.js';
import { streets } from './streets.js';
import { plantCourtyard } from './gardens.js';
import { farms } from './farms.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildNatureBelt } from './natureBelt.js';

/** Large residential blocks: streets outside, gardens and pedestrian courtyards inside. */
export function buildLiveEnvironment(bundle) {
  const group = new THREE.Group();
  const kit = scenery(group);
  const lighting = streets(bundle,group,kit);
  const runFarms = farms(group,bundle.natureBelt,kit);
  runFarms(0);
  const nature = buildNatureBelt(bundle.natureBelt);
  group.add(nature.group);
  const material = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.93 });
  const ground = material(0x91aa89),
    lawn = material(0x7eaa70),
    pavement = material(0xc8cbc0);
  const road = material(0x414951),
    marking = material(0xe7e2ca),
    path = material(0xdacdb5);
  const bark = material(0x77604b);
  const batches = new Map(),
    transform = new THREE.Object3D();
  function box(w, h, d, x, y, z, mat, yaw = 0) {
    transform.position.set(x, y, z);
    transform.rotation.set(0, yaw, 0);
    transform.scale.set(1, 1, 1);
    transform.updateMatrix();
    const geometry = new THREE.BoxGeometry(w, h, d).applyMatrix4(transform.matrix);
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push(geometry);
  }
  const c = bundle.mapCenter;
  // Extend beyond the fog and the explorable nature belt: no exposed island edges.
  const groundSize = Math.max(6000, bundle.extent * 20);
  box(groundSize, 0.12, groundSize, c.x, -0.1, c.z, ground);
  const treePositions = [];
  for (const block of bundle.blocks) {
    const { x, z } = block.center;
    box(142, 0.18, 142, x, 0.06, z, pavement);
    box(121, 0.08, 121, x, 0.17, z, lawn);
    plantCourtyard(kit, block, bundle.directionId || bundle.cityId);
    for (const sx of [-1,1])
      for (const sz of [-1,1])
        treePositions.push({ x: x + sx * 60, z: z + sz * 60, scale: 1.15 });
    for (const side of [-1, 1])
      for (const offset of [-40, 0, 40]) {
        treePositions.push({ x: x + side * 60, z: z + offset, scale: 1.0 });
        treePositions.push({ x: x + offset, z: z + side * 60, scale: 1.0 });
      }
    // Unused building positions become planted land, never fake analytical buildings.
    const occupied = new Set(
      bundle.plots.filter((p) => block.plotIds.includes(p.id)).map((p) => `${p.position.x},${p.position.z}`),
    );
    for (const dx of [-40, 0, 40])
      for (const dz of [-40, 0, 40]) {
        if ((dx === 0 && dz === 0) || occupied.has(`${x + dx},${z + dz}`)) continue;
        box(25, 0.07, 25, x + dx, 0.23, z + dz, lawn);
        for (const shift of [-6, 6])
          treePositions.push({ x: x + dx + shift, z: z + dz + shift / 2, scale: 1.1 });
      }
  }
  // Frame the pedestrian entrance, leaving a clear path down the middle.
  for (const plot of bundle.plots) {
    kit.at(plot.position.x, plot.position.z, plot.yaw);
    for (const sign of [-1,1]) {
      const x = sign*6.9;
      kit.box(0xc9bca1,x,.39,14.9,8,.4,2.1);
      kit.box(0x5c4832,x,.62,14.9,7.58,.1,1.66);
      for (let k=-2;k<=2;k++) {
        const cx = x + k*1.41;
        kit.add('leaf',k%2 ? 0x528552 : 0x3e7145,cx,1.04,14.9,1.75,1.35,1.6);
        kit.add('leaf',plot.slot%2 ? 0xffc963 : 0xf29a92,cx,1.64,14.9,.65,.38,.65);
      }
    }
  }
  kit.finish();
  const roadNodes = new Map(bundle.roadGraph.nodes.map((n) => [n.id, n]));
  const paintedRoads = new Set();
  for (const edge of bundle.roadGraph.edges) {
    const key = [edge.from, edge.to].sort().join(':');
    if (paintedRoads.has(key)) continue;
    paintedRoads.add(key);
    const a = roadNodes.get(edge.from),
      d = roadNodes.get(edge.to),
      length = Math.hypot(d.x - a.x, d.z - a.z);
    const vertical = Math.abs(d.x - a.x) < 0.1;
    box(vertical ? 12 : length, 0.09, vertical ? length : 12, (a.x + d.x) / 2, 0.035, (a.z + d.z) / 2, road);
    for (let along = 12; along < length - 9; along += 13) {
      const t = along / length,
        x = a.x + (d.x - a.x) * t,
        z = a.z + (d.z - a.z) * t;
      const crossing = bundle.crosswalks.some((w) => Math.hypot(w.x - x, w.z - z) < 9);
      if (!crossing) box(vertical ? 0.2 : 4.8, 0.02, vertical ? 4.8 : 0.2, x, 0.092, z, marking);
    }
  }
  for (const node of roadNodes.values()) box(12, 0.09, 12, node.x, 0.035, node.z, road);
  const pedNodes = new Map(bundle.pedestrianGraph.nodes.map((n) => [n.id, n]));
  const paintedPaths = new Set();
  for (const edge of bundle.pedestrianGraph.edges) {
    const key = [edge.from, edge.to].sort().join(':');
    if (paintedPaths.has(key)) continue;
    paintedPaths.add(key);
    const a = pedNodes.get(edge.from),
      d = pedNodes.get(edge.to);
    // Cross-street connections use the road's zebra marking, not a raised path over asphalt.
    if (bundle.crosswalks.some((w) => Math.hypot(w.x - (a.x + d.x) / 2, w.z - (a.z + d.z) / 2) < 1)) {
      for (const [start,end] of [[a,d],[d,a]]) {
        box(3.2,.045,8,start.x+(end.x-start.x)/7,.23,start.z+(end.z-start.z)/7,
          path,Math.atan2(end.x-start.x,end.z-start.z));
      }
      continue;
    }
    box(
      2.6,
      0.045,
      Math.hypot(d.x - a.x, d.z - a.z) + 0.4,
      (a.x + d.x) / 2,
      0.23,
      (a.z + d.z) / 2,
      path,
      Math.atan2(d.x - a.x, d.z - a.z),
    );
  }
  for (const crossing of bundle.crosswalks) {
    for (let offset = -4.5; offset <= 4.5; offset += 1.5) {
      box(
        crossing.axis === 'x' ? 12 : 0.7,
        0.02,
        crossing.axis === 'x' ? 0.7 : 12,
        crossing.x + (crossing.axis === 'z' ? offset : 0),
        0.105,
        crossing.z + (crossing.axis === 'x' ? offset : 0),
        marking,
      );
    }
  }
  for (const [mat, geometries] of batches) {
    const merged = mergeGeometries(geometries, false);
    geometries.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const foliage = new THREE.MeshStandardMaterial({ color: 0x4e8056, roughness: 1, flatShading: true });
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 6, 7), foliage, treePositions.length);
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.24, 0.34, 3, 6),
    bark,
    treePositions.length,
  );
  for (let i = 0; i < treePositions.length; i++) {
    const t = treePositions[i];
    transform.rotation.set(0, i * 1.7, 0);
    transform.scale.setScalar(t.scale);
    transform.position.set(t.x, 5 * t.scale, t.z);
    transform.updateMatrix();
    crowns.setMatrixAt(i, transform.matrix);
    transform.position.y = 1.5 * t.scale;
    transform.updateMatrix();
    trunks.setMatrixAt(i, transform.matrix);
  }
  crowns.castShadow = true;
  trunks.castShadow = true;
  group.add(crowns, trunks);
  return {
    group,
    update(time) {
      runFarms(time);
    },
    setNightMode(night) {
      nature.setNightMode(night);
      ground.color.setHex(night ? 0x263e34 : 0x91aa89);
      lawn.color.setHex(night ? 0x304b36 : 0x7eaa70);
      lighting.setNight(night);
    },
    dispose() {
      lighting.dispose();
      const geometries = new Set(),
        materials = new Set();
      group.traverse((o) => {
        if (o.geometry) geometries.add(o.geometry);
        if (o.material) materials.add(o.material);
        if (o.isInstancedMesh) o.dispose();
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      group.removeFromParent();
    },
  };
}
