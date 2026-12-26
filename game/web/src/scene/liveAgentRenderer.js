import * as THREE from 'three';

/** A whole city crowd uses a small fixed number of draw calls instead of thousands of separate meshes. */
export function createLiveAgentRenderer(scene, capacity = {}) {
  const root = new THREE.Group();
  root.name = 'live_city_population';
  scene.add(root);
  const personCapacity = Math.max(1, capacity.people ?? 1100),
    carCapacity = Math.max(1, capacity.cars ?? 220);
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
  // Local origin at the shoulder/hip for the animated limb segments.
  const coat = new THREE.LatheGeometry([
    [0,-.32],[.253,-.32],[.237,-.13],[.262,.12],[.285,.215],[.248,.258],[.11,.303],[0,.303],
  ].map(([x,y]) => new THREE.Vector2(x,y)),12).scale(1,1,.73);
  const torso = instances(coat,paint,personCapacity,'coats');
  const heads = instances(new THREE.SphereGeometry(.162,10,8).scale(.92,1.14,1),skin,personCapacity,'faces');
  const hair = instances(new THREE.SphereGeometry(.173,10,6,0,Math.PI*2,0,1.82).scale(.96,.96,1.04),paint,personCapacity,'hair');
  const necks = instances(new THREE.CylinderGeometry(.083,.092,.17,7),skin,personCapacity,'necks');
  const eyes = instances(new THREE.SphereGeometry(.017,5,4),dark,personCapacity*2,'eyes');
  const nose = instances(new THREE.SphereGeometry(.032,6,4),skin,personCapacity,'noses');
  const bags = instances(new THREE.BoxGeometry(.32,.43,.16),paint,personCapacity,'backpacks');
  const arms = instances(new THREE.CapsuleGeometry(.085,.221,3,7).translate(0,-.117,0),paint,personCapacity*2,'sleeves');
  const elbows = instances(new THREE.CylinderGeometry(.071,.058,.265,7).translate(0,-.118,0),paint,personCapacity*2,'forearms');
  const hands = instances(new THREE.SphereGeometry(.069,7,5).scale(.86,1.24,1),skin,personCapacity*2,'hands');
  const legs = instances(new THREE.CylinderGeometry(.117,.088,.435,8).translate(0,-.18,0),paint,personCapacity*2,'thighs');
  const calves = instances(new THREE.CylinderGeometry(.092,.065,.399,8).translate(0,-.19,0),paint,personCapacity*2,'calves');
  const shoes = instances(new THREE.SphereGeometry(.1,8,5).scale(.91,.67,1.54),dark,personCapacity*2,'shoes');
  const trousers = [0x1d3244,0x344c6c,0x50443e,0x253339,0x475043].map(c=>new THREE.Color(c));
  const hairstyles = [0x362620,0x995436,0x222029,0xdfb66f,0x676564].map(c=>new THREE.Color(c));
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
      (agent.groundY ?? 0.2) + y * height,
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
      torso.count = heads.count = hair.count = necks.count = nose.count = peds.length;
      arms.count = elbows.count = hands.count = legs.count = calves.count = shoes.count = eyes.count = peds.length*2;
      bags.count = 0;
      for (let i=0; i<peds.length; i++) {
        const ped = peds[i], h = .91 + (ped.modelIdx%5)*.043;
        const walking = !reducedMotion && ped.state==='walking';
        const phase = walking ? ped.walkPhase : 0;
        const step = Math.sin(phase)*.36;
        const lift = -.042 * Math.sin(phase)**2;
        const skinTone = skins[ped.modelIdx%skins.length];
        const shirt = shirts[ped.schemeIdx%shirts.length];
        const pants = trousers[(ped.schemeIdx+ped.modelIdx)%trousers.length];
        part(torso,i,ped,0,1.131+lift,0,h);
        part(necks,i,ped,0,1.449+lift,0,h);
        part(heads,i,ped,0,1.656+lift,.012,h);
        part(hair,i,ped,0,1.699+lift,-.016,h,-.16);
        part(nose,i,ped,0,1.64+lift,.171,h);
        color(torso,i,ped.id,shirt);
        for (const mesh of [heads,necks,nose]) color(mesh,i,ped.id,skinTone);
        color(hair,i,ped.id,hairstyles[ped.modelIdx%hairstyles.length]);
        if (ped.schemeIdx%3===0) {
          const index = bags.count++;
          part(bags,index,ped,0,1.16+lift,-.21,h);
          color(bags,index,ped.id,trousers[(ped.schemeIdx+2)%trousers.length]);
        }
        for (let side=0; side<2; side++) {
          const sign = side ? 1 : -1, j=i*2+side;
          part(eyes,j,ped,sign*.061,1.694+lift,.159,h);
          const arm = -step*sign, elbow = arm-.26;
          const ey = 1.355+lift-.287*Math.cos(arm), ez = -.287*Math.sin(arm);
          part(arms,j,ped,sign*.27,1.355+lift,0,h,arm);
          part(elbows,j,ped,sign*.27,ey,ez,h,elbow);
          part(hands,j,ped,sign*.27,ey-.281*Math.cos(elbow),ez-.281*Math.sin(elbow),h);
          color(arms,j,ped.id,shirt);
          color(elbows,j,ped.id,shirt);
          color(hands,j,ped.id,skinTone);
          const thigh = step*sign;
          const shin = thigh + (walking ? .49*Math.max(0,sign*Math.cos(phase)) : 0);
          const ky = .86+lift-.389*Math.cos(thigh), kz = -.389*Math.sin(thigh);
          part(legs,j,ped,sign*.114,.86+lift,0,h,thigh);
          part(calves,j,ped,sign*.114,ky,kz,h,shin);
          part(shoes,j,ped,sign*.114,Math.max(.09,ky-.379*Math.cos(shin)),kz-.379*Math.sin(shin)+.05,h);
          color(legs,j,ped.id,pants);
          color(calves,j,ped.id,pants);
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
