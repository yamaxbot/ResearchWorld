import * as THREE from 'three';

export function streets(bundle, group, kit) {
  const {box, add} = kit;
  const nodes = new Map(bundle.roadGraph.nodes.map(n => [n.id,n]));
  const lamps = [], pools = [];
  const dark = 0x283744;
  for (const edge of bundle.roadGraph.edges) {
    const from = nodes.get(edge.from), to = nodes.get(edge.to);
    const yaw = Math.atan2(to.x-from.x, to.z-from.z);
    kit.at(to.x, to.z, yaw);
    const local = (x,y,z) => new THREE.Vector3(to.x+x*Math.cos(yaw)+z*Math.sin(yaw),y,
      to.z+z*Math.cos(yaw)-x*Math.sin(yaw));
    for (const dist of [24,60,96,132]) {
      add('drum',dark,-9,4,-dist,.23,8,.23);
      add('taper',dark,-9,.78,-dist,.64,1.55,.64);
      box(dark,-7.6,8.24,-dist,3.3,.22,.26,0,.2);
      box(dark,-5.8,8.55,-dist,2,.32,.84);
      lamps.push(local(-5.8,8.34,-dist));
      pools.push(local(-5,.29,-dist));
    }
  }
  const lanterns = [];
  for (const {center} of bundle.blocks) {
    kit.at(center.x,center.z);
    for (const [x,z] of [[3,16.9],[-3,-16.9],[16.9,-3],[-16.9,3]]) {
      add('drum',dark,x,1.9,z,.22,3.5,.22);
      add('taper',dark,x,.63,z,.67,.83,.67);
      add('roof',dark,x,4.65,z,1.56,.59,1.56);
      lanterns.push(new THREE.Vector3(center.x+x,4,center.z+z));
    }
  }
  kit.at(0,0);
  function instances(geo, mat, points, name) {
    const mesh = new THREE.InstancedMesh(geo,mat,points.length);
    mesh.name = name;
    points.forEach((v,i)=>mesh.setMatrixAt(i,new THREE.Matrix4().setPosition(v)));
    group.add(mesh);
    return mesh;
  }
  const gardenLights = instances(new THREE.CylinderGeometry(.51,.4,.8,8),
    new THREE.MeshBasicMaterial(),lanterns,'garden-lanterns');
  const fixtures = instances(new THREE.BoxGeometry(1.65,.22,.78),new THREE.MeshBasicMaterial(),
    lamps,'street-lights');
  lamps.forEach((point,i)=>{
    const edge = bundle.roadGraph.edges[Math.floor(i/4)];
    const vertical = nodes.get(edge.from).x === nodes.get(edge.to).x;
    fixtures.setMatrixAt(i,new THREE.Matrix4().makeRotationY(vertical ? 0 : Math.PI/2).setPosition(point));
  });
  // Soft pools use a single radial texture instead of hundreds of dynamic shadow maps.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(48,48,0,48,48,48);
  fade.addColorStop(0,'#fff4bd'); fade.addColorStop(.4,'#ffbb6655'); fade.addColorStop(1,'#ffad4400');
  ctx.fillStyle = fade;
  ctx.fillRect(0,0,96,96);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const gardenGlow = instances(new THREE.PlaneGeometry(16,16).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({map,transparent:true,opacity:.45,depthWrite:false,
      blending:THREE.AdditiveBlending}),lanterns.map(v=>v.clone().setY(.43)),'garden-light-pools');
  const glow = instances(new THREE.PlaneGeometry(27,27).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({ map, transparent:true, opacity:.5, depthWrite:false,
      blending:THREE.AdditiveBlending }),pools,'pools-of-light');
  function setNight(night) {
    glow.visible = gardenGlow.visible = night;
    gardenLights.material.color.setHex(night ? 0xffdfa0 : 0xe7e3cc);
    fixtures.material.color.setHex(night ? 0xffedab : 0xc5c9bb);
  }
  setNight(false);
  return { setNight,dispose:()=>map.dispose() };
}
