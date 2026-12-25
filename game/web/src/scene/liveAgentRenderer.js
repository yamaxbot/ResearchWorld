import * as THREE from 'three';

/** A whole city crowd uses a small fixed number of draw calls instead of thousands of separate meshes. */
export function createLiveAgentRenderer(scene) {
  const root = new THREE.Group();
  root.name = 'live_city_population';
  scene.add(root);
  const personCapacity = 1100,
    carCapacity = 220;
  const paint = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x283644, roughness: 0.94 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 1 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x658495, roughness: 0.24, metalness: 0.2 });
  const headlights = new THREE.MeshStandardMaterial({
    color: 0xffedc7,
    emissive: 0xffdf8d,
    emissiveIntensity: 0.2,
  });
  const taillights = new THREE.MeshStandardMaterial({
    color: 0xe75d4d,
    emissive: 0xd43a28,
    emissiveIntensity: 0.15,
  });
  const meshes = [];
  function instances(geometry, material, capacity, name) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.userData.colorKeys = [];
    root.add(mesh);
    meshes.push(mesh);
    return mesh;
  }
  const torso = instances(new THREE.BoxGeometry(0.56, 0.78, 0.34), paint, personCapacity, 'crowd_torsos');
  const heads = instances(new THREE.SphereGeometry(0.22, 7, 5), skin, personCapacity, 'crowd_heads');
  const arms = instances(new THREE.BoxGeometry(0.17, 0.69, 0.21), paint, personCapacity * 2, 'crowd_arms');
  const legs = instances(new THREE.BoxGeometry(0.2, 0.76, 0.23), dark, personCapacity * 2, 'crowd_legs');
  const bodies = instances(new THREE.BoxGeometry(2.05, 0.65, 4.2), paint, carCapacity, 'traffic_bodies');
  const cabins = instances(new THREE.BoxGeometry(1.72, 0.65, 2.1), glass, carCapacity, 'traffic_windows');
  const roofs = instances(new THREE.BoxGeometry(1.78, 0.13, 1.85), paint, carCapacity, 'traffic_roofs');
  const wheels = instances(
    new THREE.CylinderGeometry(0.35, 0.35, 0.22, 8),
    tire,
    carCapacity * 4,
    'traffic_wheels',
  );
  const front = instances(
    new THREE.BoxGeometry(0.48, 0.15, 0.08),
    headlights,
    carCapacity * 2,
    'traffic_headlights',
  );
  const rear = instances(
    new THREE.BoxGeometry(0.4, 0.15, 0.08),
    taillights,
    carCapacity * 2,
    'traffic_taillights',
  );
  const shirts = [0x4989ac, 0xe2a447, 0xc86d57, 0x829973, 0xd7d8cd, 0x7f78a5, 0x455b70, 0xb28b69].map(
    (c) => new THREE.Color(c),
  );
  const skins = [0xe9bd98, 0xc98d65, 0x9a654d, 0xf1cfaf].map((c) => new THREE.Color(c));
  const cars = [0xd5d8d1, 0x6286a2, 0xd09258, 0xb95e53, 0x51656c, 0x929b80, 0xe4c56f, 0x717e97].map(
    (c) => new THREE.Color(c),
  );
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  function part(mesh, index, agent, x, y, z, height = 1, swing = 0, roll = 0, length = 1) {
    const sin = Math.sin(agent.yaw),
      cos = Math.cos(agent.yaw);
    dummy.position.set(
      agent.x + x * cos + z * length * sin,
      0.2 + y * height,
      agent.z - x * sin + z * length * cos,
    );
    dummy.rotation.set(swing, agent.yaw, roll, 'YXZ');
    dummy.scale.set(1, height, length);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }
  function color(mesh, index, key, value) {
    if (mesh.userData.colorKeys[index] === key) return;
    mesh.userData.colorKeys[index] = key;
    mesh.setColorAt(index, value);
    mesh.instanceColor.needsUpdate = true;
  }
  return {
    sync(sim, dt, reducedMotion) {
      const peds = sim.pedestrians.slice(0, personCapacity),
        vehicles = sim.cars.slice(0, carCapacity);
      torso.count = heads.count = peds.length;
      arms.count = legs.count = peds.length * 2;
      for (let i = 0; i < peds.length; i++) {
        const ped = peds[i],
          h = 0.93 + (ped.modelIdx % 4) * 0.045;
        const swing = !reducedMotion && ped.state === 'walking' ? Math.sin(ped.walkPhase) * 0.46 : 0;
        part(torso, i, ped, 0, 1.28, 0, h);
        part(heads, i, ped, 0, 1.91, 0, h);
        color(torso, i, ped.id, shirts[ped.schemeIdx % shirts.length]);
        color(heads, i, ped.id, skins[ped.modelIdx % skins.length]);
        for (let side = 0; side < 2; side++) {
          const sign = side ? 1 : -1,
            index = i * 2 + side;
          part(arms, index, ped, sign * 0.35, 1.29, 0, h, -swing * sign);
          part(legs, index, ped, sign * 0.15, 0.42, 0, h, swing * sign);
          color(arms, index, ped.id, shirts[ped.schemeIdx % shirts.length]);
        }
      }
      bodies.count = cabins.count = roofs.count = vehicles.length;
      wheels.count = vehicles.length * 4;
      front.count = rear.count = vehicles.length * 2;
      for (let i = 0; i < vehicles.length; i++) {
        const car = vehicles[i],
          length = 0.92 + (car.modelIdx % 4) * 0.06;
        part(bodies, i, car, 0, 0.5, 0, 1, 0, 0, length);
        part(cabins, i, car, 0, 1.05, -0.1, 1, 0, 0, length);
        part(roofs, i, car, 0, 1.43, -0.1, 1, 0, 0, length);
        color(bodies, i, car.id, cars[car.schemeIdx % cars.length]);
        color(roofs, i, car.id, cars[car.schemeIdx % cars.length]);
        for (let k = 0; k < 4; k++)
          part(
            wheels,
            i * 4 + k,
            car,
            k % 2 ? 1.02 : -1.02,
            0.2,
            k < 2 ? 1.28 : -1.28,
            1,
            0,
            Math.PI / 2,
            length,
          );
        for (let side = 0; side < 2; side++) {
          part(front, i * 2 + side, car, side ? 0.68 : -0.68, 0.6, 2.14, 1, 0, 0, length);
          part(rear, i * 2 + side, car, side ? 0.68 : -0.68, 0.6, -2.14, 1, 0, 0, length);
        }
      }
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    },
    setNightMode(night) {
      headlights.emissiveIntensity = night ? 2.4 : 0.2;
      taillights.emissiveIntensity = night ? 1.8 : 0.15;
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.dispose();
        mesh.geometry.dispose();
      }
      for (const mat of [paint, skin, dark, tire, glass, headlights, taillights]) mat.dispose();
      root.removeFromParent();
    },
  };
}
