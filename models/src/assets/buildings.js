import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILDING_COLOR_SCHEMES, PALETTE } from '../palette.js';
import { getFacadeMaterial, getSolidMaterial } from '../materials.js';

const FLOOR_H = 3.0;
const TILE_W = 12.0; // 4 окна по 3м на 1 тайл текстуры
const TILE_H = 12.0; // 4 этажа по 3м на 1 тайл текстуры

/**
 * Создаёт BoxGeometry с мировыми UV на боковых гранях (окна не растягиваются).
 * Верхняя и нижняя грани свёрнуты в точку угла стены, чтобы на крыше не было окон.
 */
function createWorldUVBox(w, h, d, cx = 0, cy = 0, cz = 0, tileW = TILE_W, tileH = TILE_H) {
  const geom = new THREE.BoxGeometry(w, h, d);
  const uv = geom.attributes.uv;
  // Порядок граней BoxGeometry: +X, -X, +Y, -Y, +Z, -Z (по 4 вершины на грань)
  const scaleFace = (faceIdx, uScale, vScale) => {
    const start = faceIdx * 4;
    for (let i = 0; i < 4; i++) {
      uv.setXY(start + i, uv.getX(start + i) * uScale, uv.getY(start + i) * vScale);
    }
  };
  scaleFace(0, d / tileW, h / tileH); // +X
  scaleFace(1, d / tileW, h / tileH); // -X
  scaleFace(2, 0.01, 0.01);           // +Y (крыша — без окон)
  scaleFace(3, 0.01, 0.01);           // -Y (низ — без окон)
  scaleFace(4, w / tileW, h / tileH); // +Z
  scaleFace(5, w / tileW, h / tileH); // -Z
  uv.needsUpdate = true;

  geom.translate(cx, cy, cz);
  return geom;
}

function createSolidBox(w, h, d, cx = 0, cy = 0, cz = 0, ry = 0) {
  const geom = new THREE.BoxGeometry(w, h, d);
  if (ry) geom.rotateY(ry);
  geom.translate(cx, cy, cz);
  return geom;
}

function createCylinder(rTop, rBot, h, segs, cx = 0, cy = 0, cz = 0) {
  const geom = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  geom.translate(cx, cy, cz);
  return geom;
}

/** Двускатная крыша (призма вдоль X) */
function createGableRoof(w, h, d, cx = 0, yBot = 0, cz = 0) {
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, 0);
  shape.lineTo(d / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  geom.rotateY(Math.PI / 2);
  geom.translate(cx - w / 2, yBot, cz);
  return geom;
}

/** Скошенная односкатная/современная крыша */
function createSlopedCap(w, h, d, cx = 0, yBot = 0, cz = 0) {
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, 0);
  shape.lineTo(d / 2, 0);
  shape.lineTo(d / 2, h);
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  geom.rotateY(Math.PI / 2);
  geom.translate(cx - w / 2, yBot, cz);
  return geom;
}

/**
 * Помощник для сборки здания с минимальным числом draw calls:
 * объединяет все геометрии одного материала через mergeGeometries.
 */
class BuildingAssembler {
  constructor(name, scheme, facadeType, seed) {
    this.name = name;
    this.scheme = scheme;
    this.buckets = new Map();

    this.mats = {
      facade: getFacadeMaterial(facadeType, scheme.primary, scheme.accent, seed),
      facadeAlt: getFacadeMaterial(facadeType === 'ribbon' ? 'grid' : 'ribbon', scheme.secondary, scheme.accent, seed + 17),
      wall: getSolidMaterial(scheme.primary, { roughness: 0.9, name: 'wall' }),
      secondary: getSolidMaterial(scheme.secondary, { roughness: 0.88, name: 'secondary' }),
      accent: getSolidMaterial(scheme.accent, { roughness: 0.82, name: 'accent' }),
      base: getSolidMaterial(scheme.base, { roughness: 0.92, name: 'base' }),
      roof: getSolidMaterial(scheme.roof, { roughness: 0.9, name: 'roof' }),
      metal: getSolidMaterial(PALETTE.metalSilver, { roughness: 0.45, metalness: 0.35, name: 'metal' }),
      glass: getSolidMaterial(PALETTE.glassDark, { roughness: 0.25, metalness: 0.2, emissive: 0xffe0a3, emissiveIntensity: 0.05, nightBoost: 0.55, name: 'shop_glass' }),
    };
  }

  add(matKey, geom) {
    // Приводим геометрию к non-indexed с position/normal/uv для безопасного mergeGeometries
    const g = geom.index ? geom.toNonIndexed() : geom;
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    if (!this.buckets.has(matKey)) this.buckets.set(matKey, []);
    this.buckets.get(matKey).push(g);
  }

  /** Основная жилая/офисная секция с окнами */
  addSection(w, floors, d, cx = 0, yBot = 0, cz = 0, altFacade = false) {
    const h = floors * FLOOR_H;
    this.add(altFacade ? 'facadeAlt' : 'facade', createWorldUVBox(w, h, d, cx, yBot + h / 2, cz));
    return yBot + h;
  }

  /** Цоколь / подиум / 1 этаж с витринами */
  addPodium(w, h, d, cx = 0, cz = 0, withShops = false) {
    this.add('base', createSolidBox(w, h, d, cx, h / 2, cz));
    if (withShops) {
      // Витрины спереди (+Z) и сзади (-Z) — всего 2 бокса!
      this.add('glass', createSolidBox(w - 1.2, h * 0.62, d + 0.14, cx, h * 0.46, cz));
      // Козырёк над магазинами
      this.add('accent', createSolidBox(w + 0.6, 0.28, d + 0.9, cx, h - 0.1, cz));
    }
    return h;
  }

  /** Парапет + детали крыши (лифтовая будка, вентиляция, антенна, вертолётная площадка) */
  addRoof(w, d, yTop, cx = 0, cz = 0, style = 'flat') {
    if (style === 'gable') {
      this.add('secondary', createSolidBox(w + 0.5, 0.35, d + 0.5, cx, yTop + 0.175, cz));
      this.add('roof', createGableRoof(w + 0.6, Math.min(3.4, d * 0.32), d + 0.6, cx, yTop + 0.35, cz));
      this.add('wall', createSolidBox(0.9, 1.8, 0.9, cx - w * 0.25, yTop + 2.2, cz - d * 0.15));
      this.add('wall', createSolidBox(0.9, 1.8, 0.9, cx + w * 0.25, yTop + 2.2, cz + d * 0.15));
      return;
    }
    if (style === 'sloped') {
      this.add('roof', createSlopedCap(w, 3.2, d, cx, yTop, cz));
      return;
    }

    // Плоская крыша с парапетом
    this.add('roof', createSolidBox(w + 0.24, 0.45, d + 0.24, cx, yTop + 0.225, cz));

    if (style === 'penthouse' || style === 'spire' || style === 'helipad') {
      const pw = Math.min(w * 0.42, 5.2);
      const pd = Math.min(d * 0.42, 4.4);
      this.add('secondary', createSolidBox(pw, 2.2, pd, cx - w * 0.12, yTop + 1.55, cz));
      this.add('roof', createSolidBox(pw + 0.2, 0.22, pd + 0.2, cx - w * 0.12, yTop + 2.75, cz));
      this.add('metal', createSolidBox(1.5, 0.9, 1.3, cx + w * 0.22, yTop + 0.9, cz - d * 0.12));
    }
    if (style === 'vents') {
      this.add('metal', createSolidBox(1.6, 0.85, 1.4, cx - w * 0.22, yTop + 0.85, cz));
      this.add('metal', createSolidBox(1.4, 0.75, 1.2, cx + w * 0.2, yTop + 0.8, cz + d * 0.12));
      this.add('secondary', createSolidBox(2.4, 1.8, 2.2, cx, yTop + 1.35, cz - d * 0.15));
    }
    if (style === 'spire') {
      this.add('metal', createCylinder(0.05, 0.2, 6.5, 6, cx + w * 0.15, yTop + 3.6, cz));
    }
    if (style === 'helipad') {
      this.add('metal', createCylinder(Math.min(w, d) * 0.3, Math.min(w, d) * 0.3, 0.25, 8, cx, yTop + 0.55, cz));
      this.add('accent', createSolidBox(1.8, 0.08, 0.35, cx, yTop + 0.7, cz));
    }
    if (style === 'canopy') {
      // Современный козырёк-корона на стойках
      this.add('accent', createSolidBox(w + 1.0, 0.45, d + 1.0, cx, yTop + 2.4, cz));
      for (const sx of [-w * 0.42, w * 0.42]) {
        for (const sz of [-d * 0.42, d * 0.42]) {
          this.add('secondary', createSolidBox(0.55, 2.0, 0.55, cx + sx, yTop + 1.3, cz + sz));
        }
      }
    }
  }

  /** Небольшой ряд объёмных балконов на переднем фасаде (минимум полигонов — сплошные вертикальные ризалиты/пакеты) */
  addBalconyColumns(w, d, yBot, floors, cx = 0, cz = 0, count = 2, depth = 1.1) {
    const h = floors * FLOOR_H;
    const step = w / (count + 1);
    const bw = Math.min(2.8, step * 0.58);
    for (let i = 1; i <= count; i++) {
      const bx = cx - w / 2 + step * i;
      // Единый объёмный блок лоджий (12 tris вместо 12*этажи!) + акцентный поясок
      this.add('secondary', createSolidBox(bw, h - 0.8, depth, bx, yBot + h / 2, cz + d / 2 + depth / 2));
      this.add('accent', createSolidBox(bw + 0.12, 0.35, depth + 0.08, bx, yBot + h - 0.2, cz + d / 2 + depth / 2));
    }
  }

  /** Технический этаж (выделенный тёмный/акцентный пояс) */
  addTechFloor(w, d, yBot, cx = 0, cz = 0, h = 2.0) {
    this.add('base', createSolidBox(w - 0.3, h, d - 0.3, cx, yBot + h / 2, cz));
    this.add('accent', createSolidBox(w + 0.2, 0.3, d + 0.2, cx, yBot + h, cz));
    return yBot + h;
  }

  /** Козырёк подъезда */
  addEntrance(cx, cz, d) {
    this.add('base', createSolidBox(2.4, 2.4, 0.18, cx, 1.2, cz + d / 2 + 0.09));
    this.add('accent', createSolidBox(3.4, 0.28, 1.5, cx, 2.55, cz + d / 2 + 0.75));
  }

  build() {
    const group = new THREE.Group();
    group.name = this.name;

    for (const [matKey, geoms] of this.buckets.entries()) {
      if (!geoms.length) continue;
      const merged = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms, false);
      const mesh = new THREE.Mesh(merged, this.mats[matKey]);
      mesh.name = `${this.name}_${matKey}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // Строгое центрирование по X/Z и выравнивание низа по Y = 0
    const box = new THREE.Box3().setFromObject(group);
    const center = new THREE.Vector3();
    box.getCenter(center);
    group.children.forEach((c) => {
      c.position.x -= center.x;
      c.position.z -= center.z;
      c.position.y -= box.min.y;
    });

    return group;
  }
}

/**
 * 50 уникальных архитектурных спецификаций многоэтажек.
 * Каждая запись задаёт собственный силуэт, этажность, тип фасада и детали.
 */
const BUILDING_SPECS = [
  // --- 01..10: 5-6 этажные кирпичные и квартальные дома ---
  { name: 'Хрущёвка 5 эт. (прямая)', floors: 5, type: 'Кирпичный', facade: 'grid', scheme: 2, build: (a) => {
    const y0 = a.addPodium(18, 1.0, 10, 0, 0, false);
    const y1 = a.addSection(18, 5, 10, 0, y0, 0);
    a.addEntrance(0, 0, 10);
    a.addRoof(18, 10, y1, 0, 0, 'gable');
  }},
  { name: 'Квартальный 5 эт. с магазинами', floors: 5, type: 'Кирпичный', facade: 'grid', scheme: 0, build: (a) => {
    const y0 = a.addPodium(20, 3.4, 10.5, 0, 0, true);
    const y1 = a.addSection(19.6, 4, 10, 0, y0, 0);
    a.addBalconyColumns(19.6, 10, y0, 4, 0, 0, 3, 0.9);
    a.addRoof(19.6, 10, y1, 0, 0, 'vents');
  }},
  { name: 'Г-образный 5 эт. квартал', floors: 5, type: 'Кирпичный', facade: 'grid', scheme: 2, build: (a) => {
    const y0 = a.addPodium(18, 1.0, 9.5, 0, -4, false);
    a.addPodium(9.5, 1.0, 14, -4.25, 3, false);
    const y1 = a.addSection(18, 5, 9.5, 0, y0, -4);
    a.addSection(9.5, 5, 14, -4.25, y0, 3);
    a.addRoof(18, 9.5, y1, 0, -4, 'vents');
    a.addRoof(9.5, 14, y1, -4.25, 3, 'flat');
  }},
  { name: 'П-образный 5 эт. с двором', floors: 5, type: 'Кирпичный', facade: 'balcony', scheme: 5, build: (a) => {
    const y0 = a.addPodium(22, 1.1, 8.5, 0, -5, false);
    a.addPodium(7.5, 1.1, 11, -7.25, 4.5, false);
    a.addPodium(7.5, 1.1, 11, 7.25, 4.5, false);
    const y1 = a.addSection(22, 5, 8.5, 0, y0, -5);
    a.addSection(7.5, 5, 11, -7.25, y0, 4.5);
    a.addSection(7.5, 5, 11, 7.25, y0, 4.5);
    a.addRoof(22, 8.5, y1, 0, -5, 'gable');
    a.addRoof(7.5, 11, y1, -7.25, 4.5, 'flat');
    a.addRoof(7.5, 11, y1, 7.25, 4.5, 'flat');
  }},
  { name: 'Кирпичный 5 эт. с аркой', floors: 5, type: 'Кирпичный', facade: 'grid', scheme: 7, build: (a) => {
    // Две боковые опоры + верхние этажи над аркой проезда
    a.addSection(7.5, 2, 10, -6.5, 0, 0);
    a.addSection(7.5, 2, 10, 6.5, 0, 0);
    const y1 = a.addSection(20.5, 3, 10, 0, 6.0, 0);
    a.add('accent', createSolidBox(5.8, 0.4, 10.2, 0, 6.0, 0));
    a.addRoof(20.5, 10, y1, 0, 0, 'gable');
  }},
  { name: 'Сталинка 6 эт. с башенкой', floors: 6, type: 'Кирпичный', facade: 'grid', scheme: 3, build: (a) => {
    const y0 = a.addPodium(20, 3.6, 11, 0, 0, true);
    const y1 = a.addSection(19.5, 5, 10.5, 0, y0, 0);
    a.addRoof(19.5, 10.5, y1, 0, 0, 'flat');
    // Центральная угловая надстройка-башня
    const y2 = a.addSection(7, 2, 7, 0, y1 + 0.4, 0, true);
    a.addRoof(7, 7, y2, 0, 0, 'spire');
  }},
  { name: 'Сдвинутый 5 эт. дом', floors: 5, type: 'Панельный', facade: 'balcony', scheme: 0, build: (a) => {
    const y0 = a.addPodium(12, 1.0, 9.5, -5.5, -1.5, false);
    a.addPodium(12, 1.0, 9.5, 5.5, 1.5, false);
    const y1 = a.addSection(12, 5, 9.5, -5.5, y0, -1.5);
    const y2 = a.addSection(12, 5, 9.5, 5.5, y0, 1.5);
    a.addRoof(12, 9.5, y1, -5.5, -1.5, 'vents');
    a.addRoof(12, 9.5, y2, 5.5, 1.5, 'flat');
  }},
  { name: 'Кирпичный 5 эт. с эркерами', floors: 5, type: 'Кирпичный', facade: 'grid', scheme: 2, build: (a) => {
    const y0 = a.addPodium(17, 1.2, 10, 0, 0, false);
    const y1 = a.addSection(17, 5, 10, 0, y0, 0);
    // Выступающие эркеры
    a.addSection(3.6, 4, 1.6, -5.2, y0 + 3, 5.8, true);
    a.addSection(3.6, 4, 1.6, 5.2, y0 + 3, 5.8, true);
    a.addEntrance(0, 0, 10);
    a.addRoof(17, 10, y1, 0, 0, 'gable');
  }},
  { name: 'Угловой 6 эт. со скосом', floors: 6, type: 'Кирпичный', facade: 'grid', scheme: 7, build: (a) => {
    const y0 = a.addPodium(16, 3.3, 9, -2, -4, true);
    a.addPodium(9, 3.3, 15, 4, 2, true);
    const y1 = a.addSection(16, 5, 9, -2, y0, -4);
    a.addSection(9, 5, 15, 4, y0, 2);
    // Повёрнутая угловая секция
    a.add('secondary', createSolidBox(6.5, 18.5, 6.5, 4.5, 9.25, -4.5, Math.PI / 4));
    a.addRoof(16, 9, y1, -2, -4, 'flat');
    a.addRoof(9, 15, y1, 4, 2, 'vents');
  }},
  { name: 'Малоэтажный 5 эт. со скатной крышей', floors: 5, type: 'Современный', facade: 'ribbon', scheme: 4, build: (a) => {
    const y0 = a.addPodium(16, 3.2, 11, 0, 0, true);
    const y1 = a.addSection(16, 4, 11, 0, y0, 0);
    a.addRoof(16, 11, y1, 0, 0, 'sloped');
  }},

  // --- 11..20: 9-этажные панельные дома ---
  { name: 'Панелька 9 эт. (классика)', floors: 9, type: 'Панельный', facade: 'balcony', scheme: 0, build: (a) => {
    const y0 = a.addPodium(22, 1.2, 10.5, 0, 0, false);
    const y1 = a.addSection(22, 9, 10.5, 0, y0, 0);
    a.addBalconyColumns(22, 10.5, y0 + 3, 8, 0, 0, 4, 1.0);
    a.addEntrance(0, 0, 10.5);
    a.addRoof(22, 10.5, y1, 0, 0, 'penthouse');
  }},
  { name: 'Панелька 9 эт. (2 сдвинутые секции)', floors: 9, type: 'Панельный', facade: 'grid', scheme: 1, build: (a) => {
    const y0 = a.addPodium(13, 1.2, 10, -6, -2, false);
    a.addPodium(13, 1.2, 10, 6, 2, false);
    const y1 = a.addSection(13, 9, 10, -6, y0, -2);
    const y2 = a.addSection(13, 9, 10, 6, y0, 2);
    a.addBalconyColumns(13, 10, y0 + 3, 8, -6, -2, 2, 1.0);
    a.addBalconyColumns(13, 10, y0 + 3, 8, 6, 2, 2, 1.0);
    a.addRoof(13, 10, y1, -6, -2, 'penthouse');
    a.addRoof(13, 10, y2, 6, 2, 'vents');
  }},
  { name: 'Каскадная панелька 7–9 эт.', floors: 9, type: 'Панельный', facade: 'balcony', scheme: 5, build: (a) => {
    const y0 = a.addPodium(26, 1.1, 10, 0, 0, false);
    const y1 = a.addSection(9, 7, 10, -8.5, y0, 0);
    const y2 = a.addSection(9, 9, 10, 0, y0, 0);
    const y3 = a.addSection(9, 8, 10, 8.5, y0, 0);
    a.addRoof(9, 10, y1, -8.5, 0, 'flat');
    a.addRoof(9, 10, y2, 0, 0, 'penthouse');
    a.addRoof(9, 10, y3, 8.5, 0, 'vents');
  }},
  { name: 'Г-образная панелька 9 эт.', floors: 9, type: 'Панельный', facade: 'grid', scheme: 0, build: (a) => {
    const y0 = a.addPodium(20, 1.2, 10, 0, -5, false);
    a.addPodium(10, 1.2, 16, -5, 4, false);
    const y1 = a.addSection(20, 9, 10, 0, y0, -5);
    a.addSection(10, 9, 16, -5, y0, 4);
    a.addRoof(20, 10, y1, 0, -5, 'penthouse');
    a.addRoof(10, 16, y1, -5, 4, 'vents');
  }},
  { name: 'П-образная панелька 9 эт.', floors: 9, type: 'Панельный', facade: 'balcony', scheme: 4, build: (a) => {
    const y0 = a.addPodium(24, 1.2, 9.5, 0, -6, false);
    a.addPodium(8.5, 1.2, 13, -7.75, 4.5, false);
    a.addPodium(8.5, 1.2, 13, 7.75, 4.5, false);
    const y1 = a.addSection(24, 9, 9.5, 0, y0, -6);
    a.addSection(8.5, 9, 13, -7.75, y0, 4.5);
    a.addSection(8.5, 9, 13, 7.75, y0, 4.5);
    a.addRoof(24, 9.5, y1, 0, -6, 'penthouse');
    a.addRoof(8.5, 13, y1, -7.75, 4.5, 'flat');
    a.addRoof(8.5, 13, y1, 7.75, 4.5, 'flat');
  }},
  { name: 'Панелька 9 эт. с аркой', floors: 9, type: 'Панельный', facade: 'grid', scheme: 3, build: (a) => {
    a.addSection(8.5, 2, 10.5, -7.5, 0, 0);
    a.addSection(8.5, 2, 10.5, 7.5, 0, 0);
    const y1 = a.addSection(23.5, 7, 10.5, 0, 6.0, 0);
    a.addBalconyColumns(23.5, 10.5, 6.0, 7, 0, 0, 3, 0.9);
    a.addRoof(23.5, 10.5, y1, 0, 0, 'penthouse');
  }},
  { name: 'Панелька 9 эт. с техэтажом', floors: 9, type: 'Панельный', facade: 'grid', scheme: 1, build: (a) => {
    const y0 = a.addPodium(18, 1.2, 11, 0, 0, false);
    const y1 = a.addSection(18, 9, 11, 0, y0, 0);
    const y2 = a.addTechFloor(18, 11, y1, 0, 0, 2.2);
    a.addEntrance(-4.5, 0, 11);
    a.addEntrance(4.5, 0, 11);
    a.addRoof(18, 11, y2, 0, 0, 'vents');
  }},
  { name: 'Панелька 9 эт. с пристроенным магазином', floors: 9, type: 'Панельный', facade: 'balcony', scheme: 0, build: (a) => {
    const y0 = a.addPodium(20, 1.1, 10, 0, -1, false);
    // Пристройка магазина спереди
    a.addPodium(16, 4.0, 5.5, 0, 6.5, true);
    const y1 = a.addSection(20, 9, 10, 0, y0, -1);
    a.addRoof(20, 10, y1, 0, -1, 'penthouse');
  }},
  { name: 'Т-образная 9-этажка', floors: 9, type: 'Панельный', facade: 'grid', scheme: 5, build: (a) => {
    const y0 = a.addPodium(22, 1.1, 9.5, 0, -3.5, false);
    a.addPodium(9.5, 1.1, 11, 0, 5.5, false);
    const y1 = a.addSection(22, 9, 9.5, 0, y0, -3.5);
    a.addSection(9.5, 9, 11, 0, y0, 5.5);
    a.addRoof(22, 9.5, y1, 0, -3.5, 'penthouse');
    a.addRoof(9.5, 11, y1, 0, 5.5, 'flat');
  }},
  { name: 'Башня 9 эт. с угловыми лоджиями', floors: 9, type: 'Кирпичный', facade: 'balcony', scheme: 2, build: (a) => {
    const y0 = a.addPodium(14, 3.4, 14, 0, 0, true);
    const y1 = a.addSection(13.6, 8, 13.6, 0, y0, 0);
    // 4 угловых вертикальных ризалита-лоджии
    for (const sx of [-6.8, 6.8]) {
      for (const sz of [-6.8, 6.8]) {
        a.add('accent', createSolidBox(2.2, 24, 2.2, sx, y0 + 12, sz));
      }
    }
    a.addRoof(13.6, 13.6, y1, 0, 0, 'penthouse');
  }},

  // --- 21..30: 12-этажные жилые и деловые дома ---
  { name: 'Башня 12 эт. с подиумом', floors: 12, type: 'Современный', facade: 'ribbon', scheme: 1, build: (a) => {
    const y0 = a.addPodium(18, 4.2, 16, 0, 0, true);
    const y1 = a.addSection(14, 11, 12.5, 0, y0, 0);
    a.addRoof(14, 12.5, y1, 0, 0, 'penthouse');
  }},
  { name: '12 эт. сдвоенный корпус', floors: 12, type: 'Панельный', facade: 'balcony', scheme: 4, build: (a) => {
    const y0 = a.addPodium(24, 1.4, 11, 0, 0, false);
    const y1 = a.addSection(11, 12, 11, -6.5, y0, 0);
    const y2 = a.addSection(11, 12, 11, 6.5, y0, 0);
    // Центральная остеклённая лестничная вставка
    a.addSection(2.6, 12, 9.4, 0, y0, 0, true);
    a.addRoof(11, 11, y1, -6.5, 0, 'penthouse');
    a.addRoof(11, 11, y2, 6.5, 0, 'vents');
  }},
  { name: '12 эт. ступенчатый террасный', floors: 12, type: 'Современный', facade: 'balcony', scheme: 3, build: (a) => {
    const y0 = a.addPodium(22, 3.6, 12, 0, 0, true);
    const y1 = a.addSection(22, 4, 12, 0, y0, 0);
    const y2 = a.addSection(16, 4, 11.5, -2.5, y1, 0);
    const y3 = a.addSection(10, 3, 11, -5, y2, 0);
    a.addRoof(10, 11, y3, -5, 0, 'vents');
  }},
  { name: 'Бизнес-центр 12 эт. (ленточное остекление)', floors: 12, type: 'Офисный', facade: 'ribbon', scheme: 6, build: (a) => {
    const y0 = a.addPodium(17, 4.5, 13, 0, 0, true);
    const y1 = a.addSection(17, 9, 13, 0, y0, 0);
    const y2 = a.addSection(14, 2, 10.5, 0, y1, 0, true);
    a.addRoof(14, 10.5, y2, 0, 0, 'spire');
  }},
  { name: '12 эт. с техэтажом посередине', floors: 12, type: 'Современный', facade: 'grid', scheme: 4, build: (a) => {
    const y0 = a.addPodium(16, 3.8, 12, 0, 0, true);
    const y1 = a.addSection(15.5, 5, 11.5, 0, y0, 0);
    const y2 = a.addTechFloor(15.5, 11.5, y1, 0, 0, 2.2);
    const y3 = a.addSection(15.5, 6, 11.5, 0, y2, 0);
    a.addRoof(15.5, 11.5, y3, 0, 0, 'canopy');
  }},
  { name: '12 эт. с двумя крыльями и переходом', floors: 12, type: 'Офисный', facade: 'ribbon', scheme: 1, build: (a) => {
    const y0 = a.addPodium(24, 3.6, 12, 0, 0, true);
    const y1 = a.addSection(9, 11, 11, -7.2, y0, 0);
    const y2 = a.addSection(9, 11, 11, 7.2, y0, 0);
    // Переход на уровне 7-8 этажа
    a.addSection(6.2, 2, 5.5, 0, y0 + 18, 0, true);
    a.addRoof(9, 11, y1, -7.2, 0, 'vents');
    a.addRoof(9, 11, y2, 7.2, 0, 'penthouse');
  }},
  { name: 'П-образный 12 эт. деловой квартал', floors: 12, type: 'Офисный', facade: 'ribbon', scheme: 6, build: (a) => {
    const y0 = a.addPodium(24, 4.0, 18, 0, 0, true);
    const y1 = a.addSection(24, 10, 8, 0, y0, -5);
    const y2 = a.addSection(7.5, 8, 10, -8.25, y0, 4);
    const y3 = a.addSection(7.5, 8, 10, 8.25, y0, 4);
    a.addRoof(24, 8, y1, 0, -5, 'vents');
    a.addRoof(7.5, 10, y2, -8.25, 4, 'flat');
    a.addRoof(7.5, 10, y3, 8.25, 4, 'flat');
  }},
  { name: '12 эт. башня с пилонами', floors: 12, type: 'Кирпичный', facade: 'grid', scheme: 7, build: (a) => {
    const y0 = a.addPodium(15, 3.6, 15, 0, 0, true);
    const y1 = a.addSection(14, 11, 14, 0, y0, 0);
    for (const sx of [-4.5, 0, 4.5]) {
      a.add('secondary', createSolidBox(1.1, 33.4, 14.7, sx, y0 + 16.7, 0));
    }
    a.addRoof(14, 14, y1, 0, 0, 'penthouse');
  }},
  { name: '12 эт. с консольным выступом', floors: 12, type: 'Современный', facade: 'balcony', scheme: 3, build: (a) => {
    const y0 = a.addPodium(13, 3.5, 11, 0, 0, true);
    const y1 = a.addSection(13, 5, 11, 0, y0, 0);
    // Верхняя часть шире и сдвинута консолью
    const y2 = a.addSection(16.5, 6, 12.2, 1.5, y1, 0, true);
    a.addRoof(16.5, 12.2, y2, 1.5, 0, 'vents');
  }},
  { name: 'Г-образный каскад 9+12 эт.', floors: 12, type: 'Современный', facade: 'grid', scheme: 5, build: (a) => {
    const y0 = a.addPodium(20, 3.4, 10, 0, -4, true);
    a.addPodium(10, 3.4, 15, -5, 4, true);
    const y1 = a.addSection(20, 8, 10, 0, y0, -4);
    const y2 = a.addSection(10, 11, 15, -5, y0, 4);
    a.addRoof(20, 10, y1, 0, -4, 'flat');
    a.addRoof(10, 15, y2, -5, 4, 'penthouse');
  }},

  // --- 31..40: 16-этажные высотки и ЖК ---
  { name: 'Точка 16 эт. (классика)', floors: 16, type: 'Панельный', facade: 'balcony', scheme: 0, build: (a) => {
    const y0 = a.addPodium(15, 3.4, 15, 0, 0, true);
    const y1 = a.addSection(14.5, 15, 14.5, 0, y0, 0);
    a.addBalconyColumns(14.5, 14.5, y0, 15, 0, 0, 2, 1.1);
    a.addRoof(14.5, 14.5, y1, 0, 0, 'penthouse');
  }},
  { name: 'Крестообразная башня 16 эт.', floors: 16, type: 'Современный', facade: 'grid', scheme: 4, build: (a) => {
    const y0 = a.addPodium(18, 3.6, 18, 0, 0, true);
    const y1 = a.addSection(18, 15, 9.5, 0, y0, 0);
    a.addSection(9.5, 15, 18, 0, y0, 0);
    a.addRoof(9.5, 18, y1, 0, 0, 'penthouse');
    a.addRoof(18, 9.5, y1, 0, 0, 'flat');
  }},
  { name: 'Сдвинутые кубы 16 эт.', floors: 16, type: 'Современный', facade: 'ribbon', scheme: 1, build: (a) => {
    const y0 = a.addPodium(16, 4.0, 14, 0, 0, true);
    const y1 = a.addSection(15, 5, 13, -1.0, y0, 0);
    const y2 = a.addSection(15, 5, 13, 1.2, y1, 0.8, true);
    const y3 = a.addSection(14, 5, 12.5, -0.6, y2, -0.6);
    a.addRoof(14, 12.5, y3, -0.6, -0.6, 'canopy');
  }},
  { name: 'ЖК 16 эт. (2 секции на подиуме)', floors: 16, type: 'Современный', facade: 'balcony', scheme: 3, build: (a) => {
    const y0 = a.addPodium(28, 4.2, 14, 0, 0, true);
    const y1 = a.addSection(11, 15, 11.5, -7.5, y0, 0);
    const y2 = a.addSection(11, 12, 11.5, 7.5, y0, 0, true);
    a.addRoof(11, 11.5, y1, -7.5, 0, 'penthouse');
    a.addRoof(11, 11.5, y2, 7.5, 0, 'vents');
  }},
  { name: 'Пирамидальная высотка 16 эт.', floors: 16, type: 'Кирпичный', facade: 'grid', scheme: 7, build: (a) => {
    const y0 = a.addPodium(19, 3.8, 19, 0, 0, true);
    const y1 = a.addSection(18, 6, 18, 0, y0, 0);
    const y2 = a.addSection(14, 5, 14, 0, y1, 0);
    const y3 = a.addSection(10, 4, 10, 0, y2, 0, true);
    a.addRoof(10, 10, y3, 0, 0, 'spire');
  }},
  { name: 'Г-образная высотка 12+16 эт.', floors: 16, type: 'Современный', facade: 'balcony', scheme: 4, build: (a) => {
    const y0 = a.addPodium(22, 3.8, 11, 0, -5, true);
    a.addPodium(11, 3.8, 16, -5.5, 4, true);
    const y1 = a.addSection(22, 11, 11, 0, y0, -5);
    const y2 = a.addSection(11, 15, 16, -5.5, y0, 4);
    a.addRoof(22, 11, y1, 0, -5, 'vents');
    a.addRoof(11, 16, y2, -5.5, 4, 'penthouse');
  }},
  { name: 'Высотка 16 эт. с аркой-порталом', floors: 16, type: 'Современный', facade: 'ribbon', scheme: 6, build: (a) => {
    a.addSection(7, 4, 12, -6.5, 0, 0);
    a.addSection(7, 4, 12, 6.5, 0, 0);
    const y1 = a.addSection(20, 12, 12, 0, 12.0, 0);
    a.add('accent', createSolidBox(6.4, 0.5, 12.3, 0, 12.0, 0));
    a.addRoof(20, 12, y1, 0, 0, 'canopy');
  }},
  { name: 'Высотка 16 эт. с акцентными поясами', floors: 16, type: 'Современный', facade: 'grid', scheme: 0, build: (a) => {
    const y0 = a.addPodium(16, 4.0, 14, 0, 0, true);
    const y1 = a.addSection(15, 15, 13, 0, y0, 0);
    for (const fl of [4, 9, 14]) {
      a.add('accent', createSolidBox(15.6, 0.5, 13.6, 0, y0 + fl * FLOOR_H, 0));
    }
    a.addRoof(15, 13, y1, 0, 0, 'penthouse');
  }},
  { name: 'Башня 16 эт. со скошенной кровлей', floors: 16, type: 'Офисный', facade: 'ribbon', scheme: 1, build: (a) => {
    const y0 = a.addPodium(16, 4.2, 14, 0, 0, true);
    const y1 = a.addSection(14.5, 15, 12.5, 0, y0, 0);
    a.addRoof(14.5, 12.5, y1, 0, 0, 'sloped');
  }},
  { name: 'Двойная башня 16 эт. со скайбриджем', floors: 16, type: 'Офисный', facade: 'ribbon', scheme: 6, build: (a) => {
    const y0 = a.addPodium(26, 4.2, 13, 0, 0, true);
    const y1 = a.addSection(9.5, 15, 11.5, -7.5, y0, 0);
    const y2 = a.addSection(9.5, 15, 11.5, 7.5, y0, 0);
    // Скайбридж на 11-12 этаже
    a.addSection(6.2, 2, 5.5, 0, y0 + 30, 0, true);
    a.addRoof(9.5, 11.5, y1, -7.5, 0, 'vents');
    a.addRoof(9.5, 11.5, y2, 7.5, 0, 'penthouse');
  }},

  // --- 41..50: 22-этажные небоскрёбы и доминанты ---
  { name: 'Небоскрёб 22 эт. со шпилем', floors: 22, type: 'Высотка', facade: 'ribbon', scheme: 6, build: (a) => {
    const y0 = a.addPodium(20, 4.8, 18, 0, 0, true);
    const y1 = a.addSection(17, 13, 15, 0, y0, 0);
    const y2 = a.addSection(13.5, 6, 12, 0, y1, 0, true);
    const y3 = a.addSection(9.5, 2, 9, 0, y2, 0);
    a.addRoof(9.5, 9, y3, 0, 0, 'spire');
  }},
  { name: 'Стеклянная призма 22 эт.', floors: 22, type: 'Высотка', facade: 'ribbon', scheme: 1, build: (a) => {
    const y0 = a.addPodium(18, 5.0, 16, 0, 0, true);
    const y1 = a.addSection(16, 20, 14, 0, y0, 0);
    // Угловые стальные пилоны
    for (const sx of [-8, 8]) {
      for (const sz of [-7, 7]) {
        a.add('metal', createSolidBox(0.65, 60, 0.65, sx, y0 + 30, sz));
      }
    }
    a.addRoof(16, 14, y1, 0, 0, 'canopy');
  }},
  { name: 'Башня 22 эт. с вертолётной площадкой', floors: 22, type: 'Высотка', facade: 'ribbon', scheme: 4, build: (a) => {
    const y0 = a.addPodium(22, 6.0, 20, 0, 0, true);
    const y1 = a.addSection(16.5, 10, 16.5, 0, y0, 0);
    const y2 = a.addTechFloor(16.5, 16.5, y1, 0, 0, 2.4);
    const y3 = a.addSection(16.5, 10, 16.5, 0, y2, 0);
    a.addRoof(16.5, 16.5, y3, 0, 0, 'helipad');
  }},
  { name: 'Асимметричный каскад 14+22 эт.', floors: 22, type: 'Высотка', facade: 'balcony', scheme: 3, build: (a) => {
    const y0 = a.addPodium(24, 4.5, 15, 0, 0, true);
    const y1 = a.addSection(12, 21, 13, -5.5, y0, 0);
    const y2 = a.addSection(11, 13, 13, 6.0, y0, 0, true);
    a.addRoof(12, 13, y1, -5.5, 0, 'penthouse');
    a.addRoof(11, 13, y2, 6.0, 0, 'vents');
  }},
  { name: 'Тройной кластер 22 эт.', floors: 22, type: 'Высотка', facade: 'grid', scheme: 1, build: (a) => {
    const y0 = a.addPodium(26, 4.5, 16, 0, 0, true);
    const y1 = a.addSection(9, 15, 12, -8, y0, 1);
    const y2 = a.addSection(10, 21, 13, 0, y0, -1, true);
    const y3 = a.addSection(9, 17, 12, 8, y0, 1);
    a.addRoof(9, 12, y1, -8, 1, 'flat');
    a.addRoof(10, 13, y2, 0, -1, 'spire');
    a.addRoof(9, 12, y3, 8, 1, 'vents');
  }},
  { name: 'Небоскрёб 22 эт. с техпоясом и короной', floors: 22, type: 'Высотка', facade: 'ribbon', scheme: 7, build: (a) => {
    const y0 = a.addPodium(19, 4.5, 16, 0, 0, true);
    const y1 = a.addSection(17, 11, 14, 0, y0, 0);
    const y2 = a.addTechFloor(17, 14, y1, 0, 0, 2.5);
    const y3 = a.addSection(15.5, 9, 13, 0, y2, 0);
    a.addRoof(15.5, 13, y3, 0, 0, 'canopy');
  }},
  { name: 'Г-образный мега-комплекс 22 эт.', floors: 22, type: 'Высотка', facade: 'balcony', scheme: 4, build: (a) => {
    const y0 = a.addPodium(24, 4.5, 12, 0, -6, true);
    a.addPodium(12, 4.5, 18, -6, 4, true);
    const y1 = a.addSection(24, 14, 12, 0, y0, -6);
    const y2 = a.addSection(12, 21, 16, -6, y0, 3, true);
    a.addRoof(24, 12, y1, 0, -6, 'vents');
    a.addRoof(12, 16, y2, -6, 3, 'helipad');
  }},
  { name: 'Высотка 22 эт. с террасами-вырезами', floors: 22, type: 'Высотка', facade: 'ribbon', scheme: 5, build: (a) => {
    const y0 = a.addPodium(18, 4.5, 16, 0, 0, true);
    const y1 = a.addSection(17, 7, 15, 0, y0, 0);
    const y2 = a.addSection(14, 7, 13, -1.5, y1, -1.0, true);
    const y3 = a.addSection(11, 7, 11, 1.0, y2, 0.5);
    a.addRoof(11, 11, y3, 1.0, 0.5, 'penthouse');
  }},
  { name: 'Высотка 22 эт. со скошенной вершиной', floors: 22, type: 'Высотка', facade: 'ribbon', scheme: 6, build: (a) => {
    const y0 = a.addPodium(18, 4.8, 15, 0, 0, true);
    const y1 = a.addSection(16, 20, 13.5, 0, y0, 0);
    a.addRoof(16, 13.5, y1, 0, 0, 'sloped');
  }},
  { name: 'Флагманский БЦ 22 эт. (двойной подиум)', floors: 22, type: 'Высотка', facade: 'ribbon', scheme: 6, build: (a) => {
    const y0 = a.addPodium(26, 4.2, 20, 0, 0, true);
    const y1 = a.addSection(22, 3, 17, 0, y0, 0, true);
    const y2 = a.addSection(16, 15, 14, 0, y1, 0);
    const y3 = a.addTechFloor(16, 14, y2, 0, 0, 2.2);
    const y4 = a.addSection(12, 3, 11, 0, y3, 0, true);
    a.addRoof(12, 11, y4, 0, 0, 'spire');
  }},
];

/** Экспортируемый каталог 50 многоэтажек */
export const BUILDING_CATALOG = BUILDING_SPECS.map((spec, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  const id = `buildings/building_${num}`;
  return {
    id,
    shortId: `building_${num}`,
    name: spec.name,
    category: 'buildings',
    floors: spec.floors,
    type: spec.type,
    facade: spec.facade,
    defaultScheme: spec.scheme,
    create(schemeIdx = spec.scheme) {
      const scheme = BUILDING_COLOR_SCHEMES[schemeIdx % BUILDING_COLOR_SCHEMES.length];
      const assembler = new BuildingAssembler(`building_${num}`, scheme, spec.facade, idx + 1);
      spec.build(assembler);
      const group = assembler.build();
      group.userData = { id, name: spec.name, floors: spec.floors, type: spec.type, facade: spec.facade };
      return group;
    },
  };
});
