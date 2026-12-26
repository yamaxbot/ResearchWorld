import { towerCrane } from './towerCrane.js';
import { scenery } from './scenery.js';
import * as THREE from 'three';
import { createLiveAgentRenderer } from './liveAgentRenderer.js';

export function applyArchitecture(choice, state, profile) {
  if (!profile || profile.height === null) return choice;
  const trl = profile.trl;
  if (!Number.isInteger(trl) || trl < 1 || trl > 9) return choice;
  const families = [['02', '25', '35'], ['04', '22', '47'], ['10', '21', '42']];
  choice.assetId = 'buildings/building_' + families[Math.floor((trl - 1) / 3)][state.assetTier];
  return choice;
}

function clear(group) {
  group.traverse(obj => {
    if (obj.isInstancedMesh) obj.dispose();
    obj.geometry?.dispose();
    obj.material?.map?.dispose();
    obj.material?.dispose();
  });
  group.clear();
}

// All clones are owned by this scene. Shared window textures belong to models/.
export function analyticalDetails(scene, buildings) {
  const details = new THREE.Group();
  const routes = new THREE.Group();
  scene.add(details, routes);
  let parked;
  let profiles;
  const clones = [];
  const masts = new Map();

  function reset() {
    clear(details);
    clear(routes);
    parked?.dispose();
    parked = null;
    for (const { mesh, source } of clones) {
      mesh.material.dispose();
      mesh.material = source;
    }
    clones.length = 0;
    masts.clear();
  }

  function setNight(night) {
    parked?.setNightMode(night);
    for (const { mesh, profile } of clones) {
      if (!mesh.material.emissiveMap) continue;
      const activity = profile.light;
      mesh.material.emissiveIntensity = activity === null || profile.height === null
        ? 0 : activity * (night ? 3.2 : 1.4);
    }
  }

  function render(next, night) {
    reset();
    profiles = next;
    if (!profiles.size) return;
    const cars = [];
    for (const [id, profile] of profiles) {
      const inst = buildings.get(id);
      if (!inst) continue;
      const { modelGroup, plot } = inst;
      modelGroup.traverse(mesh => {
        if (!mesh.isMesh) return;
        const source = mesh.material;
        if (profile.height !== null && !source.emissiveMap) return;
        const mat = mesh.material = source.clone();
        clones.push({ mesh, source, profile });
        if (profile.height === null) {
          mat.color.setHex(0xc2c2bd);
          mat.map = null;
        } else if (profile.freshness !== null) {
          mat.color.setHex(0xa49076).lerp(new THREE.Color(0xe4fcff), profile.freshness);
          mat.roughness = 1 - 0.78 * profile.freshness;
          mat.metalness = 0.15 * profile.freshness;
          mat.color.multiplyScalar(1 + 0.42 * profile.freshness);
        }
        if (profile.fading && profile.height !== null) mat.color.multiplyScalar(0.55);
      });
      if (profile.height === null) continue;
      const group = new THREE.Group();
      details.add(group);
      group.position.set(plot.position.x, 0.32, plot.position.z);
      group.rotation.y = plot.yaw;
      function block(w, h, d, x, y, z, color, parent = group) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
          new THREE.MeshStandardMaterial({ color, roughness: 0.76 }));
        mesh.position.set(x, y, z);
        parent.add(mesh);
        return mesh;
      }
      if (profile.crane) {
        const height = inst.modelGroup.scale.y * inst.baseSize.y;
        masts.set(inst, towerCrane(group,-14,-10,height,plot.slot * 1.37));
      }
      if (profile.emerging) {
        for (const z of [-12, 12]) {
          for (let i = 0; i < 12; i++)
            block(2, 1, 0.3, i * 2 - 11, 0.55, z, i % 2 ? 0xffc354 : 0xfaf7ed);
        }
      }
      const agent = (i, x, z) => {
        const point = group.localToWorld(new THREE.Vector3(x, 0, z));
        return { id: id + '-' + i, x: point.x, z: point.z, yaw: plot.yaw, groundY: .38, schemeIdx: i, modelIdx: i };
      };
      if (profile.cars) {
        // Local -Z always faces the nearest street, including corner plots.
        const kit = scenery(group);
        const asphalt = 0x515b61, stripe = 0xfff5d6;
        kit.box(asphalt,7.5,-.094,-14.1,11.4,.09,10.6);
        for (let i=0;i<4;i++) kit.box(stripe,2.85+i*3.1,-.04,-11.54,.12,.028,5.25);
        for (let i=0;i<3;i++) {
          const x = 4.4+i*3.1;
          kit.box(0xd7d6bf,x,.012,-9.36,1.9,.16,.34);
          if (i<profile.cars) cars.push(agent(i,x,-11.72));
        }
        // Access lane, raised sidewalk crossing and sloped junction with the asphalt.
        kit.box(asphalt,7.5,-.094,-24.18,5.5,.09,9.6);
        kit.box(asphalt,7.5,-.178,-30.58,5.5,.09,3.33,0,0,-.055);
        for (const x of [4.67,10.33]) {
          kit.box(0xc3bca9,x,-.036,-24.18,.19,.16,9.6);
        }
        for (let k=-3;k<=3;k++) kit.box(stripe,7.5+k*.78,-.03,-24,.4,.04,2.82);
        kit.box(0x465059,1.82,1.53,-14,.13,3.16,.13);
        kit.box(0x2869ab,1.82,2.93,-14,1.35,1.34,.14);
        for (const side of [-1,1]) {
          const face = -14 + side*.085;
          kit.box(stripe,1.82-side*.27,2.94,face,.14,.95,.04);
          for (const y of [2.91,3.35]) kit.box(stripe,1.81,y,face,.6,.14,.04);
          kit.box(stripe,1.82+side*.23,3.13,face,.14,.48,.04);
        }
        kit.finish();
      }
    }
    if (cars.length) {
      parked = createLiveAgentRenderer(scene, { cars: cars.length, people: 0 });
      parked.sync({ pedestrians: [], cars }, 0, true);
    }
    setNight(night);
    update();
  }

  let elapsed = 0;
  function update(dt = 0) {
    elapsed += dt;
    for (const [inst, move] of masts) move(inst.modelGroup.scale.y * inst.baseSize.y, elapsed);
  }

  function select(id) {
    clear(routes);
    const start = buildings.get(id);
    if (!start) return;
    const anchor = inst => new THREE.Vector3(inst.plot.position.x, inst.state.targetHeight + 1, inst.plot.position.z);
    for (const link of profiles?.get(id)?.links || []) {
      const end = buildings.get(link.id);
      if (!end || start === end || !(link.count > 0)) continue;
      const a = anchor(start), b = anchor(end);
      const mid = a.clone().lerp(b, 0.5);
      mid.y = Math.max(a.y, b.y) + 30 + a.distanceTo(b) * 0.25;
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      routes.add(new THREE.Mesh(
        new THREE.TubeGeometry(curve, 32, Math.min(1.3, 0.35 * Math.sqrt(link.count)), 6, false),
        new THREE.MeshBasicMaterial({ color: 0xff3869, toneMapped: false }),
      ));
    }
  }
  return { render, update, select, setNight, dispose: reset };
}
