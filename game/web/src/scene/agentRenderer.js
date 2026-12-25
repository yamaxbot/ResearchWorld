import * as THREE from 'three';
import { VEHICLE_CATALOG } from '../../../../models/src/assets/vehicles.js';
import { CHARACTER_CATALOG } from '../../../../models/src/assets/characters.js';

/**
 * 3D-отрисовка машин и пешеходов из готовой библиотеки models/src/assets/
 * поверх чистого состояния симуляции (domain/simulation.js).
 */
export function createAgentRenderer(scene) {
  const root = new THREE.Group();
  root.name = 'city_agents';
  scene.add(root);

  const carMeshes = new Map();
  const pedMeshes = new Map();

  function disposeGroup(group) {
    root.remove(group);
    group.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        obj.geometry.dispose();
      }
    });
  }

  return {
    sync(simulation, dt, reducedMotion = false) {
      // --- Машины ---
      const activeCarIds = new Set();
      for (const car of simulation.cars) {
        activeCarIds.add(car.id);
        let mesh = carMeshes.get(car.id);
        if (!mesh) {
          const spec = VEHICLE_CATALOG[car.modelIdx % VEHICLE_CATALOG.length];
          mesh = spec.create(car.schemeIdx);
          mesh.userData.wheels = [
            mesh.getObjectByName('wheel_FL'),
            mesh.getObjectByName('wheel_FR'),
            mesh.getObjectByName('wheel_RL'),
            mesh.getObjectByName('wheel_RR'),
          ].filter(Boolean);
          root.add(mesh);
          carMeshes.set(car.id, mesh);
        }

        mesh.position.set(car.x, car.state === 'parked' ? 0.23 : 0.06, car.z);
        mesh.rotation.y = car.yaw;

        if (!reducedMotion && car.speed > 0.1) {
          const wheelSpin = car.speed * dt * 2.4;
          for (const w of mesh.userData.wheels) {
            w.rotation.x += wheelSpin;
          }
        }
      }

      for (const [id, mesh] of carMeshes.entries()) {
        if (!activeCarIds.has(id)) {
          disposeGroup(mesh);
          carMeshes.delete(id);
        }
      }

      // --- Пешеходы ---
      const activePedIds = new Set();
      for (const ped of simulation.pedestrians) {
        activePedIds.add(ped.id);
        let mesh = pedMeshes.get(ped.id);
        if (!mesh) {
          const spec = CHARACTER_CATALOG[ped.modelIdx % CHARACTER_CATALOG.length];
          mesh = spec.create(ped.schemeIdx);
          mesh.userData.limbs = {
            leftLeg: mesh.getObjectByName('leftLeg'),
            rightLeg: mesh.getObjectByName('rightLeg'),
            leftArm: mesh.getObjectByName('leftArm'),
            rightArm: mesh.getObjectByName('rightArm'),
          };
          root.add(mesh);
          pedMeshes.set(ped.id, mesh);
        }

        mesh.position.set(ped.x, 0.17, ped.z);
        mesh.rotation.y = ped.yaw;

        const limbs = mesh.userData.limbs;
        if (!reducedMotion && ped.state === 'walking') {
          const swing = Math.sin(ped.walkPhase) * 0.52;
          if (limbs.leftLeg) limbs.leftLeg.rotation.x = swing;
          if (limbs.rightLeg) limbs.rightLeg.rotation.x = -swing;
          if (limbs.leftArm) limbs.leftArm.rotation.x = -swing * 0.7;
          if (limbs.rightArm) limbs.rightArm.rotation.x = swing * 0.7;
        } else {
          if (limbs.leftLeg) limbs.leftLeg.rotation.x = 0;
          if (limbs.rightLeg) limbs.rightLeg.rotation.x = 0;
          if (limbs.leftArm) limbs.leftArm.rotation.x = 0;
          if (limbs.rightArm) limbs.rightArm.rotation.x = 0;
        }
      }

      for (const [id, mesh] of pedMeshes.entries()) {
        if (!activePedIds.has(id)) {
          disposeGroup(mesh);
          pedMeshes.delete(id);
        }
      }
    },

    dispose() {
      for (const mesh of carMeshes.values()) disposeGroup(mesh);
      for (const mesh of pedMeshes.values()) disposeGroup(mesh);
      carMeshes.clear();
      pedMeshes.clear();
      scene.remove(root);
    },
  };
}
