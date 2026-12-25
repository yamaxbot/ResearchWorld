import * as THREE from 'three';

/**
 * Кэш материалов и лёгких процедурных canvas-текстур окон (128x128 / 256x256).
 * Минимизирует количество draw calls и позволяет мгновенно переключать День/Ночь.
 */

const solidMaterialCache = new Map();
const facadeMaterialCache = new Map();
const windowTextureCache = new Map();

// Список материалов со свечением для переключения День/Ночь
const nightEmissiveMaterials = new Set();
let isNightMode = false;

/** Детерминированный псевдослучайный генератор (чтобы окна выглядели аккуратно и воспроизводимо) */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToCss(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

/**
 * Получить кэшированный плоский low-poly материал.
 */
export function getSolidMaterial(colorHex, opts = {}) {
  const {
    roughness = 0.88,
    metalness = 0.04,
    emissive = 0x000000,
    emissiveIntensity = 0.0,
    nightBoost = 0.0, // дополнительная яркость ночью (фары, маячки)
    name = '',
  } = opts;

  const key = `${colorHex}_${roughness}_${metalness}_${emissive}_${emissiveIntensity}_${nightBoost}`;
  if (solidMaterialCache.has(key)) {
    return solidMaterialCache.get(key);
  }

  const mat = new THREE.MeshStandardMaterial({
    name: name || `solid_${colorHex.toString(16)}`,
    color: colorHex,
    roughness,
    metalness,
    flatShading: true,
    emissive,
    emissiveIntensity: isNightMode ? Math.max(emissiveIntensity, nightBoost) : emissiveIntensity,
  });

  if (nightBoost > 0) {
    mat.userData.dayEmissive = emissiveIntensity;
    mat.userData.nightEmissive = nightBoost;
    nightEmissiveMaterials.add(mat);
  }

  solidMaterialCache.set(key, mat);
  return mat;
}

/**
 * Процедурная 256x256 текстура фасада с окнами (диффуз + emissiveMap для ночи).
 * Типы фасадов:
 *   - 'grid'    : классическая сетка окон (панельные и кирпичные дома)
 *   - 'ribbon'  : ленточное остекление (бизнес-центры, современные высотки)
 *   - 'balcony' : чередование балконов/лоджий и глухих простенков
 */
function getWindowTextures(facadeType, wallHex, accentHex, seed = 1) {
  const key = `${facadeType}_${wallHex}_${accentHex}_${seed}`;
  if (windowTextureCache.has(key)) {
    return windowTextureCache.get(key);
  }

  const size = 256;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const ctx = diffCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const ectx = emCanvas.getContext('2d');

  const rand = mulberry32(seed * 9973 + wallHex);

  // Фон стены
  ctx.fillStyle = hexToCss(wallHex);
  ctx.fillRect(0, 0, size, size);

  // Чёрный фон emissive (стены не светятся)
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  // Лёгкая фактура этажных швов / панелей
  const rows = 4; // 4 этажа на 1 тайл текстуры (12м по высоте)
  const cols = 4; // 4 пролёта по ширине (12м по ширине)
  const cellH = size / rows;
  const cellW = size / cols;

  // Тонкие горизонтальные швы перекрытий
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, r * cellH, size, 2);
  }

  const drawWindow = (x, y, w, h, litChance = 0.28) => {
    // Рама / тень откоса
    ctx.fillStyle = 'rgba(15, 22, 30, 0.35)';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);

    const isLit = rand() < litChance;
    if (isLit) {
      const warm = rand() < 0.72;
      ctx.fillStyle = warm ? '#7c8c96' : '#647d8c';
      ectx.fillStyle = warm ? '#ffda85' : '#bce6ff';
      ectx.fillRect(x + 1, y + 1, w - 2, h - 2);
    } else {
      ctx.fillStyle = rand() < 0.5 ? '#263849' : '#2f4558';
    }
    ctx.fillRect(x, y, w, h);

    // Импост (перегородка окна)
    ctx.fillStyle = 'rgba(220, 230, 240, 0.16)';
    ctx.fillRect(x + Math.floor(w * 0.5), y, 2, h);
    if (isLit) {
      ectx.fillStyle = '#000000';
      ectx.fillRect(x + Math.floor(w * 0.5), y, 2, h);
    }
  };

  if (facadeType === 'grid') {
    // Классическая сетка окон с подоконниками
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cellW + 13;
        const y = r * cellH + 14;
        const w = cellW - 26;
        const h = cellH - 26;
        drawWindow(x, y, w, h, 0.3);
        // Подоконник
        ctx.fillStyle = hexToCss(accentHex);
        ctx.globalAlpha = 0.35;
        ctx.fillRect(x - 2, y + h + 1, w + 4, 3);
        ctx.globalAlpha = 1.0;
      }
    }
  } else if (facadeType === 'ribbon') {
    // Ленточное остекление с узкими межэтажными поясами
    for (let r = 0; r < rows; r++) {
      // Акцентная полоса перекрытия
      ctx.fillStyle = hexToCss(accentHex);
      ctx.globalAlpha = 0.25;
      ctx.fillRect(0, r * cellH, size, 12);
      ctx.globalAlpha = 1.0;

      const y = r * cellH + 15;
      const h = cellH - 22;
      for (let c = 0; c < cols; c++) {
        const x = c * cellW + 3;
        const w = cellW - 6;
        drawWindow(x, y, w, h, 0.35);
      }
    }
  } else {
    // 'balcony': чередование широких лоджий и глухих/узких стен
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const isLoggia = (c % 2 === 0);
        if (isLoggia) {
          // Нижняя панель лоджии
          const x = c * cellW + 6;
          const y = r * cellH + 10;
          const w = cellW - 12;
          const h = cellH - 16;
          drawWindow(x, y, w, Math.floor(h * 0.58), 0.32);
          ctx.fillStyle = hexToCss(accentHex);
          ctx.fillRect(x, y + Math.floor(h * 0.58), w, Math.ceil(h * 0.42));
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(x, y + Math.floor(h * 0.58), w, 2);
        } else {
          // Обычное узкое окно или глухой простенок
          if ((r + c) % 3 !== 0) {
            const x = c * cellW + 18;
            const y = r * cellH + 15;
            const w = cellW - 36;
            const h = cellH - 28;
            drawWindow(x, y, w, h, 0.24);
          }
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const res = { map, emissiveMap };
  windowTextureCache.set(key, res);
  return res;
}

/**
 * Получить кэшированный фасадный материал с окнами.
 */
export function getFacadeMaterial(facadeType, wallHex, accentHex, seed = 1) {
  const key = `fac_${facadeType}_${wallHex}_${accentHex}_${seed}`;
  if (facadeMaterialCache.has(key)) {
    return facadeMaterialCache.get(key);
  }

  const { map, emissiveMap } = getWindowTextures(facadeType, wallHex, accentHex, seed);
  const mat = new THREE.MeshStandardMaterial({
    name: key,
    map,
    emissive: 0xffffff,
    emissiveMap,
    emissiveIntensity: isNightMode ? 1.15 : 0.08,
    roughness: facadeType === 'ribbon' ? 0.55 : 0.85,
    metalness: facadeType === 'ribbon' ? 0.18 : 0.04,
    flatShading: true,
  });

  mat.userData.dayEmissive = 0.08;
  mat.userData.nightEmissive = 1.15;
  nightEmissiveMaterials.add(mat);

  facadeMaterialCache.set(key, mat);
  return mat;
}

/**
 * Переключить глобальный режим День / Ночь для всех кэшированных материалов.
 */
export function setMaterialsNightMode(night) {
  isNightMode = night;
  for (const mat of nightEmissiveMaterials) {
    mat.emissiveIntensity = night ? mat.userData.nightEmissive : mat.userData.dayEmissive;
  }
}

export function getNightMode() {
  return isNightMode;
}
