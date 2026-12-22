// Reuse the game's instanced blob batch. A near silhouette is assembled from
// last rendered joints, shifted to the new origin. No traversal or second skin pass.
const segments = [
  ['legL','kneeL',0.17], ['kneeL','footL',0.14],
  ['legR','kneeR',0.17], ['kneeR','footR',0.14],
  ['armL','elbowL',0.13], ['elbowL','handL',0.11],
  ['armR','elbowR',0.13], ['elbowR','handR',0.11],
  ['body','head',0.39], ['head','head',0.245],
];

export function projectPerson (g, dx, dz, reach, opacity, put, now) {
  const st=g.userData.skin?.userData.q;
  if (!st?.near || !st.lastT || st.noWalk || g.userData.far || g.userData.qSeat || now-st.lastT>120) return false;
  const J=st.F.J, bones=st.bones, p=g.position;
  if (J.head<0 || J.body<0 || Math.abs(p.x-st.lx)+Math.abs(p.z-st.lz)>1.5) return false;
  const scale=g.scale.y, y=p.y+st.lift+0.026;
  const offX=p.x-st.lx, offZ=p.z-st.lz;
  for (let i=0;i<segments.length;i++) {
    const part=segments[i], start=bones[J[part[0]]], end=bones[J[part[1]]];
    if (!start || !end) continue;
    const a=start.matrixWorld.elements, b=end.matrixWorld.elements;
    const low=Math.max(0,a[13]-y), high=Math.max(0,b[13]-y);
    const ax=a[12]+dx*low*reach, az=a[14]+dz*low*reach;
    const bx=b[12]+dx*high*reach, bz=b[14]+dz*high*reach;
    const w=part[2]*scale, length=Math.hypot(ax-bx,az-bz);
    put((ax+bx)*0.5+offX,y,(az+bz)*0.5+offZ,Math.atan2(bx-ax,bz-az),
      w*1.78,(length+w*0.83)*1.78,opacity*(i>=8 ? 0.9 : 0.69));
  }
  return true;
}
