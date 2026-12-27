import * as THREE from 'three';
import { BUILDING_CATALOG } from '/models/src/assets/buildings.js';
import { fitScaleFromSize } from '../src/scene/cityScene.js';
import { createLiveCityBundle } from '../src/data/liveCity.js';
import { buildLayerProfiles, layers } from '../src/scene/layerProfiles.js';
import { deriveBuildingState, selectBuildingAsset } from '../src/domain/buildingState.js';
import { applyArchitecture } from '../src/scene/analyticalDetails.js';
import { projectBundleAtYear } from '../src/domain/timeline.js';

export async function audit() {
  const boxes = new Map();
  for (const spec of BUILDING_CATALOG) {
    const model = spec.create();
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty() || !Number.isFinite(box.max.y)) throw Error(spec.id);
    boxes.set(spec.id, box);
    model.traverse(o => o.geometry?.dispose());
  }
  const catalog = await (await fetch('/api/catalog')).json();
  let examined = 0, minGap = Infinity;
  for (const {id} of catalog.directions) for (const mode of ['weak','popular']) {
    const url = '/api/cities/'+id+'/'+mode+'?release_id='+catalog.releaseId;
    const bundle = createLiveCityBundle(await (await fetch(url)).json());
    if (!bundle.technologies.length) continue;
    function inspect(view, profiles) {
      const placed = [];
      for (const tech of view.technologies) {
        const plot = view.plots.find(p=>p.id===tech.plotId);
        const profile = profiles.get(tech.id);
        const state = deriveBuildingState({...tech.metrics, technologyId:tech.id,
          popularity:profile ? profile.height : tech.metrics.popularity}, {}, plot);
        const asset = applyArchitecture(selectBuildingAsset(state,view.assetManifest),state,profile);
        const bounds = boxes.get(asset.assetId).clone();
        const scale = fitScaleFromSize(bounds.getSize(new THREE.Vector3()),plot,state.targetScaleXZ,state.targetHeight,profile);
        bounds.applyMatrix4(new THREE.Matrix4().makeScale(scale.x,scale.y,scale.z));
        if (profile?.cars && bounds.min.z < -8.8) throw Error('Parking overlap '+tech.id);
        bounds.applyMatrix4(new THREE.Matrix4().makeRotationY(plot.yaw));
        bounds.translate(new THREE.Vector3(plot.position.x,0,plot.position.z));
        for (const prev of placed) {
          const gap = Math.max(prev.min.x-bounds.max.x,bounds.min.x-prev.max.x,
            prev.min.z-bounds.max.z,bounds.min.z-prev.max.z);
          if (!(gap > 0)) throw Error('Overlap '+id+' '+tech.id);
          minGap = Math.min(minGap,gap);
        }
        placed.push(bounds);
        examined++;
      }
    }
    for (const layer of layers) inspect(bundle,buildLayerProfiles(bundle,layer));
    for (let year=bundle.referenceYear-6;year<bundle.referenceYear;year++)
      inspect(projectBundleAtYear(bundle,year),new Map());
  }
  return {models:boxes.size,examined,minGap};
}
