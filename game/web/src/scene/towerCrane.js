import * as THREE from 'three';
import { scenery } from './scenery.js';

const gold = 0xffb523, brace = 0xe58912, steel = 0x384452, white = 0xf3f0e2;

// A lattice is batched into a single draw call per moving assembly.
function beam(kit, color, a, b, gauge = .12) {
  const [x,y,z] = a;
  const dx = b[0]-x, dy = b[1]-y, dz = b[2]-z;
  kit.box(color, x+dx/2, y+dy/2, z+dz/2, Math.hypot(dx,dy,dz), gauge, gauge,
    -Math.atan2(dz,dx), Math.atan2(dy,Math.hypot(dx,dz)));
}

export function towerCrane(parent, x, z, roofHeight, phase = 0) {
  const foundation = new THREE.Group();
  foundation.name = 'tower-crane';
  foundation.position.set(x,0,z);
  parent.add(foundation);
  function assembly(base) {
    const node = new THREE.Group();
    base.add(node);
    return node;
  }
  const mast = assembly(foundation), head = assembly(foundation), trolley = assembly(head);
  const hoist = assembly(trolley), hook = assembly(trolley);
  const foot = scenery(foundation);
  foot.box(0x858985,0,.24,0,4,.65,4);
  for (const i of [-1,1]) for (const j of [-1,1]) {
    foot.box(steel,i*1.35,.67,j*1.35,.64,.26,.64);
    beam(foot,gold,[i*1.35,.78,j*1.35],[i*.86,3.8,j*.86],.24);
  }
  foot.finish();

  const tower = scenery(mast);
  const sections = Math.ceil((roofHeight+10)/3.2);
  const height = sections*3.2;
  for (const sign of [-1,1]) {
    const s = sign*.85;
    for (const t of [-.85,.85]) tower.box(gold,s,height/2,t,.21,height,.21);
    for (let i=0; i<sections; i++) {
      const y = i*3.2, k = i%2 ? -.85 : .85;
      tower.box(gold,s,y,0,.16,.17,1.8);
      tower.box(gold,0,y,s,1.8,.17,.16);
      beam(tower,brace,[s,y,k],[s,y+3.2,-k],.145);
      beam(tower,brace,[k,y,s],[-k,y+3.2,s],.145);
    }
  }
  tower.finish();

  const jib = scenery(head);
  jib.add('drum',steel,0,0,0,3.35,.73,3.35);
  jib.box(gold,-3,.55,0,10,.45,3.15);
  for (const side of [-1,1]) {
    const s = side*.76;
    jib.box(gold,11,1,s,22,.21,.21);
    for (let i=0;i<11;i++) {
      beam(jib, i===10 ? white : gold,[2*i,1,s],[2*i+1,2.4,0]);
      beam(jib,brace,[2*i+1,2.4,0],[2*i+2,1,s]);
      jib.box(gold,i*2,1,0,.15,.15,1.6);
    }
    beam(jib,gold,[-1.4,.8,s],[0,7,0],.25);
    beam(jib,gold,[1.4,.8,s],[0,7,0],.25);
    beam(jib,steel,[-7.6,1.1,s],[0,7,0],.085);
    beam(jib,steel,[0,7,0],[17,2.4,0],.085);
    jib.box(steel,-4.7,1.8,side*1.48,6.6,.09,.09);
    for (let i=2;i<=8;i++) jib.box(steel,-i,1.26,side*1.48,.08,1.1,.08);
  }
  jib.box(gold,11,2.4,0,20.2,.19,.19);
  for (let i=0;i<4;i++) jib.box(0x69717a,-7.72+i*.84,.03,0,.77,2.55,2.55);
  jib.box(white,-3.23,1.35,0,2.25,1.04,1.93);
  jib.box(0x21435a,1.12,1.69,1.57,2.13,2.04,1.32);
  for (const y of [.66,2.76]) jib.box(gold,1.12,y,1.57,2.4,.23,1.58);
  for (const i of [0,1.92]) jib.box(white,i,1.7,2.24,.12,2,.12);
  jib.box(0xe64232,0,7.15,0,.46,.43,.46);
  jib.finish();
  const carriage = scenery(trolley);
  carriage.box(steel,0,.83,0,1.48,.45,1.88);
  carriage.finish();
  const cable = scenery(hoist);
  for(const s of [-1,1]) cable.box(steel,s*.27,-.5,0,.069,1,.069);
  cable.finish();
  const pulley = scenery(hook);
  pulley.box(0xff9d0b,0,0,0,1,.91,.64);
  pulley.box(steel,0,0,0,.28,.96,.68,0,.36);
  pulley.finish();
  const curve = new THREE.Mesh(new THREE.TorusGeometry(.35,.092,6,16,Math.PI*1.56),
    new THREE.MeshStandardMaterial({color:steel}));
  curve.position.set(0,-.8,0);
  curve.rotation.z = Math.PI/2;
  hook.add(curve);
  function update(h, time) {
    head.position.y = h + 10;
    mast.scale.y = head.position.y / height;
    head.rotation.y = -.62 + .28*Math.sin(time*.13+phase);
    trolley.position.x = 13 + 4*Math.sin(time*.2+phase);
    const drop = 5.2 + 1.65*Math.sin(time*.46+phase);
    hoist.position.y = .8;
    hoist.scale.y = drop;
    hook.position.y = .8-drop;
  }
  update(roofHeight,0);
  return update;
}
