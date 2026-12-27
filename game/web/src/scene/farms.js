import * as THREE from 'three';
import { scenery } from './scenery.js';

const PI=Math.PI;
const cream=0xffe9ba, timber=0x864f32, iron=0x364355;
function homestead(kit, field, mill, flip) {
  const {add,box} = kit;
  kit.at(field.x,field.z,flip);
  box(0xc3aa70,0,.16,0,31,.14,49);
  box(0xe0c18d,0,.245,1,32,.06,6);
  // Timber barn, white corner boards, crossed sliding doors and metal ridge.
  const barn=mill?0xad4834:0xce7946;
  box(barn,-3,4,-11,15,7.7,12);
  for(const side of [-1,1]) {
    box(0x384b58,-3,9.52,-11+side*3.3,16.6,.55,7.95,0,0,side*.53);
    for(const end of [-1,1]) box(cream,-3+side*7.38,4,-11+end*6,.4,7.8,.39);
    box(timber,-3+side*1.84,3.19,-4.88,3.55,5.77,.32);
    for(const tilt of [-1,1]) box(cream,-3+side*1.84,3.2,-4.63,.23,6.41,.17,0,.53*tilt);
    box(cream,-3+side*3.77,3.26,-4.85,.28,6.2,.48);
  }
  for(let i=0;i<8;i++) box(barn,-3,8+i*.41,-11,15,.43,11.9-i*1.47);
  box(cream,-3,6.45,-4.81,8.2,.41,.49);
  box(iron,-3,11.62,-11,16.75,.44,.58);
  add('drum',0xb1bdb9,9,6.3,-12,6.8,12.6,6.8);
  add('roof',0x536574,9,14.1,-12,7.3,3,7.3);
  for (let i=0;i<4;i++) add('drum',iron,9,1.2+3.55*i,-12,6.95,.2,6.95);
  for (const side of [-1,1]) {
    for(let i=0;i<6;i++) box(cream,side*14,.99,5+i*3.75,.26,1.88,.26);
    for(const y of [.77,1.49]) box(cream,side*14,y,14.4,.19,.22,19);
  }
  for(let i=0;i<5;i++) {
    const x = -10+(i%3)*3.45 + (i>2 ? 1.7:0);
    const y = i<3?1.95:4.85;
    add('drum',0xe0a63b,x,y,10,3.36,4,3.36,0,0,PI/2);
    for(const dz of [-1,1]) add('drum',0xa56c23,x,y,10+dz,3.43,.15,3.43,0,0,PI/2);
  }
  if (mill) {
    add('taper',cream,5,8.36,14,9.8,16.5,9.8);
    add('roof',0xb43e2e,5,19.2,14,8.9,5.5,8.9);
    add('drum',timber,5,16.4,14,7.2,.62,7.2);
    box(timber,5,2.4,18.62,2.3,4.5,.42);
    box(iron,5,8,18.05,1.4,2,.35);
  } else {
    for (let i=0;i<3;i++) {
      add('drum',timber,4+i*3.9,2,15+i%2*4,.55,4,.55);
      add('leaf',0x679043,4+i*3.9,5,15+i%2*4,5,5.6,5);
    }
  }
}

function windmill(group, field, yaw) {
  const hub = new THREE.Group();
  hub.position.set(field.x+5*Math.cos(yaw)+19*Math.sin(yaw),14,
    field.z+19*Math.cos(yaw)-5*Math.sin(yaw));
  hub.rotation.y = yaw;
  const rotor = new THREE.Group();
  hub.add(rotor);
  group.add(hub);
  const kit = scenery(rotor);
  for(let i=0;i<4;i++) {
    const angle = i*PI/2;
    const blade = (u,v,w,h,c) => kit.box(c,u*Math.cos(angle)-v*Math.sin(angle),
      u*Math.sin(angle)+v*Math.cos(angle),c===cream ? -.11 : 0,w,h,.4,0,angle);
    blade(0,6,.43,12,timber);
    blade(1.25,8,2.16,8,cream);
    for(let j=0;j<5;j++) blade(1.21,4+j*2,2.63,.17,timber);
  }
  kit.add('drum',iron,0,0,.1,2.2,1.4,2.2,0,0,PI/2);
  kit.finish();
  return rotor;
}

function tractor(parent, color) {
  const body = new THREE.Group(), kit = scenery(body);
  parent.add(body);
  kit.box(iron,0,1.19,0,2.65,.85,5.25);
  kit.box(color,0,2.14,1.43,2.8,1.49,3.4);
  kit.box(0x87baca,0,3.24,-1.15,2.67,2.63,2.26);
  kit.box(color,0,4.66,-1.15,3.29,.36,2.76);
  kit.box(iron,0,2,3.19,2,.94,.2);
  kit.add('drum',iron,.9,3.66,1.4,.3,1.82,.3);
  for(const s of [-1,1]) {
    kit.box(cream,s,2.53,3.3,.52,.44,.18);
    kit.box(color,s*1.75,2.94,-1.45,1.3,.24,3.35);
    for(const z of [-2.26,-.05]) kit.box(iron,s*1.34,3.24,z,.18,2.6,.18);
    for(const z of [-1.47,1.92]) {
      const d=z<0 ? 2.85:1.92;
      kit.add('drum',0x25252a,s*1.87,d/2+.13,z,d,1.07,d,0,PI/2);
      kit.add('drum',0xffc555,s*2.43,d/2+.13,z,d*.56,.15,d*.56,0,PI/2);
    }
  }
  kit.box(iron,0,.98,-3.49,.45,.5,2.52);
  kit.box(0xe45728,0,.9,-4.56,6.3,.52,1.06);
  for(let i=-4;i<=4;i++) kit.box(iron,i*.68,.51,-4.83,.22,.72,.72,0,0,.43);
  kit.finish();
  return body;
}

// Two parallel furrows joined by tangent semicircles at the headlands.
export function farmRoute(distance, length, radius=7.6) {
  const straight=length-32, half=straight+PI*radius;
  const dir=Math.floor(distance/half)%2 ? -1:1, s=distance%half;
  const angle=Math.max(0,s-straight)/radius;
  return {
    x:dir*(Math.min(s,straight)-straight/2+radius*Math.sin(angle)),
    z:-dir*radius*Math.cos(angle), yaw:dir*PI/2-angle,
  };
}

export function farms(group, plan, kit) {
  const rotors=[], vehicles=[];
  plan.fields.forEach((f,i)=>{
    const yaw = f.width > f.depth ? 0 : PI/2;
    if(i%2===0) {
      const offset=(Math.max(f.width,f.depth)-32)/2;
      const site={x:f.x-offset*Math.cos(yaw),z:f.z+offset*Math.sin(yaw)};
      homestead(kit,site,i%4===0,yaw);
      if(i%4===0) rotors.push(windmill(group,site,yaw));
    } else {
      const frame=new THREE.Group();
      frame.position.set(f.x,0,f.z);
      frame.rotation.y=yaw;
      group.add(frame);
      const length=Math.max(f.width,f.depth);
      const body=tractor(frame,[0x469142,0xe74528,0x4484b9,0x95b22c][(i-1)/2]);
      const furrows = [-1,1].map(side=>{
        const strip = new THREE.Mesh(new THREE.BoxGeometry(1,.06,6.2),
          new THREE.MeshStandardMaterial({color:0x825934,roughness:1}));
        strip.position.set(0,.21,side*7.6);
        strip.receiveShadow=true;
        frame.add(strip);
        return strip;
      });
      vehicles.push({length,body,offset:i*19,furrows});
    }
  });
  return time=>{
    rotors.forEach((rotor,i)=>rotor.rotation.z=time*(.51+.1*i));
    for (const {length,body,offset,furrows} of vehicles) {
      const distance = time*4.2+offset;
      const {x,z,yaw}=farmRoute(distance,length);
      const straight=length-32;
      const half=straight+7.6*PI;
      // Each successive lap alternates cultivation and planting.
      furrows.forEach((strip,j)=>{
        const t=(distance-j*half+4*half)%(4*half);
        const progress = Math.min(straight,Math.max(.01,t%(2*half)-4.5));
        strip.scale.x = t<2*half ? progress : straight-progress;
        strip.visible = strip.scale.x>.02;
        strip.position.x=(j===0?1:-1)*(t<2*half ? (progress-straight)/2 : progress/2);
      });
      body.position.set(x,0,z);
      body.rotation.y=yaw;
    }
  };
}
