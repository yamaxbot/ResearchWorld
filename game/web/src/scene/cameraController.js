import { createFlight } from './flight.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Управление 3D-камерой: обзорный режим (OrbitControls) и свободный полёт (freeFly),
 * плавный фокус на здание/район, возврат к общему виду, учёт границ карты и reducedMotion.
 */
export function createCameraController(camera, domElement, startCamera, bounds, onFlight) {
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.minPolarAngle = 0.18;
  controls.minDistance = 24;
  const mapSize = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
  controls.maxDistance = Math.max(250, mapSize * 2.5);
  controls.screenSpacePanning = false;

  const state = {
    mode: 'overview',
    reducedMotion: false,
    transition: null,
  };

  const clampTarget = (v) => {
    const margin = 12;
    v.x = Math.min(bounds.maxX - margin, Math.max(bounds.minX + margin, v.x));
    v.z = Math.min(bounds.maxZ - margin, Math.max(bounds.minZ + margin, v.z));
    v.y = Math.min(45, Math.max(0, v.y));
  };

  const clampCameraPos = (v) => {
    v.x = Math.min(bounds.maxX + 60, Math.max(bounds.minX - 60, v.x));
    v.z = Math.min(bounds.maxZ + 60, Math.max(bounds.minZ - 60, v.z));
    v.y = Math.min(Math.max(180, mapSize * 1.5), Math.max(8, v.y));
  };

  // Стартовая позиция
  camera.position.set(startCamera.position.x, startCamera.position.y, startCamera.position.z);
  controls.target.set(startCamera.target.x, startCamera.target.y, startCamera.target.z);
  controls.update();

  // Отмена перелёта, если пользователь сам начал двигать камеру
  const onControlStart = () => {
    state.transition = null;
  };
  controls.addEventListener('start', onControlStart);

  const flight = createFlight(camera, domElement, bounds, (active, locked) => {
    if (active && state.mode !== 'freeFly') {
      state.transition = null;
      controls.enabled = false;
      state.mode = 'freeFly';
    } else if (!active) {
      controls.enabled = true;
      state.mode = 'overview';
      // Re-anchor the orbit ahead of the pilot, with room to rotate above ground.
      const dir = camera.getWorldDirection(new THREE.Vector3());
      dir.y = Math.min(-.08, dir.y);
      dir.normalize();
      camera.position.y = Math.max(8, camera.position.y);
      controls.target.copy(camera.position).addScaledVector(dir, Math.max(24, camera.position.y * .8));
      clampTarget(controls.target);
      controls.update();
    }
    onFlight?.(active, locked);
  });

  function flyTo(targetPos, targetLookAt, duration = 0.7) {
    flight.exit();
    const destPos = new THREE.Vector3(targetPos.x, targetPos.y, targetPos.z);
    const destLook = new THREE.Vector3(targetLookAt.x, targetLookAt.y, targetLookAt.z);
    clampCameraPos(destPos);
    clampTarget(destLook);

    if (state.reducedMotion || duration <= 0) {
      state.transition = null;
      camera.position.copy(destPos);
      controls.target.copy(destLook);
      controls.update();
      return;
    }

    state.transition = {
      elapsed: 0,
      duration,
      fromPos: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPos: destPos,
      toTarget: destLook,
    };
  }

  return {
    getMode: () => state.mode,
    setMode(mode) {
      if (mode === 'freeFly') flight.enter();
      else flight.exit();
      return state.mode;
    },
    setReducedMotion(enabled) {
      state.reducedMotion = Boolean(enabled);
      if (state.reducedMotion && state.transition) {
        camera.position.copy(state.transition.toPos);
        controls.target.copy(state.transition.toTarget);
        state.transition = null;
        controls.update();
      }
    },
    focusPoint(x, y, z, distance = 52) {
      const dir = new THREE.Vector3(1, 0.72, 1).normalize();
      flyTo(
        { x: x + dir.x * distance, y: Math.max(18, y + dir.y * distance), z: z + dir.z * distance },
        { x, y: Math.max(4, y * 0.45), z },
        0.7
      );
    },
    resetOverview() {
      flyTo(startCamera.position, startCamera.target, 0.75);
    },
    update(dt) {
      if (state.mode === 'freeFly') return flight.update(dt, state.reducedMotion);
      if (state.transition) {
        state.transition.elapsed += dt;
        const t = Math.min(1, state.transition.elapsed / state.transition.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        camera.position.lerpVectors(state.transition.fromPos, state.transition.toPos, ease);
        controls.target.lerpVectors(state.transition.fromTarget, state.transition.toTarget, ease);
        if (t >= 1) {
          state.transition = null;
        }
      }
      clampTarget(controls.target);
      controls.update();
    },
    dispose() {
      controls.removeEventListener('start', onControlStart);
      flight.dispose();
      controls.dispose();
    },
  };
}
