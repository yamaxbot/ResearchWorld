import * as THREE from 'three';

// One draw per shape for an entire static district, including all colour variants.
export function scenery(parent) {
  const batches = new Map();
  const pivot = new THREE.Object3D();
  let ox = 0, oz = 0, yaw = 0;
  const shapes = {
    box: () => new THREE.BoxGeometry(),
    drum: () => new THREE.CylinderGeometry(.5, .5, 1, 16),
    roof: () => new THREE.ConeGeometry(.5, 1, 8),
    leaf: () => new THREE.IcosahedronGeometry(.5, 1),
    taper: () => new THREE.CylinderGeometry(.32, .5, 1, 12),
    gem: () => new THREE.OctahedronGeometry(.5),
  };
  function add(type, color, x,y,z, w,h,d, ry=0, rz=0, rx=0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    pivot.position.set(ox+x*c+z*s, y, oz+z*c-x*s);
    pivot.rotation.set(rx, yaw+ry, rz, 'YXZ');
    pivot.scale.set(w,h,d);
    pivot.updateMatrix();
    if (!batches.has(type)) batches.set(type, []);
    batches.get(type).push([pivot.matrix.clone(), color]);
  }
  function finish() {
    const material = new THREE.MeshStandardMaterial({ flatShading:true, roughness:.86 });
    for (const [type, items] of batches) {
      const mesh = new THREE.InstancedMesh(shapes[type](), material, items.length);
      items.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, new THREE.Color(color));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
    }
    batches.clear();
  }
  return {
    at(x,z,angle=0) { ox=x; oz=z; yaw=angle; },
    add, box: (...args) => add('box', ...args), finish,
  };
}
