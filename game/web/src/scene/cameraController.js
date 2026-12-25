import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Управление 3D-камерой: обзорный режим (OrbitControls) и свободный полёт (freeFly),
 * плавный фокус на здание/район, возврат к общему виду, учёт границ карты и reducedMotion.
 */
export function createCameraController(camera, domElement, startCamera, bounds) {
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
    keys: new Set(),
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

  const onKeyDown = (e) => {
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    state.keys.add(e.code);
  };
  const onKeyUp = (e) => {
    state.keys.delete(e.code);
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function flyTo(targetPos, targetLookAt, duration = 0.7) {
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
      state.mode = mode === 'freeFly' ? 'freeFly' : 'overview';
      controls.maxPolarAngle = state.mode === 'freeFly' ? Math.PI * 0.49 : Math.PI / 2 - 0.06;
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
      if (state.transition) {
        state.transition.elapsed += dt;
        const t = Math.min(1, state.transition.elapsed / state.transition.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        camera.position.lerpVectors(state.transition.fromPos, state.transition.toPos, ease);
        controls.target.lerpVectors(state.transition.fromTarget, state.transition.toTarget, ease);
        if (t >= 1) {
          state.transition = null;
        }
      } else if (state.mode === 'freeFly' && state.keys.size > 0) {
        const moveSpeed = 48 * dt;
        const forward = new THREE.Vector3();
        camera.getWorldDirection(forward);
        forward.y = 0;
        forward.normalize();
        const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
        const delta = new THREE.Vector3();

        if (state.keys.has('KeyW') || state.keys.has('ArrowUp')) delta.add(forward);
        if (state.keys.has('KeyS') || state.keys.has('ArrowDown')) delta.sub(forward);
        if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) delta.add(right);
        if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) delta.sub(right);
        if (state.keys.has('KeyE')) delta.y += 0.6;
        if (state.keys.has('KeyQ')) delta.y -= 0.6;

        if (delta.lengthSq() > 0) {
          delta.normalize().multiplyScalar(moveSpeed);
          camera.position.add(delta);
          controls.target.add(delta);
          clampCameraPos(camera.position);
        }
      }

      clampTarget(controls.target);
      controls.update();
    },
    dispose() {
      controls.removeEventListener('start', onControlStart);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      controls.dispose();
    },
  };
}
