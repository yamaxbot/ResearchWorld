import * as THREE from 'three';

/**
 * Выбор аналитического здания (pickTechnology) с защитой от drag камеры и кликов по UI.
 * В selectableRegistry попадают только аналитические здания (не дороги, машины, люди или деревья).
 */
export function pickTechnology(pointerNDC, camera, selectableRegistry) {
  if (!selectableRegistry || selectableRegistry.length === 0) return null;
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(selectableRegistry, true);
  if (hits.length === 0) return null;

  let obj = hits[0].object;
  while (obj) {
    if (obj.userData && obj.userData.technologyId) {
      return obj.userData.technologyId;
    }
    obj = obj.parent;
  }
  return null;
}

export function attachScenePicker(domElement, camera, getSelectableRegistry, callbacks) {
  let downX = 0;
  let downY = 0;
  let isPointerDownOnCanvas = false;
  let lastHoverId = null;

  const toNDC = (e) => {
    const rect = domElement.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: -((e.clientY - rect.top) / rect.height) * 2 + 1,
    };
  };

  const onPointerDown = (e) => {
    if (domElement.dataset.flying || e.button !== 0 || e.target !== domElement) return;
    isPointerDownOnCanvas = true;
    downX = e.clientX;
    downY = e.clientY;
  };

  const onPointerMove = (e) => {
    if (domElement.dataset.flying || e.target !== domElement) {
      if (lastHoverId !== null) {
        lastHoverId = null;
        domElement.style.cursor = 'grab';
        callbacks.onHover?.(null, e.clientX, e.clientY);
      }
      return;
    }
    const techId = pickTechnology(toNDC(e), camera, getSelectableRegistry());
    domElement.style.cursor = techId ? 'pointer' : 'grab';
    if (techId !== lastHoverId || techId !== null) {
      lastHoverId = techId;
      callbacks.onHover?.(techId, e.clientX, e.clientY);
    }
  };

  const onPointerUp = (e) => {
    if (domElement.dataset.flying || !isPointerDownOnCanvas || e.button !== 0) return;
    isPointerDownOnCanvas = false;
    // Защита от drag: смещение > 5px считается вращением камеры, а не кликом по зданию
    const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (dist > 5 || e.target !== domElement) return;

    const techId = pickTechnology(toNDC(e), camera, getSelectableRegistry());
    if (techId) {
      callbacks.onSelect?.(techId);
    }
  };

  domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  return {
    dispose() {
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    },
  };
}
