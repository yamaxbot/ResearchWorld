import * as THREE from 'three';
import { buildLandscape } from './landscape.js';

/**
 * Построение 3D-окружения демо-города: земля, асфальт, разметка, тротуары,
 * парки с low-poly деревьями/скамьями/фонарями, парковочные карманы и таблички районов.
 * Декоративные объекты не добавляются в selectableRegistry.
 */

function createDistrictSignSprite(text, accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');

  // Скруглённая тёмная плашка с акцентной полосой
  ctx.fillStyle = 'rgba(15, 22, 34, 0.88)';
  ctx.beginPath();
  ctx.roundRect(8, 12, 496, 88, 22);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.fillRect(24, 34, 10, 44);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = '600 30px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 48, 57, 440);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(30, 6.6, 1);
  sprite.renderOrder = 5;
  return sprite;
}

function createLowPolyTree(x, z, scale = 1.0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.92, flatShading: true });
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x4b7c54, roughness: 0.88, flatShading: true });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.32 * scale, 2.2 * scale, 6), trunkMat);
  trunk.position.y = 1.1 * scale;
  trunk.castShadow = true;
  g.add(trunk);

  const crown1 = new THREE.Mesh(new THREE.ConeGeometry(1.7 * scale, 3.2 * scale, 7), foliageMat);
  crown1.position.y = 3.2 * scale;
  crown1.castShadow = true;
  g.add(crown1);

  const crown2 = new THREE.Mesh(new THREE.ConeGeometry(1.25 * scale, 2.4 * scale, 7), foliageMat);
  crown2.position.y = 4.8 * scale;
  crown2.castShadow = true;
  g.add(crown2);

  return g;
}

function createStreetLamp(x, z, lampBulbMat) {
  const g = new THREE.Group();
  g.position.set(x, 0.15, z);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.6, metalness: 0.3 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.4, 6), poleMat);
  pole.position.y = 2.7;
  pole.castShadow = true;
  g.add(pole);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.2, 0.35), poleMat);
  head.position.set(0.25, 5.4, 0);
  g.add(head);

  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.25), lampBulbMat);
  bulb.position.set(0.3, 5.26, 0);
  g.add(bulb);

  return g;
}

function createBench(x, z, ry = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0.16, z);
  g.rotation.y = ry;
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6443, roughness: 0.9 });
  const leg = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.7 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.55), wood);
  seat.position.y = 0.45;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.4, 0.1), wood);
  back.position.set(0, 0.72, -0.24);
  g.add(back);
  for (const lx of [-0.75, 0.75]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 0.48), leg);
    l.position.set(lx, 0.22, 0);
    g.add(l);
  }
  return g;
}

export function buildCityEnvironment(bundle) {
  const root = new THREE.Group();
  root.name = 'city_environment';

  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffd27d,
    emissiveIntensity: 0.1,
    roughness: 0.4,
  });

  // 1. Базовая земля (подложка города)
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x99b589, roughness: 0.96 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(560, 560), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  root.add(ground);

  // 2. Асфальтовые дороги (центральный крест + внешнее кольцо + заезды парковок)
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x3c434d, roughness: 0.92 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.8 });

  const addRoad = (w, d, x, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), roadMat);
    mesh.position.set(x, 0.01, z);
    mesh.receiveShadow = true;
    root.add(mesh);
  };

  // Центральный крест (ширина 10 м)
  addRoad(10, 178, 0, 0);
  addRoad(178, 10, 0, 0);
  // Внешнее кольцо (±84, ширина 10 м)
  addRoad(178, 10, 0, -84);
  addRoad(178, 10, 0, 84);
  addRoad(10, 178, -84, 0);
  addRoad(10, 178, 84, 0);

  // Пунктирная осевая разметка на проспектах
  for (let p = -74; p <= 74; p += 10) {
    if (Math.abs(p) < 8) continue;
    const d1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 4.2), lineMat);
    d1.position.set(0, 0.06, p);
    root.add(d1);

    const d2 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.02, 0.24), lineMat);
    d2.position.set(p, 0.06, 0);
    root.add(d2);
  }

  // Зебры у центрального перекрёстка и на всех 4 квартальных пешеходных переходах
  const drawZebraAlongZ = (cx, cz) => {
    for (let s = -3.4; s <= 3.4; s += 1.35) {
      const z = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.02, 2.4), lineMat);
      z.position.set(cx + s, 0.065, cz);
      root.add(z);
    }
  };
  const drawZebraAlongX = (cx, cz) => {
    for (let s = -3.4; s <= 3.4; s += 1.35) {
      const z = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.02, 0.65), lineMat);
      z.position.set(cx, 0.065, cz + s);
      root.add(z);
    }
  };
  drawZebraAlongZ(0, -7);
  drawZebraAlongZ(0, 7);
  drawZebraAlongX(-7, 0);
  drawZebraAlongX(7, 0);
  // Квартальные переходы, соответствующие рёбрам pedestrianGraph (|X|=36 на Z=0 и |Z|=58 на X=0)
  drawZebraAlongX(-36, 0);
  drawZebraAlongX(36, 0);
  drawZebraAlongZ(0, -58);
  drawZebraAlongZ(0, 58);

  // 3. Квартальные плиты / тротуары для 4 районов (от ±5 до ±79, приподняты на 0.15 м)
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xc9cdd1, roughness: 0.92 });
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x7ba374, roughness: 0.94 });

  for (const d of bundle.districts) {
    const { sx, sz } = d.quadrant;
    // Тротуарная подложка квартала 74×74 (от 5 до 79)
    const block = new THREE.Mesh(new THREE.BoxGeometry(74, 0.16, 74), sidewalkMat);
    block.position.set(sx * 42, 0.08, sz * 42);
    block.receiveShadow = true;
    root.add(block);

    // Внутренний газон квартала 68×68 (от 8 до 76)
    const inner = new THREE.Mesh(new THREE.BoxGeometry(68, 0.04, 68), lawnMat);
    inner.position.set(sx * 42, 0.17, sz * 42);
    inner.receiveShadow = true;
    root.add(inner);

    // Парковая площадь в углу квартала у центра
    const parkPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(17, 0.08, 17),
      new THREE.MeshStandardMaterial({ color: 0x679462, roughness: 0.95 })
    );
    parkPlinth.position.set(sx * 17.5, 0.2, sz * 17.5);
    parkPlinth.receiveShadow = true;
    root.add(parkPlinth);

    // Деревья и скамейки в парке (вне диагональной дорожки p_in → p_park)
    root.add(createLowPolyTree(sx * 11.5, sz * 17.5, 1.05));
    root.add(createLowPolyTree(sx * 22, sz * 13.5, 0.9));
    root.add(createLowPolyTree(sx * 13.5, sz * 22, 1.15));
    root.add(createLowPolyTree(sx * 23, sz * 23, 0.85));
    root.add(createBench(sx * 18, sz * 15, sz < 0 ? 0 : Math.PI));
    root.add(createBench(sx * 15, sz * 18, sx < 0 ? Math.PI / 2 : -Math.PI / 2));

    // Уличные фонари вдоль главных проспектов
    for (const pos of [20, 48, 70]) {
      root.add(createStreetLamp(sx * pos, sz * 6.5, lampBulbMat));
      root.add(createStreetLamp(sx * 6.5, sz * pos, lampBulbMat));
    }

    // Аккуратная табличка района
    const sign = createDistrictSignSprite(d.name, d.accentColor);
    sign.position.set(d.labelPos.x, 34, d.labelPos.z);
    root.add(sign);
  }

  // 4. 4 парковки с асфальтом, разметкой мест и заездом с проспекта
  const parkingAsphaltMat = new THREE.MeshStandardMaterial({ color: 0x454d58, roughness: 0.9 });
  for (const lot of bundle.parkingLots) {
    const lotMesh = new THREE.Mesh(new THREE.BoxGeometry(lot.width, 0.06, lot.depth), parkingAsphaltMat);
    lotMesh.position.set(lot.center.x, 0.2, lot.center.z);
    lotMesh.receiveShadow = true;
    root.add(lotMesh);

    // Заезд с дороги Z = 0
    const sz = Math.sign(lot.center.z);
    const driveway = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.07, 5.5), parkingAsphaltMat);
    driveway.position.set(lot.center.x, 0.14, sz * 7.2);
    driveway.receiveShadow = true;
    root.add(driveway);

    // Разметка каждого парковочного места
    for (const slot of lot.slots) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.02, 0.14), lineMat);
      frame.position.set(slot.x, 0.24, slot.z - 1.9);
      root.add(frame);
      const frame2 = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.02, 0.14), lineMat);
      frame2.position.set(slot.x, 0.24, slot.z + 1.9);
      root.add(frame2);
    }
  }

  const landscape = buildLandscape();
  root.add(landscape.group);

  return {
    group: root,
    setNightMode(isNight) {
      lampBulbMat.emissiveIntensity = isNight ? 1.8 : 0.1;
      groundMat.color.setHex(isNight ? 0x263e34 : 0x99b589);
      lawnMat.color.setHex(isNight ? 0x2d4a36 : 0x7ba374);
      landscape.setNightMode(isNight);
    },
    dispose() {
      // Geometry/materials are shared by instances: release each GPU resource once.
      const geometries = new Set();
      const materials = new Set();
      const textures = new Set();
      root.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) {
          for (const mat of Array.isArray(object.material) ? object.material : [object.material]) materials.add(mat);
        }
        if (object.isInstancedMesh) object.dispose();
      });
      for (const mat of materials) {
        if (mat.map) textures.add(mat.map);
        mat.dispose();
      }
      for (const texture of textures) texture.dispose();
      for (const geometry of geometries) geometry.dispose();
      root.removeFromParent();
    },
  };
}
