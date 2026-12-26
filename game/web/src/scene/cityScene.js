import { towerCrane } from './towerCrane.js';
import * as THREE from 'three';
import { BUILDING_CATALOG } from '../../../../models/src/assets/buildings.js';
import { setMaterialsNightMode } from '../../../../models/src/materials.js';
import { deriveBuildingState, selectBuildingAsset } from '../domain/buildingState.js';
import { buildLiveActivityAllocation } from '../domain/activity.js';
import { createSimulation, updateTraffic } from '../domain/simulation.js';
import { getParkingSummary } from '../domain/parking.js';
import { buildLiveEnvironment } from './liveEnvironment.js';
import { createCameraController } from './cameraController.js';
import { attachScenePicker } from './picking.js';
import { createLiveAgentRenderer } from './liveAgentRenderer.js';
import { buildLayerProfiles, isSnapshot, layers } from './layerProfiles.js';
import { analyticalDetails, applyArchitecture } from './analyticalDetails.js';

const DYNAMICS_COLORS = {
  growth: 0x2f855a, // ботанический зелёный (рост в палитре Felt)
  stable: 0x69685f, // приглушённый камень (стабильно)
  decline: 0xc26d27, // тёплая терракота (спад)
  no_data: 0x9c998e, // архивный нейтральный (нет данных)
};

const SKY_DAY_HEX = 0xe8e5db;
const SKY_NIGHT_HEX = 0x161614;
const HIGHLIGHT_SELECTED_HEX = 0xf33f75; // фирменный акцент Felt маджента
const HIGHLIGHT_HOVER_HEX = 0xdc8c46; // тёплый янтарь при наведении

const BUILDING_BY_ID = new Map(BUILDING_CATALOG.map((item) => [item.id, item]));

function createConstructionOverlay(width, depth) {
  const g = new THREE.Group();
  g.name = 'construction_overlay';

  const fenceMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.75 });

  const hw = width / 2 - 0.8;
  const hd = depth / 2 - 0.8;
  const barH = 1.2;

  const front = new THREE.Mesh(new THREE.BoxGeometry(width - 1.4, barH, 0.25), fenceMat);
  front.position.set(0, barH / 2, hd);
  g.add(front);

  const back = new THREE.Mesh(new THREE.BoxGeometry(width - 1.4, barH, 0.25), fenceMat);
  back.position.set(0, barH / 2, -hd);
  g.add(back);

  const left = new THREE.Mesh(new THREE.BoxGeometry(0.25, barH, depth - 1.4), fenceMat);
  left.position.set(-hw, barH / 2, 0);
  g.add(left);

  const right = new THREE.Mesh(new THREE.BoxGeometry(0.25, barH, depth - 1.4), fenceMat);
  right.position.set(hw, barH / 2, 0);
  g.add(right);

  towerCrane(g, -hw + 1.8, -hd + 1.8, 28);
  return g;
}

function createPlotPlinth(plot, dynamics) {
  const w = plot.buildableEnvelope.maxWidth;
  const d = plot.buildableEnvelope.maxDepth;
  const group = new THREE.Group();

  // Базовая площадка участка (тёплый камень в духе картографии Felt)
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(w, 0.14, d),
    new THREE.MeshStandardMaterial({ color: 0xd8d5c9, roughness: 0.94 }),
  );
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  group.add(pad);

  // Тонкий цветной кант динамики по периметру участка (не трогает общий кэш материалов models/)
  const rimMat = new THREE.MeshStandardMaterial({
    color: DYNAMICS_COLORS[dynamics] ?? DYNAMICS_COLORS.stable,
    roughness: 0.65,
  });
  const rimThick = 0.55;
  const rimH = 0.22;
  const mkBar = (bw, bd, x, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, rimH, bd), rimMat);
    m.position.set(x, 0.14, z);
    group.add(m);
  };
  mkBar(w + 0.2, rimThick, 0, d / 2);
  mkBar(w + 0.2, rimThick, 0, -d / 2);
  mkBar(rimThick, d + 0.2, w / 2, 0);
  mkBar(rimThick, d + 0.2, -w / 2, 0);

  // Кольцо подсветки при выборе / наведении
  const highlightMat = new THREE.MeshBasicMaterial({
    color: HIGHLIGHT_SELECTED_HEX,
    transparent: true,
    opacity: 0.0,
  });
  const hlGroup = new THREE.Group();
  const mkHl = (bw, bd, x, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.36, bd), highlightMat);
    m.position.set(x, 0.26, z);
    hlGroup.add(m);
  };
  mkHl(w + 1.2, 0.7, 0, d / 2 + 0.45);
  mkHl(w + 1.2, 0.7, 0, -d / 2 - 0.45);
  mkHl(0.7, d + 1.2, w / 2 + 0.45, 0);
  mkHl(0.7, d + 1.2, -w / 2 - 0.45, 0);
  group.add(hlGroup);

  return { group, rimMat, highlightMat };
}

/**
 * Измеряет габариты 3D-модели в единичном масштабе один раз при создании меша.
 * Позволяет пересчитывать масштаб зданий на 60 FPS при перемотке времени без Box3-обхода.
 */
function measureBaseSize(modelGroup) {
  modelGroup.scale.set(1, 1, 1);
  modelGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(modelGroup);
  const size = new THREE.Vector3();
  box.getSize(size);
  return { x: Math.max(1, size.x), y: Math.max(1, size.y), z: Math.max(1, size.z) };
}

export function fitScaleFromSize(baseSize, plot, targetScaleXZ, targetHeight, profile) {
  const maxW = plot.buildableEnvelope.maxWidth - 2.2;
  const maxD = plot.buildableEnvelope.maxDepth - (profile?.cars ? 11.6 : 2.2);
  const maxH = plot.buildableEnvelope.maxHeight;

  const maxFitXZ = Math.min(maxW / baseSize.x, maxD / baseSize.z);
  const finalXZ = Math.min(maxFitXZ, targetScaleXZ);
  const maxScaleY = maxH / baseSize.y;
  const finalY = Math.min(maxScaleY, targetHeight / baseSize.y);

  return { x: finalXZ, y: finalY, z: finalXZ };
}

/**
 * Монтирует 3D-сцену демо-города (mountCityScene из game/docs/functions.md §1).
 */
export function mountCityScene(initialBundle, containerEl, callbacks = {}) {
  let bundle = initialBundle;
  let reducedMotion = Boolean(callbacks.initialReducedMotion);
  let isNight = false;
  let selectedTechId = null;
  let hoveredTechId = null;
  let disposed = false;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(
    containerEl.clientWidth || window.innerWidth,
    containerEl.clientHeight || window.innerHeight,
  );
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  containerEl.innerHTML = '';
  containerEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY_DAY_HEX);
  const sceneExtent = bundle.extent || 180;
  scene.fog = new THREE.Fog(SKY_DAY_HEX, sceneExtent * 2, sceneExtent * 5);

  const camera = new THREE.PerspectiveCamera(
    46,
    (containerEl.clientWidth || window.innerWidth) /
      Math.max(1, containerEl.clientHeight || window.innerHeight),
    1,
    Math.max(700, sceneExtent * 8),
  );

  // Освещение
  const hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0x7b8878, 0.9);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xfff7e6, 1.35);
  const lightCenter = bundle.mapCenter || { x: 0, z: 0 };
  dirLight.position.set(lightCenter.x + 85, Math.max(130, sceneExtent * 1.1), lightCenter.z + 75);
  dirLight.target.position.set(lightCenter.x, 0, lightCenter.z);
  scene.add(dirLight.target);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 20;
  dirLight.shadow.camera.far = Math.max(360, sceneExtent * 4);
  const sc = Math.max(115, sceneExtent);
  dirLight.shadow.camera.left = -sc;
  dirLight.shadow.camera.right = sc;
  dirLight.shadow.camera.top = sc;
  dirLight.shadow.camera.bottom = -sc;
  dirLight.shadow.bias = -0.0004;
  scene.add(dirLight);

  // Окружение
  const environment = buildLiveEnvironment(bundle);
  scene.add(environment.group);

  // Камера
  const cameraCtrl = createCameraController(
    camera,
    renderer.domElement,
    bundle.startCamera,
    bundle.explorationBounds || bundle.bounds,
    callbacks.onFlight,
  );
  cameraCtrl.setReducedMotion(reducedMotion);

  // Здания
  const buildingsRoot = new THREE.Group();
  buildingsRoot.name = 'technology_buildings';
  scene.add(buildingsRoot);

  const buildingInstances = new Map(); // techId -> { wrapper, modelGroup, assetId, plinth, transition, plot, state }
  let selectableRegistry = [];
  const details = analyticalDetails(scene, buildingInstances);
  let layer = document.documentElement.dataset.rwLayer || 'popularity';
  let profiles = buildLayerProfiles(bundle, layer);
  function renderDetails() {
    details.render(profiles, isNight);
    details.select(selectedTechId);
  }
  function changeLayer(event) {
    if (!layers.includes(event.detail)) return;
    layer = event.detail;
    if (!isSnapshot(bundle)) return;
    profiles = buildLayerProfiles(bundle, layer);
    for (const tech of bundle.technologies) {
      const inst = buildingInstances.get(tech.id);
      if (inst) updateBuildingForTimeline(tech, inst.plot);
    }
    renderDetails();
  }
  document.addEventListener('rw-layer', changeLayer);

  function updateHighlights() {
    for (const [techId, inst] of buildingInstances.entries()) {
      if (techId === selectedTechId) {
        inst.plinth.highlightMat.color.setHex(HIGHLIGHT_SELECTED_HEX);
        inst.plinth.highlightMat.opacity = 0.94;
      } else if (techId === hoveredTechId) {
        inst.plinth.highlightMat.color.setHex(HIGHLIGHT_HOVER_HEX);
        inst.plinth.highlightMat.opacity = 0.72;
      } else {
        inst.plinth.highlightMat.opacity = 0.0;
      }
    }
  }

  function disposeObject3D(obj) {
    obj.traverse((child) => {
      if (child.isMesh && child.geometry) {
        if (child.isInstancedMesh) child.dispose();
        child.geometry.dispose();
      }
    });
  }

  function visualState(tech, plot) {
    const profile = profiles.get(tech.id);
    const state = deriveBuildingState(
      { technologyId: tech.id, ...tech.metrics, lifecycle: tech.lifecycle,
        popularity: profile ? profile.height : tech.metrics.popularity },
      { version: 'demo-v1', minHeight: 14 },
      plot,
      bundle.assetManifest,
    );
    const assetChoice = selectBuildingAsset(state, bundle.assetManifest, { neutralSchemeIdx: 4 });
    applyArchitecture(assetChoice, state, profile);
    return { state, assetChoice, profile };
  }

  function instantiateBuilding(tech, plot, animateFromPrev = null) {
    const { state, assetChoice, profile } = visualState(tech, plot);
    const catalogItem = BUILDING_BY_ID.get(assetChoice.assetId) || BUILDING_CATALOG[7];

    let inst = buildingInstances.get(tech.id);
    if (!inst) {
      const wrapper = new THREE.Group();
      wrapper.name = `building_wrapper_${tech.id}`;
      wrapper.position.set(plot.position.x, 0.18, plot.position.z);
      wrapper.rotation.y = plot.yaw;
      wrapper.userData = { technologyId: tech.id };

      const plinth = createPlotPlinth(plot, state.dynamics);
      wrapper.add(plinth.group);
      const path = new THREE.Mesh(new THREE.BoxGeometry(2.6,.06,1),
        new THREE.MeshStandardMaterial({color:0xdacdb5, roughness:.92}));
      path.receiveShadow = true;
      wrapper.add(path);
      plinth.entry = path;

      if (tech.lifecycle === 'construction') {
        wrapper.add(
          createConstructionOverlay(plot.buildableEnvelope.maxWidth, plot.buildableEnvelope.maxDepth),
        );
      }

      buildingsRoot.add(wrapper);
      inst = {
        wrapper,
        modelGroup: null,
        baseSize: null,
        assetId: null,
        plinth,
        plot,
        state,
        transition: null,
        timelineTarget: null,
      };
      buildingInstances.set(tech.id, inst);
    }

    const prevScale = inst.modelGroup ? inst.modelGroup.scale.clone() : new THREE.Vector3(0.85, 0.25, 0.85);
    const assetChanged = inst.assetId !== assetChoice.assetId || inst.schemeIdx !== assetChoice.schemeIdx;

    if (assetChanged || !inst.modelGroup) {
      if (inst.modelGroup) {
        inst.wrapper.remove(inst.modelGroup);
        disposeObject3D(inst.modelGroup);
      }
      const meshGroup = catalogItem.create(assetChoice.schemeIdx);
      meshGroup.position.y = 0.14;
      meshGroup.userData = { technologyId: tech.id };
      inst.baseSize = measureBaseSize(meshGroup);
      inst.wrapper.add(meshGroup);
      inst.modelGroup = meshGroup;
      inst.assetId = assetChoice.assetId;
      inst.schemeIdx = assetChoice.schemeIdx;
    }

    const targetScale = fitScaleFromSize(
      inst.baseSize,
      plot,
      state.targetScaleXZ,
      state.targetHeight,
      profile,
    );
    inst.state = state;
    inst.timelineTarget = null;
    inst.plinth.rimMat.color.setHex(DYNAMICS_COLORS[state.dynamics] ?? DYNAMICS_COLORS.stable);

    if (reducedMotion || !animateFromPrev) {
      inst.modelGroup.scale.set(targetScale.x, targetScale.y, targetScale.z);
      inst.transition = null;
    } else {
      const startScale = assetChanged
        ? new THREE.Vector3(targetScale.x * 0.92, Math.max(0.35, targetScale.y * 0.65), targetScale.z * 0.92)
        : prevScale;
      inst.modelGroup.scale.copy(startScale);
      inst.transition = {
        elapsed: 0,
        duration: 0.72,
        from: startScale,
        to: new THREE.Vector3(targetScale.x, targetScale.y, targetScale.z),
      };
    }
  }

  /**
   * Высокопроизводительное обновление всех зданий под текущий момент времени таймлайна.
   * Не пересоздаёт геометрию без смены архитектурной ступени и сохраняет точную высоту кровли
   * при переходе между ступенями (tier 0 -> 1 -> 2), чтобы здания росли плавно без рывков.
   */
  function updateBuildingForTimeline(tech, plot, instant = false) {
    const inst = buildingInstances.get(tech.id);
    if (!inst || !inst.modelGroup) {
      instantiateBuilding(tech, plot, false);
      return;
    }

    const { state, assetChoice, profile } = visualState(tech, plot);

    if (inst.assetId !== assetChoice.assetId || inst.schemeIdx !== assetChoice.schemeIdx) {
      // Сохраняем текущую фактическую высоту перед заменой модели, чтобы крыша не «прыгала»
      const prevWorldHeight = inst.modelGroup.scale.y * (inst.baseSize?.y || 1);
      const catalogItem = BUILDING_BY_ID.get(assetChoice.assetId) || BUILDING_CATALOG[7];
      inst.wrapper.remove(inst.modelGroup);
      disposeObject3D(inst.modelGroup);
      const meshGroup = catalogItem.create(assetChoice.schemeIdx);
      meshGroup.position.y = 0.14;
      meshGroup.userData = { technologyId: tech.id };
      inst.baseSize = measureBaseSize(meshGroup);
      inst.wrapper.add(meshGroup);
      inst.modelGroup = meshGroup;
      inst.assetId = assetChoice.assetId;
      inst.schemeIdx = assetChoice.schemeIdx;
      const matched = fitScaleFromSize(inst.baseSize, plot, state.targetScaleXZ, prevWorldHeight, profile);
      inst.modelGroup.scale.set(matched.x, matched.y, matched.z);
    }

    const targetScale = fitScaleFromSize(inst.baseSize, plot, state.targetScaleXZ, state.targetHeight, profile);
    // A parking bay may reappear on return to the present. Contract the
    // footprint before the next frame, even when height is still interpolating.
    if (profile?.cars) {
      inst.modelGroup.scale.x = Math.min(inst.modelGroup.scale.x, targetScale.x);
      inst.modelGroup.scale.z = Math.min(inst.modelGroup.scale.z, targetScale.z);
    }
    inst.state = state;
    inst.transition = null;
    inst.plinth.rimMat.color.setHex(DYNAMICS_COLORS[state.dynamics] ?? DYNAMICS_COLORS.stable);

    if (reducedMotion || instant) {
      inst.modelGroup.scale.set(targetScale.x, targetScale.y, targetScale.z);
      inst.timelineTarget = null;
    } else {
      if (!inst.timelineTarget) inst.timelineTarget = new THREE.Vector3();
      inst.timelineTarget.set(targetScale.x, targetScale.y, targetScale.z);
    }
  }

  function rebuildSelectableRegistry() {
    selectableRegistry = Array.from(buildingInstances.values()).map((inst) => inst.wrapper);
  }

  // Первичное наполнение зданий
  for (const tech of bundle.technologies) {
    const plot = bundle.plots.find((p) => p.id === tech.plotId);
    if (plot) instantiateBuilding(tech, plot, false);
  }
  rebuildSelectableRegistry();
  renderDetails();

  // Симуляция агентов
  const initialAllocation = buildLiveActivityAllocation(bundle);
  const simulation = createSimulation(bundle, initialAllocation, 2026);
  const agentRenderer = createLiveAgentRenderer(scene);
  agentRenderer.sync(simulation, 0, reducedMotion);

  // Picking (выбор зданий кликом)
  const picker = attachScenePicker(renderer.domElement, camera, () => selectableRegistry, {
    onHover(techId, clientX, clientY) {
      if (hoveredTechId !== techId) {
        hoveredTechId = techId;
        updateHighlights();
      }
      callbacks.onHover?.(techId, clientX, clientY);
    },
    onSelect(techId) {
      selectedTechId = techId;
      details.select(selectedTechId);
      updateHighlights();
      callbacks.onSelect?.(techId);
    },
  });

  // Resize & Visibility (пауза при скрытой вкладке)
  let isHidden = document.hidden;
  const onVisibilityChange = () => {
    isHidden = document.hidden;
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const onResize = () => {
    if (disposed) return;
    const w = containerEl.clientWidth || window.innerWidth;
    const h = Math.max(1, containerEl.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  // Главный цикл
  let lastTime = performance.now();
  let rafId = 0;

  function animate(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (isHidden) return;

    // Плавные переходы зданий (animateBuildingTransition + непрерывный рост по таймлайну)
    const smoothAlpha = 1 - Math.exp(-14 * dt);
    for (const inst of buildingInstances.values()) {
      if (inst.transition && inst.modelGroup) {
        inst.transition.elapsed += dt;
        const t = Math.min(1, inst.transition.elapsed / inst.transition.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        inst.modelGroup.scale.lerpVectors(inst.transition.from, inst.transition.to, ease);
        if (t >= 1) inst.transition = null;
      } else if (inst.timelineTarget && inst.modelGroup) {
        inst.modelGroup.scale.lerp(inst.timelineTarget, smoothAlpha);
        if (inst.modelGroup.scale.distanceToSquared(inst.timelineTarget) < 1e-6) {
          inst.modelGroup.scale.copy(inst.timelineTarget);
          inst.timelineTarget = null;
        }
      }
    }

    // Локальная симуляция (останавливается в reducedMotion, оставляя статичную репрезентацию)
    if (!reducedMotion) {
      updateTraffic(simulation, dt);
      environment.update?.(simulation.simTime);
    }
    // Track the real footprint during animated changes of year and layer.
    for (const {plinth, plot, baseSize, modelGroup} of buildingInstances.values()) {
      if (!plinth.entry || !baseSize) continue;
      const width = baseSize.x * modelGroup.scale.x + 1.05;
      const depth = baseSize.z * modelGroup.scale.z + 1.05;
      plinth.group.scale.set(width / plot.buildableEnvelope.maxWidth, 1, depth / plot.buildableEnvelope.maxDepth);
      const end = 14.15;
      const start = depth/2;
      plinth.entry.scale.z = Math.max(.05, end - start);
      plinth.entry.position.set(0,.067,(start+end)/2);
    }
    agentRenderer.sync(simulation, dt, reducedMotion);

    cameraCtrl.update(dt);
    details.update(reducedMotion ? 0 : dt);
    renderer.render(scene, camera);
    callbacks.onRender?.();
  }
  rafId = requestAnimationFrame(animate);

  return {
    applyTimelineSnapshot(projectedBundle, options = {}) {
      const changed = isSnapshot(bundle) !== isSnapshot(projectedBundle);
      bundle = projectedBundle;
      if (changed) profiles = buildLayerProfiles(bundle, layer);
      simulation.bundle = projectedBundle;
      const plotById = new Map(bundle.plots.map((p) => [p.id, p]));
      const instant = Boolean(options.instant);
      for (const tech of bundle.technologies) {
        const plot = plotById.get(tech.plotId);
        if (plot) updateBuildingForTimeline(tech, plot, instant);
      }
      if (changed) renderDetails();
    },
    getCameraTelemetry() {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      const bearingDeg = ((Math.atan2(dir.x, -dir.z) * 180) / Math.PI + 360) % 360;
      const altitude = Math.max(1, camera.position.y);
      const zoom = Number(Math.max(1, Math.min(20, 16 - Math.log2(altitude / 24))).toFixed(1));
      return {
        x: Number(camera.position.x.toFixed(1)),
        z: Number(camera.position.z.toFixed(1)),
        bearingDeg: Number(bearingDeg.toFixed(1)),
        altitude: Number(altitude.toFixed(0)),
        zoom,
      };
    },
    /**
     * Проецирует мировые координаты крыш указанных зданий в 2D-координаты контейнера сцены
     * для плавающих пинов Felt поверх 3D-канваса.
     */
    projectBuildingAnchors(techIds) {
      const w = containerEl.clientWidth || window.innerWidth;
      const h = containerEl.clientHeight || window.innerHeight;
      const v = new THREE.Vector3();
      const result = new Map();
      for (const id of techIds) {
        const inst = buildingInstances.get(id);
        if (!inst || !inst.modelGroup) continue;
        const liveHeight = Math.max(10, inst.modelGroup.scale.y * (inst.baseSize?.y || 14));
        v.set(inst.plot.position.x, liveHeight + 3.2, inst.plot.position.z);
        v.project(camera);
        const visible = v.z >= -1 && v.z <= 1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05;
        result.set(id, {
          x: (v.x * 0.5 + 0.5) * w,
          y: (-v.y * 0.5 + 0.5) * h,
          visible,
        });
      }
      return result;
    },
    focusBuilding(technologyId) {
      const inst = buildingInstances.get(technologyId);
      if (!inst) return;
      cameraCtrl.focusPoint(inst.plot.position.x, inst.state.targetHeight * 0.65, inst.plot.position.z, 54);
    },
    focusDistrict(districtId) {
      const d = bundle.districts.find((item) => item.id === districtId);
      if (!d) return;
      cameraCtrl.focusPoint(d.cameraTarget.x, d.cameraTarget.y, d.cameraTarget.z, 76);
    },
    resetOverview() {
      cameraCtrl.resetOverview();
    },
    setCameraMode(mode) {
      return cameraCtrl.setMode(mode);
    },
    setNightMode(night) {
      isNight = Boolean(night);
      setMaterialsNightMode(isNight);
      details.setNight(isNight);
      environment.setNightMode(isNight);
      agentRenderer.setNightMode?.(isNight);
      if (isNight) {
        scene.background.setHex(SKY_NIGHT_HEX);
        scene.fog.color.setHex(SKY_NIGHT_HEX);
        hemiLight.intensity = 0.35;
        dirLight.intensity = 0.45;
        dirLight.color.setHex(0x93c5fd);
      } else {
        scene.background.setHex(SKY_DAY_HEX);
        scene.fog.color.setHex(SKY_DAY_HEX);
        hemiLight.intensity = 0.94;
        dirLight.intensity = 1.32;
        dirLight.color.setHex(0xfff9ec);
      }
    },
    setReducedMotion(enabled) {
      reducedMotion = Boolean(enabled);
      cameraCtrl.setReducedMotion(reducedMotion);
      if (reducedMotion) {
        for (const inst of buildingInstances.values()) {
          if (inst.transition && inst.modelGroup) {
            inst.modelGroup.scale.copy(inst.transition.to);
            inst.transition = null;
          }
          if (inst.timelineTarget && inst.modelGroup) {
            inst.modelGroup.scale.copy(inst.timelineTarget);
            inst.timelineTarget = null;
          }
        }
      }
    },
    setSelectedTechnology(techId) {
      selectedTechId = techId || null;
      details.select(selectedTechId);
      updateHighlights();
    },
    getMetricsSnapshot() {
      return {
        releaseId: bundle.releaseId,
        carsCount: simulation.cars.length,
        parkedCarsCount: simulation.cars.filter((c) => c.state === 'parked').length,
        pedestriansCount: simulation.pedestrians.length,
        parking: getParkingSummary(simulation.parkingState),
      };
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('rw-layer', changeLayer);
      details.dispose();
      window.removeEventListener('resize', onResize);
      picker.dispose();
      cameraCtrl.dispose();
      agentRenderer.dispose();
      environment.dispose();
      for (const inst of buildingInstances.values()) {
        disposeObject3D(inst.wrapper);
        // Plinth/overlay materials belong to this scene; facade materials belong to models' shared cache.
        const ownMaterials = new Set();
        for (const child of inst.wrapper.children) {
          if (child === inst.modelGroup) continue;
          child.traverse((obj) => {
            if (obj.material)
              for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material])
                ownMaterials.add(mat);
          });
        }
        ownMaterials.forEach((mat) => mat.dispose());
      }
      buildingInstances.clear();
      setMaterialsNightMode(false);
      renderer.dispose();
      containerEl.innerHTML = '';
    },
  };
}
