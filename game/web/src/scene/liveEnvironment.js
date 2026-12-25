import * as THREE from 'three';

/** Streets follow the same grid as routes and plots, regardless of city size. */
export function buildLiveEnvironment(bundle) {
  const group = new THREE.Group();
  const extent = bundle.extent;
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x9fb597, roughness: 1 });
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x46505a, roughness: 0.95 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xd5d4ba, roughness: 1 });
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xb6bcb5, roughness: 1 });
  function box(w, h, d, x, y, z, mat) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  box(extent * 2 + 90, 0.1, extent * 2 + 90, 0, -0.08, 0, groundMat);
  for (let p = -Math.ceil(extent / 38); p <= Math.ceil(extent / 38); p++) {
    const v = p * 38 + 19;
    box(11, 0.08, extent * 2, v, 0, 0, sidewalkMat);
    box(extent * 2, 0.08, 11, 0, 0, v, sidewalkMat);
    box(7, 0.09, extent * 2, v, 0.03, 0, roadMat);
    box(extent * 2, 0.09, 7, 0, 0.03, v, roadMat);
    for (let q = -extent + 8; q < extent; q += 12) {
      box(0.18, 0.01, 3.8, v, 0.09, q, lineMat);
      box(3.8, 0.01, 0.18, q, 0.09, v, lineMat);
    }
  }
  // Repeated low-poly street trees use GPU instancing.
  const count = bundle.plots.length * 2;
  const foliage = new THREE.MeshStandardMaterial({ color: 0x568260, roughness: 1, flatShading: true });
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(1.7, 4.6, 6), foliage, count);
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.2, 0.28, 2.4, 5),
    new THREE.MeshStandardMaterial({ color: 0x75624c }),
    count,
  );
  const dummy = new THREE.Object3D();
  let n = 0;
  for (const p of bundle.plots)
    for (const dx of [-13.5, 13.5]) {
      dummy.position.set(p.position.x + dx, 4.2, p.position.z - 12);
      dummy.updateMatrix();
      trees.setMatrixAt(n, dummy.matrix);
      dummy.position.y = 1.2;
      dummy.updateMatrix();
      trunks.setMatrixAt(n++, dummy.matrix);
    }
  group.add(trees, trunks);
  return {
    group,
    setNightMode(night) {
      groundMat.color.setHex(night ? 0x263e34 : 0x9fb597);
    },
    dispose() {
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
