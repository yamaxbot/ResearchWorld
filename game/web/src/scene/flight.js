import * as THREE from 'three';

const movement = new Set([
  'KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
  'Space','KeyE','KeyQ','KeyC','ShiftLeft','ShiftRight',
]);

export function createFlight(camera, canvas, bounds, onChange) {
  const keys = new Set();
  const view = new THREE.Euler(0, 0, 0, 'YXZ');
  const velocity = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const right = new THREE.Vector3();
  const clamp = THREE.MathUtils.clamp;
  const maxHeight = Math.max(240, bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 1.5;
  let active = false, locked = false, drag = null, speed = 48;
  const has = (...codes) => codes.some(code => keys.has(code)) ? 1 : 0;

  function stop() {
    keys.clear();
    velocity.set(0, 0, 0);
    drag = null;
  }

  function exit() {
    if (!active) return;
    active = false;
    locked = false;
    stop();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    delete canvas.dataset.flying;
    onChange(false);
  }

  function lockChange() {
    if (document.pointerLockElement === canvas) {
      if (!active) return document.exitPointerLock();
      locked = true;
      onChange(true, true);
    } else if (locked) exit();
  }

  function enter() {
    if (active) return;
    active = true;
    canvas.dataset.flying = 'true';
    canvas.tabIndex = -1;
    canvas.focus({preventScroll:true});
    view.setFromQuaternion(camera.quaternion, 'YXZ');
    view.z = 0;
    onChange(true, false);
    // Embedded browsers may deny pointer lock. Drag-to-look always works there.
    try {
      canvas.requestPointerLock?.()?.catch(() => {});
    } catch { /* drag mode */ }
  }

  function look(dx, dy) {
    view.y -= dx * .0022;
    view.x = clamp(view.x - dy * .0022, -1.545, 1.545);
    camera.quaternion.setFromEuler(view);
  }

  function onMouse(e) {
    if (active && locked) look(e.movementX, e.movementY);
  }
  function down(e) {
    if (!active || locked || e.button !== 0) return;
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY};
    canvas.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (!active || locked || drag?.id !== e.pointerId) return;
    look(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
  }
  function up() { drag = null; }
  function wheel(e) {
    if (!active || e.ctrlKey) return;
    e.preventDefault();
    speed = clamp(speed * Math.pow(1.22, -Math.sign(e.deltaY)), 8, 125);
  }
  function keydown(e) {
    if (!active || e.ctrlKey || e.altKey || e.metaKey || !movement.has(e.code)) return;
    e.preventDefault();
    keys.add(e.code);
  }
  function keyup(e) { keys.delete(e.code); }

  function update(dt, reduced) {
    if (!active) return;
    // The forward vector includes pitch. Strafing never introduces roll or lift.
    camera.getWorldDirection(desired);
    desired.multiplyScalar(has('KeyW','ArrowUp') - has('KeyS','ArrowDown'));
    right.set(Math.cos(view.y), 0, -Math.sin(view.y));
    desired.addScaledVector(right, has('KeyD','ArrowRight') - has('KeyA','ArrowLeft'));
    desired.y += has('Space','KeyE') - has('KeyQ','KeyC');
    const boost = has('ShiftLeft','ShiftRight') ? 2.6 : 1;
    desired.normalize().multiplyScalar(speed * boost);
    velocity.lerp(desired, reduced ? 1 : 1 - Math.exp(-14 * dt));
    const p = camera.position.addScaledVector(velocity, dt);
    p.x = clamp(p.x, bounds.minX, bounds.maxX);
    p.z = clamp(p.z, bounds.minZ, bounds.maxZ);
    p.y = clamp(p.y, 2.3, maxHeight);
  }

  const listeners = [
    [document,'pointerlockchange',lockChange], [document,'mousemove',onMouse],
    [canvas,'pointerdown',down], [canvas,'pointermove',move], [canvas,'lostpointercapture',up],
    [canvas,'wheel',wheel], [window,'keydown',keydown], [window,'keyup',keyup],
    [window,'blur',exit], [document,'visibilitychange',stop],
  ];
  for (const [element,name,fn] of listeners) element.addEventListener(name,fn,{passive:false});
  return {
    enter, exit, update,
    dispose() {
      exit();
      for (const [element,name,fn] of listeners) element.removeEventListener(name,fn);
    },
  };
}
