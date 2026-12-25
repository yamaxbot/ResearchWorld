import * as THREE from 'three';
import { CHARACTER_SCHEMES, PALETTE } from '../palette.js';
import { getSolidMaterial } from '../materials.js';

function addPart(parent, w, h, d, x, y, z, mat) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Создаёт модульного low-poly персонажа с отдельными иерархическими группами:
 *   torso, head, leftArm, rightArm, leftLeg, rightLeg
 * Точки вращения (pivot) рук и ног находятся в плечах и бёдрах для лёгкой анимации ходьбы.
 * Перед персонажа смотрит строго по +Z, подошвы строго на Y = 0.
 */
function buildCharacter(name, cfg, scheme) {
  const root = new THREE.Group();
  root.name = name;

  const skinMat = getSolidMaterial(cfg.skin, { roughness: 0.85, name: 'skin' });
  const hairMat = getSolidMaterial(cfg.hair, { roughness: 0.9, name: 'hair' });
  const topMat = getSolidMaterial(scheme.top, { roughness: 0.86, name: 'top' });
  const bottomMat = getSolidMaterial(scheme.bottom, { roughness: 0.88, name: 'bottom' });
  const accentMat = getSolidMaterial(scheme.accent, { roughness: 0.82, name: 'accent' });
  const shoeMat = getSolidMaterial(scheme.shoes, { roughness: 0.8, name: 'shoes' });

  const s = cfg.scale || 1.0;
  const legH = 0.78 * s;
  const shoeH = 0.1 * s;
  const hipY = legH + shoeH;
  const torsoH = (cfg.torsoH || 0.52) * s;
  const shoulderW = (cfg.shoulderW || 0.42) * s;
  const waistW = (cfg.waistW || 0.34) * s;
  const torsoD = (cfg.torsoD || 0.22) * s;
  const legSpread = waistW * 0.29;
  const legW = (cfg.legW || 0.14) * s;
  const armW = (cfg.armW || 0.11) * s;
  const armH = (cfg.armH || 0.5) * s;
  const headS = (cfg.headS || 0.22) * s;

  // --- НОГИ (pivot в бёдрах, y = hipY) ---
  for (const [legName, side] of [['leftLeg', 1], ['rightLeg', -1]]) {
    const legGroup = new THREE.Group();
    legGroup.name = legName;
    legGroup.position.set(side * legSpread, hipY, 0);

    addPart(legGroup, legW, legH, legW * 1.05, 0, -legH / 2, 0, bottomMat);
    addPart(legGroup, legW * 1.04, shoeH, legW * 1.75, 0, -legH - shoeH / 2, legW * 0.25, shoeMat);
    root.add(legGroup);
  }

  // --- ТОРС (pivot в поясе, y = hipY) ---
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, hipY, 0);

  // Пояс / таз
  addPart(torso, waistW, 0.09 * s, torsoD * 0.96, 0, 0.045 * s, 0, bottomMat);
  // Основная грудь / куртка / пиджак
  addPart(torso, shoulderW, torsoH, torsoD, 0, 0.08 * s + torsoH / 2, 0, topMat);

  // Опциональные элементы одежды на торсе (уникальные силуэты)
  if (cfg.style === 'coat' || cfg.style === 'skirt') {
    const hemH = (cfg.style === 'coat' ? 0.36 : 0.28) * s;
    const hemMat = cfg.style === 'coat' ? topMat : bottomMat;
    addPart(torso, waistW * 1.16, hemH, torsoD * 1.15, 0, -hemH * 0.32, 0, hemMat);
  }
  if (cfg.style === 'suit') {
    // Рубашка + галстук
    addPart(torso, 0.12 * s, torsoH * 0.72, 0.02, 0, 0.08 * s + torsoH * 0.58, torsoD / 2 + 0.008, accentMat);
    addPart(torso, 0.045 * s, torsoH * 0.55, 0.03, 0, 0.08 * s + torsoH * 0.52, torsoD / 2 + 0.015, bottomMat);
  }
  if (cfg.style === 'vest') {
    // Сигнальные светоотражающие полосы рабочего
    addPart(torso, shoulderW + 0.02, 0.06 * s, torsoD + 0.02, 0, 0.08 * s + torsoH * 0.35, 0, accentMat);
    addPart(torso, shoulderW + 0.02, 0.05 * s, torsoD + 0.02, 0, 0.08 * s + torsoH * 0.65, 0, accentMat);
  }
  if (cfg.style === 'hoodie') {
    // Капюшон сзади + передний карман
    addPart(torso, 0.24 * s, 0.11 * s, 0.12 * s, 0, 0.08 * s + torsoH - 0.03 * s, -torsoD / 2 - 0.04 * s, topMat);
    addPart(torso, waistW * 0.75, 0.14 * s, 0.03, 0, 0.2 * s, torsoD / 2 + 0.012, accentMat);
  }
  if (cfg.style === 'scarf') {
    addPart(torso, 0.26 * s, 0.09 * s, 0.24 * s, 0, 0.08 * s + torsoH + 0.01 * s, 0.01, accentMat);
  }
  if (cfg.backpack) {
    const bpW = (cfg.backpack === 'courier' ? 0.38 : 0.28) * s;
    const bpH = (cfg.backpack === 'courier' ? 0.48 : 0.36) * s;
    const bpD = (cfg.backpack === 'courier' ? 0.26 : 0.15) * s;
    const bpMat = cfg.backpack === 'courier' ? accentMat : bottomMat;
    addPart(torso, bpW, bpH, bpD, 0, 0.08 * s + torsoH * 0.56, -torsoD / 2 - bpD / 2, bpMat);
  }

  root.add(torso);

  // --- РУКИ (pivot в плечах) ---
  const shoulderY = hipY + 0.08 * s + torsoH - armW * 0.5;
  const sleeveMat = cfg.shortSleeves ? skinMat : topMat;
  for (const [armName, side] of [['leftArm', 1], ['rightArm', -1]]) {
    const armGroup = new THREE.Group();
    armGroup.name = armName;
    armGroup.position.set(side * (shoulderW / 2 + armW * 0.55), shoulderY, 0);

    addPart(armGroup, armW, armH * 0.82, armW, 0, -armH * 0.41, 0, sleeveMat);
    addPart(armGroup, armW * 0.88, armH * 0.2, armW * 0.88, 0, -armH * 0.9, 0.01, skinMat);
    armGroup.rotation.z = side * 0.06;
    root.add(armGroup);
  }

  // --- ГОЛОВА (pivot в основании шеи) ---
  const neckY = hipY + 0.08 * s + torsoH;
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, neckY, 0);

  addPart(head, 0.09 * s, 0.08 * s, 0.09 * s, 0, 0.04 * s, 0, skinMat);
  addPart(head, headS, headS * 1.08, headS * 1.02, 0, 0.07 * s + headS * 0.54, 0.01, skinMat);

  // Причёски и головные уборы
  const topHeadY = 0.07 * s + headS * 1.08;
  if (cfg.hairStyle === 'short') {
    addPart(head, headS * 1.08, 0.07 * s, headS * 1.1, 0, topHeadY + 0.02 * s, 0, hairMat);
    addPart(head, headS * 1.06, headS * 0.55, 0.05 * s, 0, 0.07 * s + headS * 0.72, -headS * 0.48, hairMat);
  } else if (cfg.hairStyle === 'bob') {
    addPart(head, headS * 1.14, 0.07 * s, headS * 1.14, 0, topHeadY + 0.02 * s, 0, hairMat);
    addPart(head, headS * 1.16, headS * 1.15, 0.08 * s, 0, 0.07 * s + headS * 0.42, -headS * 0.48, hairMat);
    addPart(head, 0.05 * s, headS * 0.95, headS * 0.65, -headS * 0.52, 0.07 * s + headS * 0.46, -0.01, hairMat);
    addPart(head, 0.05 * s, headS * 0.95, headS * 0.65, headS * 0.52, 0.07 * s + headS * 0.46, -0.01, hairMat);
  } else if (cfg.hairStyle === 'long') {
    addPart(head, headS * 1.14, 0.07 * s, headS * 1.14, 0, topHeadY + 0.02 * s, 0, hairMat);
    addPart(head, headS * 1.18, headS * 1.75, 0.09 * s, 0, 0.07 * s + headS * 0.14, -headS * 0.48, hairMat);
    addPart(head, 0.05 * s, headS * 1.35, headS * 0.55, -headS * 0.52, 0.07 * s + headS * 0.25, -0.01, hairMat);
    addPart(head, 0.05 * s, headS * 1.35, headS * 0.55, headS * 0.52, 0.07 * s + headS * 0.25, -0.01, hairMat);
  } else if (cfg.hairStyle === 'cap') {
    addPart(head, headS * 1.12, 0.08 * s, headS * 1.12, 0, topHeadY + 0.02 * s, 0, accentMat);
    addPart(head, headS * 1.05, 0.025 * s, 0.14 * s, 0, topHeadY - 0.01 * s, headS * 0.55, accentMat);
  } else if (cfg.hairStyle === 'helmet') {
    addPart(head, headS * 1.2, 0.11 * s, headS * 1.22, 0, topHeadY + 0.03 * s, 0.01, accentMat);
    addPart(head, headS * 1.24, 0.025 * s, headS * 1.38, 0, topHeadY - 0.01 * s, 0.03, accentMat);
  } else if (cfg.hairStyle === 'beanie') {
    addPart(head, headS * 1.12, 0.13 * s, headS * 1.12, 0, topHeadY + 0.04 * s, -0.01, accentMat);
  } else if (cfg.hairStyle === 'hat') {
    addPart(head, headS * 1.5, 0.025 * s, headS * 1.5, 0, topHeadY - 0.01 * s, 0, bottomMat);
    addPart(head, headS * 1.04, 0.11 * s, headS * 1.06, 0, topHeadY + 0.05 * s, 0, bottomMat);
  } else if (cfg.hairStyle === 'afro') {
    addPart(head, headS * 1.34, headS * 0.72, headS * 1.34, 0, topHeadY + 0.03 * s, -0.02, hairMat);
  }

  root.add(head);

  // Строго ставим подошвы на Y = 0
  const box = new THREE.Box3().setFromObject(root);
  if (Math.abs(box.min.y) > 0.0005) {
    root.children.forEach((c) => { c.position.y -= box.min.y; });
  }
  return root;
}

/** 10 разных персонажей с уникальными пропорциями, одеждой и причёсками */
const CHARACTER_SPECS = [
  { name: 'Повседневный (худи)', role: 'Повседневный', defaultScheme: 0, skin: PALETTE.skins[0], hair: PALETTE.hairs[0], scale: 1.0, style: 'hoodie', hairStyle: 'short' },
  { name: 'Офисный мужчина', role: 'Офисный', defaultScheme: 1, skin: PALETTE.skins[1], hair: PALETTE.hairs[3], scale: 1.03, shoulderW: 0.45, style: 'suit', hairStyle: 'short' },
  { name: 'Офисная женщина', role: 'Офисный', defaultScheme: 2, skin: PALETTE.skins[4], hair: PALETTE.hairs[1], scale: 0.94, shoulderW: 0.36, waistW: 0.3, legW: 0.12, armW: 0.095, style: 'skirt', hairStyle: 'bob' },
  { name: 'Спортсмен', role: 'Спортивный', defaultScheme: 3, skin: PALETTE.skins[2], hair: PALETTE.hairs[3], scale: 1.02, shoulderW: 0.44, waistW: 0.32, shortSleeves: true, hairStyle: 'cap' },
  { name: 'Горожанка в пальто', role: 'Пальто', defaultScheme: 5, skin: PALETTE.skins[0], hair: PALETTE.hairs[2], scale: 0.96, shoulderW: 0.38, waistW: 0.32, legW: 0.12, armW: 0.1, style: 'coat', hairStyle: 'long' },
  { name: 'Парень в куртке-бомбере', role: 'Куртка', defaultScheme: 4, skin: PALETTE.skins[1], hair: PALETTE.hairs[0], scale: 1.01, shoulderW: 0.46, torsoD: 0.25, style: 'scarf', hairStyle: 'beanie' },
  { name: 'Строитель / рабочий', role: 'Рабочий', defaultScheme: 6, skin: PALETTE.skins[2], hair: PALETTE.hairs[0], scale: 1.04, shoulderW: 0.46, legW: 0.15, style: 'vest', hairStyle: 'helmet' },
  { name: 'Курьер с терморюкзаком', role: 'Курьер', defaultScheme: 7, skin: PALETTE.skins[0], hair: PALETTE.hairs[1], scale: 0.99, backpack: 'courier', hairStyle: 'cap' },
  { name: 'Пожилой житель в шляпе', role: 'Классический', defaultScheme: 9, skin: PALETTE.skins[4], hair: PALETTE.hairs[4], scale: 0.95, shoulderW: 0.39, style: 'coat', hairStyle: 'hat' },
  { name: 'Студент с рюкзаком', role: 'Студент', defaultScheme: 8, skin: PALETTE.skins[3], hair: PALETTE.hairs[3], scale: 0.93, shoulderW: 0.38, backpack: 'school', style: 'hoodie', hairStyle: 'afro' },
];

/** Экспортируемый каталог 10 персонажей */
export const CHARACTER_CATALOG = CHARACTER_SPECS.map((spec, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  const id = `characters/person_${num}`;
  return {
    id,
    shortId: `person_${num}`,
    name: spec.name,
    category: 'characters',
    role: spec.role,
    defaultScheme: spec.defaultScheme,
    create(schemeIdx = spec.defaultScheme) {
      const scheme = CHARACTER_SCHEMES[schemeIdx % CHARACTER_SCHEMES.length];
      const group = buildCharacter(`person_${num}`, spec, scheme);
      group.userData = { id, name: spec.name, role: spec.role };
      return group;
    },
  };
});
