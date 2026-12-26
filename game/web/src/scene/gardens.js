const TAU = 2 * Math.PI;
export const gardens = ['Фонтаны','Сакура','Лилии','Перголы','Сад камней','Розарий','Ельник','Скульптуры','Фруктовый сад'];

export function gardenIndex(block, cityId) {
  let hash = 0;
  for (const ch of String(cityId)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  // A 3x3 neighbourhood contains all nine designs, even after expanding the map.
  return ((block.column % 3 + 3) % 3 + 3 * ((block.row % 3 + 3) % 3) + hash) % 9;
}

export function plantCourtyard(kit, block, cityId) {
  const {x,z} = block.center;
  const {add,box} = kit;
  const style = gardenIndex(block,cityId);
  const pale=0xe7d8b6, wood=0x955938, leaves=0x387557;
  const disk = (color,x,y,z,d,h) => add('drum',color,x,y,z,d,h,d);
  const bush = (color,x,y,z,d) => add('leaf',color,x,y,z,d,d*.85,d);
  kit.at(x,z);
  box(0x87b969,0,.226,0,47,.027,47);
  disk(pale,0,.282,0,10,.04);
  disk(0xc39774,0,.32,0,7.7,.04);
  disk(0xf1dfbd,0,.357,0,6.7,.04);
  // The eight wedges keep both the diagonal and axial paths open.
  for (let i=0; i<8; i++) {
    const a = Math.floor(i/2)*Math.PI/2, sign = i%2 ? 1 : -1;
    kit.at(x+sign*6.6*Math.cos(a)+14.4*Math.sin(a),
      z+14.4*Math.cos(a)-sign*6.6*Math.sin(a),a);
    disk(0x608e53,0,.265,0,8,.05);
    const feature = i%2 === 0;
    if (style===0 && feature) {
      disk(pale,0,.58,0,7.5,.65);
      disk(0x49cadd,0,.93,0,6.7,.13);
      add('taper',pale,0,1.63,0,1.6,1.4,1.6);
      disk(pale,0,2.37,0,3.4,.28);
      disk(0x67dced,0,2.55,0,3,.15);
      add('roof',0xb4f7fa,0,3.42,0,.72,1.7,.72);
      for(let j=0;j<8;j++) disk(0x9debf5,1.45*Math.cos(j*TAU/8),1.7,1.45*Math.sin(j*TAU/8),.13,1.55);
    } else if (style===2 && feature) {
      disk(0x87b4aa,0,.34,0,7.75,.16);
      disk(0x359da7,0,.43,0,7,.06);
      for(let j=0;j<9;j++) {
        const t=j*TAU/9;
        bush(0xa89e87,3.6*Math.sin(t),.53,3.6*Math.cos(t),.83);
        if(j%2) {
          disk(0x83c14b,2*Math.cos(t),.49,2*Math.sin(t),1.16,.07);
          bush(0xff9fb1,2*Math.cos(t),.75,2*Math.sin(t),.57);
        }
      }
    } else if(style===3 && feature) {
      disk(0xd6b088,0,.36,0,7.8,.23);
      for(const u of [-2,2]) {
        for(const v of [-2,2]) box(wood,u,2.44,v,.44,4.25,.44);
        box(wood,u,4.56,0,.56,.5,6);
      }
      for(let j=-3;j<=3;j++) {
        box(0xcc8653,0,4.93,j*.85,6.1,.3,.39);
        bush(j%2 ? 0x835ab3 : leaves,2*Math.cos(j*2),5.1,j*.8,1.48);
      }
    } else if(style===4) {
      disk(0xe6d8af,0,.34,0,7.65,.16);
      for(let j=0;j<3;j++) {
        const h=feature? 4-j : 2.6-j*.55;
        add('leaf',j%2?0x656f77:0x879094,1.57*j-1.6,.44+h*.4,Math.sin(4*j),2.3,h,2,j,.28);
      }
      bush(leaves,-1,.83,2,1.9);
    } else if(style===5 || (style===0 && !feature)) {
      disk(leaves,0,.65,0,7.35,.78);
      disk(0x763c3b,0,1.1,0,5.85,.17);
      for(let j=0;j<12;j++) {
        const t=TAU*j/12;
        bush([0xf05568,0xffae55,0xffed99,0xd578b4][i%4],2.25*Math.sin(t),1.38,2.25*Math.cos(t),1.24);
      }
      bush(0xfff2d3,0,1.52,0,2.5);
    } else if(style===7 && feature) {
      disk(pale,0,.66,0,6.8,.78);
      box(0x595962,0,1.42,0,2.9,.74,2.9);
      for(let j=0;j<3;j++) add('gem',[0xd37442,0xe5a459,0x47a49a][j],0,2.96+j*1.84,0,3.4,3.4,3.4,j*.7,.38);
    } else if(style===6) {
      for(let j=-1;j<=1;j++) {
        const h=j===0?9:5;
        disk(wood,j*2,1,j%2, .49,2);
        add('roof',j===0?0x236052:0x459473,j*2,h*.48+1,j%2,4,h,4);
      }
    } else {
      disk(wood,0,2,0,.73,3.9);
      const tint=style===1 ? (feature?0xffabbb:0xf58da1) : style===8 ? 0x78a23b : leaves;
      bush(tint,0,5,0,6.3);
      bush(style===1?0xffccd6:0x94be53,1.5,6.4,.5,3.92);
      bush(tint,-1.7,4,1.35,3.46);
      if(style===8) for(let j=0;j<9;j++) bush(0xff6036,3*Math.sin(j*TAU/9),5+j%2,3*Math.cos(j*TAU/9),.73);
    }
    // Keep the seats beside the axial walkway, outside the diagonal shortcut.
    const seat = -sign*4.48;
    box(wood,seat,.88,-1.6,.89,.21,3.1);
    box(wood,seat+sign*.44,1.28,-1.6,.14,.72,3.1);
    for (const k of [-1,1]) box(0x334a41,seat,.53,-1.6+k,.75,.67,.23);
    for (let k=0;k<4;k++) {
      const u = sign*(3.65+k*1.32);
      bush(k%2 ? 0x518c44 : 0x3e7547,u,.97,3.48,1.94);
      bush(k%2 ? 0xffcd71 : 0xf58ca6,u,1.68,3.48,.65);
    }
    box(0xc6b897,sign*3.5,.32,3.6,12,.24,.46);
  }
  kit.at(0,0);
}
