import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, VEHICLE_COLORS } from '../palette.js';
import { getSolidMaterial } from '../materials.js';

/**
 * Помощник: скошенный бокс (для кабины / капота машины).
 * Низ на y = 0, верх на y = h.
 */
function createTaperedBox(wBot, dBot, wTop, dTop, h, shiftZ = 0, cx = 0, yBot = 0, cz = 0) {
  const geom = new THREE.BoxGeometry(1, 1, 1);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0) {
      pos.setXYZ(i, x * wTop + cx, yBot + h, z * dTop + cz + shiftZ);
    } else {
      pos.setXYZ(i, x * wBot + cx, yBot, z * dBot + cz);
    }
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

function createBox(w, h, d, cx = 0, cy = 0, cz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(cx, cy, cz);
  return g;
}

/**
 * Колесо как отдельный дочерний Group (pivot строго в центре оси колеса),
 * чтобы в игре достаточно было крутить wheel.rotation.x += speed * dt.
 */
function createWheelMesh(name, radius, width, x, y, z) {
  const wheel = new THREE.Group();
  wheel.name = name;
  wheel.position.set(x, y, z);

  const tireMat = getSolidMaterial(PALETTE.tire, { roughness: 0.92, name: 'tire' });
  const rimMat = getSolidMaterial(PALETTE.rim, { roughness: 0.35, metalness: 0.55, name: 'rim' });

  // 8-гранная шина (16+16 = 32 tris) + 6-гранный диск (24 tris) => 56 tris/колесо
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 8);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheel.add(tire);

  const rimGeo = new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, width + 0.025, 6);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheel.add(rim);

  return wheel;
}

/**
 * Сборщик кузова машины: объединяет статичные детали по материалам (минимум draw calls),
 * а 4 колеса добавляет как отдельные дочерние объекты.
 */
class VehicleAssembler {
  constructor(name, bodyHex, accentHex) {
    this.name = name;
    this.buckets = new Map();
    this.wheels = [];
    this.mats = {
      body: getSolidMaterial(bodyHex, { roughness: 0.45, metalness: 0.2, name: 'car_body' }),
      accent: getSolidMaterial(accentHex, { roughness: 0.72, metalness: 0.1, name: 'car_accent' }),
      white: getSolidMaterial(PALETTE.carWhite, { roughness: 0.5, metalness: 0.1, name: 'car_white' }),
      glass: getSolidMaterial(PALETTE.glassTint, { roughness: 0.18, metalness: 0.35, name: 'car_glass' }),
      bumper: getSolidMaterial(PALETTE.metalDark, { roughness: 0.8, name: 'car_bumper' }),
      headlight: getSolidMaterial(PALETTE.headlight, { roughness: 0.2, emissive: PALETTE.headlight, emissiveIntensity: 0.18, nightBoost: 1.5, name: 'headlight' }),
      taillight: getSolidMaterial(PALETTE.taillight, { roughness: 0.25, emissive: PALETTE.taillight, emissiveIntensity: 0.18, nightBoost: 1.1, name: 'taillight' }),
      sirenRed: getSolidMaterial(PALETTE.sirenRed, { roughness: 0.25, emissive: PALETTE.sirenRed, emissiveIntensity: 0.35, nightBoost: 1.4, name: 'siren_red' }),
      sirenBlue: getSolidMaterial(PALETTE.sirenBlue, { roughness: 0.25, emissive: PALETTE.sirenBlue, emissiveIntensity: 0.35, nightBoost: 1.4, name: 'siren_blue' }),
      taxiSign: getSolidMaterial(PALETTE.carTaxi, { roughness: 0.35, emissive: PALETTE.carTaxi, emissiveIntensity: 0.25, nightBoost: 1.2, name: 'taxi_sign' }),
    };
  }

  add(matKey, geom) {
    const g = geom.index ? geom.toNonIndexed() : geom;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!this.buckets.has(matKey)) this.buckets.set(matKey, []);
    this.buckets.get(matKey).push(g);
  }

  addLights(w, yFront, zFront, yRear, zRear, lightW = 0.32, lightH = 0.14) {
    const lx = w * 0.35;
    this.add('headlight', createBox(lightW, lightH, 0.06, -lx, yFront, zFront));
    this.add('headlight', createBox(lightW, lightH, 0.06, lx, yFront, zFront));
    this.add('taillight', createBox(lightW, lightH, 0.06, -lx, yRear, zRear));
    this.add('taillight', createBox(lightW, lightH, 0.06, lx, yRear, zRear));
  }

  addWheels(trackHalf, wheelBaseFront, wheelBaseRear, radius, width) {
    this.wheels.push(
      createWheelMesh('wheel_FL', radius, width, -trackHalf, radius, wheelBaseFront),
      createWheelMesh('wheel_FR', radius, width, trackHalf, radius, wheelBaseFront),
      createWheelMesh('wheel_RL', radius, width, -trackHalf, radius, wheelBaseRear),
      createWheelMesh('wheel_RR', radius, width, trackHalf, radius, wheelBaseRear),
    );
  }

  build() {
    const root = new THREE.Group();
    root.name = this.name;

    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'body';
    for (const [matKey, geoms] of this.buckets.entries()) {
      if (!geoms.length) continue;
      const merged = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false);
      const mesh = new THREE.Mesh(merged, this.mats[matKey]);
      mesh.name = `${this.name}_${matKey}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bodyGroup.add(mesh);
    }
    root.add(bodyGroup);
    for (const w of this.wheels) root.add(w);

    // Строгое выравнивание по Y = 0
    const box = new THREE.Box3().setFromObject(root);
    if (Math.abs(box.min.y) > 0.0005) {
      root.children.forEach((c) => { c.position.y -= box.min.y; });
    }
    return root;
  }
}

/**
 * 10 разных моделей машин (перед смотрит строго по +Z, 4 отдельных колеса).
 */
const VEHICLE_SPECS = [
  // 01: Компактный хэтчбек
  {
    name: 'Компактный хэтчбек',
    kind: 'Хэтчбек',
    defaultColor: 0,
    build(a) {
      a.add('body', createBox(1.66, 0.54, 3.55, 0, 0.56, 0));
      a.add('body', createTaperedBox(1.56, 2.35, 1.32, 1.72, 0.58, -0.18, 0, 0.83, -0.22));
      a.add('glass', createTaperedBox(1.58, 2.05, 1.36, 1.56, 0.44, -0.14, 0, 0.88, -0.2));
      a.add('bumper', createBox(1.68, 0.2, 0.14, 0, 0.36, 1.78));
      a.add('bumper', createBox(1.68, 0.2, 0.14, 0, 0.36, -1.78));
      a.addLights(1.66, 0.62, 1.79, 0.65, -1.79, 0.3, 0.15);
      a.addWheels(0.78, 1.08, -1.08, 0.31, 0.22);
    },
  },
  // 02: Городской седан
  {
    name: 'Городской седан',
    kind: 'Седан',
    defaultColor: 1,
    build(a) {
      a.add('body', createBox(1.76, 0.54, 4.32, 0, 0.57, 0));
      a.add('body', createTaperedBox(1.64, 2.25, 1.34, 1.48, 0.54, -0.06, 0, 0.84, -0.14));
      a.add('glass', createTaperedBox(1.66, 1.98, 1.38, 1.34, 0.42, -0.05, 0, 0.88, -0.14));
      a.add('bumper', createBox(1.78, 0.2, 0.14, 0, 0.36, 2.17));
      a.add('bumper', createBox(1.78, 0.2, 0.14, 0, 0.36, -2.17));
      a.add('bumper', createBox(0.84, 0.18, 0.06, 0, 0.56, 2.17));
      a.addLights(1.76, 0.62, 2.18, 0.64, -2.18, 0.34, 0.14);
      a.addWheels(0.82, 1.32, -1.32, 0.33, 0.23);
    },
  },
  // 03: Универсал
  {
    name: 'Семейный универсал',
    kind: 'Универсал',
    defaultColor: 2,
    build(a) {
      a.add('body', createBox(1.78, 0.56, 4.58, 0, 0.58, 0));
      a.add('body', createTaperedBox(1.68, 2.95, 1.44, 2.38, 0.56, -0.2, 0, 0.86, -0.45));
      a.add('glass', createTaperedBox(1.7, 2.68, 1.48, 2.2, 0.42, -0.18, 0, 0.91, -0.44));
      // Рейлинги на крыше
      a.add('bumper', createBox(0.06, 0.06, 2.0, -0.58, 1.45, -0.62));
      a.add('bumper', createBox(0.06, 0.06, 2.0, 0.58, 1.45, -0.62));
      a.add('bumper', createBox(1.8, 0.2, 0.14, 0, 0.37, 2.3));
      a.add('bumper', createBox(1.8, 0.2, 0.14, 0, 0.37, -2.3));
      a.addLights(1.78, 0.64, 2.31, 0.66, -2.31, 0.34, 0.15);
      a.addWheels(0.84, 1.4, -1.38, 0.34, 0.23);
    },
  },
  // 04: Кроссовер
  {
    name: 'Городской кроссовер',
    kind: 'Кроссовер',
    defaultColor: 6,
    build(a) {
      a.add('body', createBox(1.88, 0.62, 4.35, 0, 0.68, 0));
      a.add('body', createTaperedBox(1.76, 2.65, 1.48, 1.98, 0.6, -0.16, 0, 0.99, -0.28));
      a.add('glass', createTaperedBox(1.78, 2.38, 1.52, 1.82, 0.46, -0.14, 0, 1.04, -0.28));
      // Тёмный пластиковый обвес по низу
      a.add('bumper', createBox(1.92, 0.18, 4.44, 0, 0.42, 0));
      a.addLights(1.88, 0.76, 2.2, 0.78, -2.2, 0.34, 0.16);
      a.addWheels(0.88, 1.32, -1.32, 0.38, 0.26);
    },
  },
  // 05: Внедорожник
  {
    name: 'Рамный внедорожник',
    kind: 'Внедорожник',
    defaultColor: 5,
    build(a) {
      a.add('body', createBox(1.96, 0.68, 4.6, 0, 0.78, 0));
      a.add('body', createTaperedBox(1.86, 3.05, 1.72, 2.8, 0.68, -0.1, 0, 1.12, -0.45));
      a.add('glass', createTaperedBox(1.88, 2.75, 1.76, 2.55, 0.5, -0.08, 0, 1.18, -0.44));
      // Запасное колесо на задней двери + багажник на крыше
      a.add('bumper', createBox(0.68, 0.68, 0.26, 0, 0.98, -2.38));
      a.add('bumper', createBox(1.45, 0.08, 2.1, 0, 1.84, -0.55));
      a.add('bumper', createBox(2.0, 0.26, 0.22, 0, 0.48, 2.34));
      a.add('bumper', createBox(2.0, 0.26, 0.22, 0, 0.48, -2.34));
      a.addLights(1.96, 0.84, 2.33, 0.84, -2.33, 0.32, 0.18);
      a.addWheels(0.92, 1.42, -1.42, 0.43, 0.3);
    },
  },
  // 06: Спорткар
  {
    name: 'Низкий спорткар',
    kind: 'Спорткар',
    defaultColor: 7,
    build(a) {
      a.add('body', createBox(1.92, 0.44, 4.42, 0, 0.48, 0));
      a.add('body', createTaperedBox(1.68, 2.05, 1.24, 1.15, 0.44, -0.12, 0, 0.7, -0.2));
      a.add('glass', createTaperedBox(1.7, 1.82, 1.28, 1.02, 0.34, -0.1, 0, 0.74, -0.2));
      // Задний спойлер
      a.add('accent', createBox(1.82, 0.07, 0.32, 0, 0.92, -2.02));
      a.add('bumper', createBox(0.1, 0.22, 0.18, -0.58, 0.78, -2.02));
      a.add('bumper', createBox(0.1, 0.22, 0.18, 0.58, 0.78, -2.02));
      a.add('bumper', createBox(1.94, 0.14, 0.16, 0, 0.28, 2.22));
      a.addLights(1.92, 0.54, 2.23, 0.56, -2.23, 0.38, 0.12);
      a.addWheels(0.88, 1.36, -1.32, 0.32, 0.26);
    },
  },
  // 07: Грузовой фургон
  {
    name: 'Грузовой фургон',
    kind: 'Фургон',
    defaultColor: 4,
    build(a) {
      // Капот + высокий цельнометаллический кузов
      a.add('body', createBox(1.94, 0.72, 1.15, 0, 0.74, 2.05));
      a.add('body', createBox(1.98, 1.72, 4.15, 0, 1.24, -0.45));
      // Лобовое и боковые стёкла кабины
      a.add('glass', createBox(1.8, 0.64, 1.25, 0, 1.56, 1.15));
      a.add('bumper', createBox(2.0, 0.26, 0.18, 0, 0.44, 2.65));
      a.add('bumper', createBox(2.0, 0.26, 0.18, 0, 0.44, -2.55));
      a.add('accent', createBox(2.01, 0.2, 3.8, 0, 0.95, -0.5));
      a.addLights(1.94, 0.74, 2.65, 0.78, -2.55, 0.32, 0.18);
      a.addWheels(0.9, 1.55, -1.55, 0.38, 0.26);
    },
  },
  // 08: Такси
  {
    name: 'Городское такси',
    kind: 'Такси',
    defaultColor: 9,
    build(a) {
      a.add('body', createBox(1.76, 0.54, 4.3, 0, 0.57, 0));
      a.add('body', createTaperedBox(1.64, 2.3, 1.34, 1.52, 0.56, -0.06, 0, 0.84, -0.14));
      a.add('glass', createTaperedBox(1.66, 2.02, 1.38, 1.36, 0.42, -0.05, 0, 0.89, -0.14));
      // Шашка такси на крыше + боковая полоса
      a.add('taxiSign', createBox(0.56, 0.18, 0.26, 0, 1.49, -0.15));
      a.add('bumper', createBox(1.79, 0.12, 3.6, 0, 0.62, 0));
      a.add('bumper', createBox(1.78, 0.2, 0.14, 0, 0.36, 2.16));
      a.add('bumper', createBox(1.78, 0.2, 0.14, 0, 0.36, -2.16));
      a.addLights(1.76, 0.62, 2.17, 0.64, -2.17, 0.34, 0.14);
      a.addWheels(0.82, 1.32, -1.32, 0.33, 0.23);
    },
  },
  // 09: Полицейская машина
  {
    name: 'Полицейский патруль',
    kind: 'Спецтранспорт',
    defaultColor: 3,
    fixedColors: { body: PALETTE.carPoliceBlue, accent: PALETTE.carWhite },
    build(a) {
      a.add('body', createBox(1.8, 0.56, 4.46, 0, 0.58, 0));
      a.add('white', createBox(1.82, 0.54, 1.9, 0, 0.59, -0.1));
      a.add('white', createTaperedBox(1.66, 2.32, 1.38, 1.56, 0.56, -0.06, 0, 0.86, -0.14));
      a.add('glass', createTaperedBox(1.68, 2.04, 1.42, 1.4, 0.42, -0.05, 0, 0.91, -0.14));
      // Красно-синяя мигалка на крыше
      a.add('sirenRed', createBox(0.46, 0.14, 0.22, -0.26, 1.49, -0.1));
      a.add('sirenBlue', createBox(0.46, 0.14, 0.22, 0.26, 1.49, -0.1));
      // Кенгурятник спереди
      a.add('bumper', createBox(1.82, 0.22, 0.18, 0, 0.38, 2.26));
      a.add('bumper', createBox(1.0, 0.36, 0.12, 0, 0.58, 2.32));
      a.add('bumper', createBox(1.82, 0.22, 0.14, 0, 0.38, -2.24));
      a.addLights(1.8, 0.64, 2.25, 0.66, -2.25, 0.34, 0.14);
      a.addWheels(0.84, 1.36, -1.36, 0.34, 0.24);
    },
  },
  // 10: Городской автобус
  {
    name: 'Городской автобус',
    kind: 'Автобус',
    defaultColor: 1,
    build(a) {
      a.add('body', createBox(2.38, 2.25, 8.2, 0, 1.58, 0));
      // Панорамная полоса окон вокруг всего автобуса
      a.add('glass', createBox(2.42, 0.92, 7.6, 0, 1.98, 0.15));
      a.add('glass', createBox(2.16, 1.0, 0.1, 0, 1.94, 4.11));
      // Акцентная полоса и кондиционер на крыше
      a.add('accent', createBox(2.41, 0.22, 8.22, 0, 1.05, 0));
      a.add('white', createBox(1.4, 0.28, 2.4, 0, 2.84, -0.4));
      a.add('bumper', createBox(2.42, 0.28, 0.16, 0, 0.58, 4.14));
      a.add('bumper', createBox(2.42, 0.28, 0.16, 0, 0.58, -4.14));
      a.addLights(2.38, 0.86, 4.12, 0.92, -4.12, 0.38, 0.18);
      a.addWheels(1.08, 2.55, -2.45, 0.46, 0.3);
    },
  },
];

/** Экспортируемый каталог 10 машин */
export const VEHICLE_CATALOG = VEHICLE_SPECS.map((spec, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  const id = `vehicles/car_${num}`;
  return {
    id,
    shortId: `car_${num}`,
    name: spec.name,
    category: 'vehicles',
    kind: spec.kind,
    defaultScheme: spec.defaultColor,
    create(schemeIdx = spec.defaultColor) {
      const paletteItem = VEHICLE_COLORS[schemeIdx % VEHICLE_COLORS.length];
      // При ручной смене расцветки перекрашиваем даже спецтранспорт, по умолчанию — фирменный цвет
      const useFixed = spec.fixedColors && schemeIdx === spec.defaultColor;
      const bodyHex = useFixed ? spec.fixedColors.body : paletteItem.body;
      const accentHex = useFixed ? spec.fixedColors.accent : paletteItem.accent;

      const assembler = new VehicleAssembler(`car_${num}`, bodyHex, accentHex);
      spec.build(assembler);
      const group = assembler.build();
      group.userData = { id, name: spec.name, kind: spec.kind };
      return group;
    },
  };
});
