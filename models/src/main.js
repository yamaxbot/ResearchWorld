import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BUILDING_CATALOG } from './assets/buildings.js';
import { VEHICLE_CATALOG } from './assets/vehicles.js';
import { CHARACTER_CATALOG } from './assets/characters.js';
import { BUILDING_COLOR_SCHEMES, VEHICLE_COLORS, CHARACTER_SCHEMES } from './palette.js';
import { setMaterialsNightMode } from './materials.js';
import { exportToGLB } from './exporter.js';

const CATALOGS = {
  buildings: BUILDING_CATALOG,
  vehicles: VEHICLE_CATALOG,
  characters: CHARACTER_CATALOG,
};

const SCHEME_LISTS = {
  buildings: BUILDING_COLOR_SCHEMES,
  vehicles: VEHICLE_COLORS,
  characters: CHARACTER_SCHEMES,
};

// --- Утилиты подсчёта метрик ---
function countTriangles(obj) {
  let tris = 0;
  let meshes = 0;
  obj.traverse((n) => {
    if (n.isMesh && n.geometry) {
      meshes++;
      const g = n.geometry;
      tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    }
  });
  return { tris: Math.round(tris), meshes };
}

function measureObject(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);
  return {
    w: size.x,
    h: size.y,
    d: size.z,
    minY: box.min.y,
  };
}

// --- Инициализация Three.js сцены ---
const canvasContainer = document.getElementById('viewport');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 800);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
canvasContainer.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495;

// Свет (День / Ночь)
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3b4252, 0.95);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff5e4, 1.75);
sunLight.position.set(45, 75, 40);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 260;
const shadowRange = 75;
sunLight.shadow.camera.left = -shadowRange;
sunLight.shadow.camera.right = shadowRange;
sunLight.shadow.camera.top = shadowRange;
sunLight.shadow.camera.bottom = -shadowRange;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

// Плоскость земли и сетка
const groundMat = new THREE.MeshStandardMaterial({ color: 0x222834, roughness: 0.96, metalness: 0.0 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const gridHelper = new THREE.GridHelper(240, 120, 0x3a4659, 0x283140);
gridHelper.position.y = 0.005;
scene.add(gridHelper);

// Контейнер для текущих ассетов
const stageGroup = new THREE.Group();
stageGroup.name = 'stage';
scene.add(stageGroup);

// --- Состояние приложения ---
const state = {
  category: 'buildings',
  index: 0,
  gridMode: false,
  nightMode: false,
  animateDemo: true,
  schemeOffset: 0,
  activeRoot: null,
};

// --- DOM элементы ---
const tabButtons = document.querySelectorAll('.tab-btn');
const listEl = document.getElementById('model-list');
const gridBtn = document.getElementById('btn-grid');
const nightBtn = document.getElementById('btn-night');
const recolorBtn = document.getElementById('btn-recolor');
const exportBtn = document.getElementById('btn-export');
const exportCatBtn = document.getElementById('btn-export-cat');
const prevBtn = document.getElementById('btn-prev');
const nextBtn = document.getElementById('btn-next');
const cardId = document.getElementById('card-id');
const cardName = document.getElementById('card-name');
const cardTris = document.getElementById('card-tris');
const cardSize = document.getElementById('card-size');
const cardMeta = document.getElementById('card-meta');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2400);
}

function applyTheme(night) {
  state.nightMode = night;
  setMaterialsNightMode(night);
  if (night) {
    scene.background = new THREE.Color(0x0c111b);
    scene.fog = new THREE.Fog(0x0c111b, 110, 360);
    hemiLight.color.setHex(0x3a4e73);
    hemiLight.groundColor.setHex(0x111520);
    hemiLight.intensity = 0.55;
    sunLight.color.setHex(0x88a8e6);
    sunLight.intensity = 0.5;
    groundMat.color.setHex(0x141923);
    nightBtn.textContent = 'День';
    nightBtn.classList.add('active');
  } else {
    scene.background = new THREE.Color(0x18202c);
    scene.fog = new THREE.Fog(0x18202c, 130, 420);
    hemiLight.color.setHex(0xdbeafe);
    hemiLight.groundColor.setHex(0x3b4252);
    hemiLight.intensity = 0.95;
    sunLight.color.setHex(0xfff5e4);
    sunLight.intensity = 1.75;
    groundMat.color.setHex(0x222834);
    nightBtn.textContent = 'Ночь';
    nightBtn.classList.remove('active');
  }
}

function clearStage() {
  while (stageGroup.children.length) {
    stageGroup.remove(stageGroup.children[0]);
  }
  state.activeRoot = null;
}

function frameCamera(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 2);
  const dist = maxDim * (state.gridMode ? 1.15 : 1.75);
  camera.position.set(center.x + dist * 0.72, center.y + dist * 0.52, center.z + dist * 0.82);
  controls.target.copy(center);
  controls.update();
}

function renderSidebarList() {
  const catalog = CATALOGS[state.category];
  listEl.innerHTML = '';
  catalog.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.className = 'list-item' + (!state.gridMode && idx === state.index ? ' active' : '');
    const badge = item.floors ? `${item.floors} эт.` : (item.kind || item.role || '');
    btn.innerHTML = `<span class="li-id">${item.shortId}</span><span class="li-name">${item.name}</span><span class="li-tag">${badge}</span>`;
    btn.addEventListener('click', () => {
      state.gridMode = false;
      state.index = idx;
      state.schemeOffset = 0;
      gridBtn.classList.remove('active');
      renderStage();
    });
    listEl.appendChild(btn);
  });
}

function renderStage() {
  clearStage();
  const catalog = CATALOGS[state.category];
  const schemes = SCHEME_LISTS[state.category];

  if (state.gridMode) {
    const gridGroup = new THREE.Group();
    gridGroup.name = `${state.category}_grid`;

    const cols = state.category === 'buildings' ? 10 : 5;
    const spacingX = state.category === 'buildings' ? 32 : state.category === 'vehicles' ? 5.2 : 1.7;
    const spacingZ = state.category === 'buildings' ? 30 : state.category === 'vehicles' ? 9.5 : 1.9;
    const rows = Math.ceil(catalog.length / cols);

    catalog.forEach((item, idx) => {
      const schemeIdx = (item.defaultScheme + state.schemeOffset) % schemes.length;
      const model = item.create(schemeIdx);
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      model.position.set(
        (col - (cols - 1) / 2) * spacingX,
        0,
        (row - (rows - 1) / 2) * spacingZ
      );
      gridGroup.add(model);
    });

    stageGroup.add(gridGroup);
    state.activeRoot = gridGroup;

    const { tris, meshes } = countTriangles(gridGroup);
    const dim = measureObject(gridGroup);
    cardId.textContent = `${state.category}/* (${catalog.length} шт.)`;
    cardName.textContent = `Сетка: вся категория`;
    cardTris.textContent = `${tris.toLocaleString('ru-RU')} tris (ср. ${Math.round(tris / catalog.length)})`;
    cardSize.textContent = `${dim.w.toFixed(0)} × ${dim.h.toFixed(1)} × ${dim.d.toFixed(0)} м`;
    cardMeta.textContent = `Draw calls: ${meshes} · Расцветка: ${schemes[state.schemeOffset % schemes.length].name}`;
    frameCamera(gridGroup);
  } else {
    const item = catalog[state.index];
    const schemeIdx = (item.defaultScheme + state.schemeOffset) % schemes.length;
    const model = item.create(schemeIdx);
    stageGroup.add(model);
    state.activeRoot = model;

    const { tris, meshes } = countTriangles(model);
    const dim = measureObject(model);
    const schemeName = schemes[schemeIdx].name;

    cardId.textContent = item.id;
    cardName.textContent = item.name;
    cardTris.textContent = `${tris} tris · ${meshes} mesh`;
    cardSize.textContent = `${dim.w.toFixed(2)} × ${dim.h.toFixed(2)} × ${dim.d.toFixed(2)} м`;
    const extra = item.floors
      ? `${item.type} · ${item.floors} эт. · фасад: ${item.facade}`
      : (item.kind ? `Класс: ${item.kind} · 4 отд. колеса` : `Тип: ${item.role} · 6 костей-групп`);
    cardMeta.textContent = `${extra} · Палитра: ${schemeName}`;
    frameCamera(model);
  }

  renderSidebarList();
}

// --- Обработчики UI ---
tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    tabButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.category = btn.dataset.cat;
    state.index = 0;
    state.schemeOffset = 0;
    renderStage();
  });
});

gridBtn.addEventListener('click', () => {
  state.gridMode = !state.gridMode;
  gridBtn.classList.toggle('active', state.gridMode);
  renderStage();
});

nightBtn.addEventListener('click', () => {
  applyTheme(!state.nightMode);
});

recolorBtn.addEventListener('click', () => {
  state.schemeOffset += 1;
  renderStage();
});

prevBtn.addEventListener('click', () => {
  const len = CATALOGS[state.category].length;
  state.gridMode = false;
  gridBtn.classList.remove('active');
  state.index = (state.index - 1 + len) % len;
  state.schemeOffset = 0;
  renderStage();
});

nextBtn.addEventListener('click', () => {
  const len = CATALOGS[state.category].length;
  state.gridMode = false;
  gridBtn.classList.remove('active');
  state.index = (state.index + 1) % len;
  state.schemeOffset = 0;
  renderStage();
});

exportBtn.addEventListener('click', async () => {
  if (!state.activeRoot) return;
  const item = CATALOGS[state.category][state.index];
  const filename = state.gridMode ? `${state.category}_all.glb` : `${item.shortId}.glb`;
  try {
    const bytes = await exportToGLB(state.activeRoot, filename);
    showToast(`Сохранено: ${filename} (${(bytes / 1024).toFixed(1)} КБ)`);
  } catch (err) {
    console.error('Export error:', err);
    showToast('Ошибка экспорта: ' + err.message);
  }
});

exportCatBtn.addEventListener('click', async () => {
  const catalog = CATALOGS[state.category];
  const schemes = SCHEME_LISTS[state.category];
  const bundle = new THREE.Group();
  bundle.name = `${state.category}_pack`;
  const cols = state.category === 'buildings' ? 10 : 5;
  const stepX = state.category === 'buildings' ? 32 : state.category === 'vehicles' ? 5.2 : 1.7;
  const stepZ = state.category === 'buildings' ? 30 : state.category === 'vehicles' ? 9.5 : 1.9;

  catalog.forEach((item, idx) => {
    const m = item.create((item.defaultScheme + state.schemeOffset) % schemes.length);
    m.position.set((idx % cols) * stepX, 0, Math.floor(idx / cols) * stepZ);
    bundle.add(m);
  });

  try {
    const filename = `${state.category}_pack_${catalog.length}.glb`;
    const bytes = await exportToGLB(bundle, filename);
    showToast(`Экспорт категории: ${filename} (${(bytes / 1024).toFixed(1)} КБ)`);
  } catch (err) {
    console.error('Category export error:', err);
    showToast('Ошибка экспорта категории: ' + err.message);
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Диагностическая функция для автопроверки всех 70 моделей ---
window.__runAssetAudit = function () {
  const report = {};
  for (const [cat, list] of Object.entries(CATALOGS)) {
    let minTris = Infinity;
    let maxTris = 0;
    let sumTris = 0;
    let maxGroundErr = 0;
    const issues = [];
    for (const item of list) {
      const obj = item.create(item.defaultScheme);
      const { tris } = countTriangles(obj);
      const dim = measureObject(obj);
      minTris = Math.min(minTris, tris);
      maxTris = Math.max(maxTris, tris);
      sumTris += tris;
      const gErr = Math.abs(dim.minY);
      maxGroundErr = Math.max(maxGroundErr, gErr);
      if (gErr > 0.01) issues.push(`${item.id}: minY=${dim.minY.toFixed(4)}`);
      if (cat === 'vehicles') {
        const wheels = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'].filter((w) => obj.getObjectByName(w));
        if (wheels.length !== 4) issues.push(`${item.id}: wheels=${wheels.length}`);
      }
      if (cat === 'characters') {
        const bones = ['torso', 'head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'].filter((b) => obj.getObjectByName(b));
        if (bones.length !== 6) issues.push(`${item.id}: bones=${bones.length}`);
      }
    }
    report[cat] = {
      count: list.length,
      minTris,
      maxTris,
      avgTris: Math.round(sumTris / list.length),
      maxGroundErr: Number(maxGroundErr.toFixed(4)),
      issues,
    };
  }
  return report;
};

// --- Цикл рендера + лёгкая демонстрационная анимация колёс и шага ---
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime();

  if (state.animateDemo && state.activeRoot && !state.gridMode) {
    if (state.category === 'vehicles') {
      for (const wName of ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']) {
        const w = state.activeRoot.getObjectByName(wName);
        if (w) w.rotation.x = t * 2.2;
      }
    } else if (state.category === 'characters') {
      const swing = Math.sin(t * 3.5) * 0.35;
      const lLeg = state.activeRoot.getObjectByName('leftLeg');
      const rLeg = state.activeRoot.getObjectByName('rightLeg');
      const lArm = state.activeRoot.getObjectByName('leftArm');
      const rArm = state.activeRoot.getObjectByName('rightArm');
      if (lLeg) lLeg.rotation.x = swing;
      if (rLeg) rLeg.rotation.x = -swing;
      if (lArm) lArm.rotation.x = -swing * 0.7;
      if (rArm) rArm.rotation.x = swing * 0.7;
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

applyTheme(false);
renderStage();
animate();
