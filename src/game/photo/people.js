import * as THREE from '../../vendor/three.module.min.js';
import { receive } from '../sunshadow.js';

let material;
// Normals and fabric/skin classification live with the cached outfit, not with each NPC.
export function nearPerson (geo, C, F) {
  if (!material) {
    material = new THREE.MeshLambertMaterial({ vertexColors:true });
    material.userData.keep = material.userData.shared = true;
    material.defines = { ...material.defines, PHOTO_PERSON:1 };
    material.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute vec2 garment; varying vec4 personRest;\n' +
        sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          personRest = vec4(position.x + position.z*0.68, position.y, garment);
        `);
      sh.fragmentShader = 'varying vec4 personRest;\n' +
        sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          // Cloth pattern follows the bind pose, even when the arms swing.
          vec2 cloth = personRest.xy;
          float footprint = max(fwidth(cloth.x),fwidth(cloth.y));
          float hem = sin(cloth.y*87.0 + 1.6*sin(cloth.x*12.0) + 0.6*sin(cloth.y*44.0));
          float weave = sin(cloth.x*770.0+cloth.y*162.0)*sin(cloth.y*619.0);
          float detail = 0.085*hem*(1.0-smoothstep(0.01,0.038,footprint))
                       + 0.07*weave*(1.0-smoothstep(0.001,0.005,footprint));
          diffuseColor.rgb *= personRest.w * (1.0 + detail*personRest.z);
        `);
    };
    receive(material);
  }
  if (!C.smooth) {
    geo.computeVertexNormals();
    C.smooth = geo.attributes.normal;
    const mask = new Uint8Array(2*C.nV);
    for (let i=0;i<C.nV;i++) {
      const role = C.pal[C.mat[i]].role;
      const h = (C.pos.getY(i) - F.y0)/F.h;
      // Contact at the shoes, hem, collar and lower jaw.
      const shade = 0.32*Math.max(0,1-h*12) + 0.16*Math.max(0,1-Math.abs(h-0.534)*36)
        + 0.18*Math.max(0,1-Math.abs(h-0.841)*30) + Math.max(0,-C.smooth.getY(i))*0.105;
      mask[i*2] = role === 'shirt' || role === 'pants' || role === 'hat' ? 255 : 0;
      mask[i*2+1] = Math.round(255*(1-shade));
    }
    C.garment = new THREE.BufferAttribute(mask,2,true);
  }
  geo.setAttribute('normal',C.smooth);
  geo.setAttribute('garment',C.garment);
  return material;
}

const { clamp, smoothstep } = THREE.MathUtils;
const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion();
const a=v(), b=v(), c=v(), axis=v(), pole=v(), goal=v(), knee=v(), u=v(), w=v(), scl=v();
const rot=q(), parent=q(), spin=q(), tmp=q(), rootQ=q(), inv=new THREE.Matrix4();

export function distanceWeight (st, camera) {
  if (!camera || st.noWalk || !camera.isPerspectiveCamera) return 0;
  const e=st.g.matrixWorld.elements, eye=camera.matrixWorld.elements;
  const d2=(e[12]-eye[12])**2 + (e[13]-eye[13])**2 + (e[14]-eye[14])**2;
  return 1 - smoothstep(d2, 9*9, 20*20);
}

// Preserve fractional stride between clips of different durations. During a blend
// interpolate travelled distance per cycle, then sample both poses at one phase.
export function gait (st, step, run, side, dt, scale, skip, apply) {
  const b = run && !side ? smoothstep(st.v,1.75,3.55) : 0;
  st.run += (b-st.run)*(1-Math.exp(-dt*9));
  const walk = side || step;
  const mix = run && !side ? (st.run<0.015 ? 0 : st.run>0.985 ? 1 : st.run) : 0;
  const stride = walk.T*walk.speed*(1-mix) + (mix ? run.T*run.speed*mix : 0);
  st.phase = ((st.phase ?? st.t) + dt*st.v/Math.max(0.03,stride*scale))%1;
  const weight = mix*st.w;
  if (mix < 1) apply(st,walk,st.phase*walk.nF,true,st.w*(1-mix)/(1-weight),skip);
  if (mix > 0) apply(st,run,st.phase*run.nF,true,weight,skip);
}

function localTurn (st, j, x,y,z) {
  if (j < 0) return;
  const bone=st.bones[j], angle=Math.hypot(x,y,z);
  if (angle < 1e-5) return;
  axis.set(x/angle,y/angle,z/angle);
  parent.identity();
  for(let p=bone.parent;p;p=p.parent) parent.premultiply(p.quaternion);
  axis.applyQuaternion(parent.invert());
  bone.quaternion.premultiply(rot.setFromAxisAngle(axis,angle));
}
export function balance (st, now, dt, amount, occupied, driver) {
  const J = st.F.J, seed=(st.qd.seed || 0) % 941;
  const breath = Math.sin(now*0.001*(1.32+(seed%7)*0.051)+seed);
  const rest = amount*(1-st.w);
  const yaw = st.g.rotation.y;
  const dy = yaw - (st.heading ?? yaw);
  st.heading = yaw;
  const turn = dt>0 ? clamp(Math.atan2(Math.sin(dy),Math.cos(dy))/dt,-2.8,2.8) : 0;
  st.turn = (st.turn || 0) + (turn - (st.turn || 0)) * (1-Math.exp(-dt*6.5));
  const lean = driver ? driver.steer * 0.085 : amount * st.w * st.turn * 0.028;
  const sway = Math.sin(now*0.00087+seed*3.1)*rest;
  const nod = amount * st.w * st.run * 0.065;
  if (!occupied) localTurn(st,J.body,nod + breath*rest*0.014,lean*0.38,0.016*sway - lean);
  localTurn(st,J.head,-nod*0.72 - breath*rest*0.009,lean*1.35+0.034*sway,lean*0.56);
}

// Two-link solve in world space. Keep the bend plane of the authored knee.
// Some of the rigs have independent ankle targets, others parent ankle to shin.
function foot (st, top, mid, end, sign, now, dt, influence, heightAt) {
  if (top < 0 || mid < 0 || end < 0) return false;
  const thigh=st.bones[top], shin=st.bones[mid], ankle=st.bones[end];
  if (shin.parent!==thigh) return false;
  thigh.getWorldPosition(a); shin.getWorldPosition(b); ankle.getWorldPosition(c);
  const base = st.g.matrixWorld.elements[13] + st.lift;
  const scale = st.k*st.g.scale.y;
  const offset = (st.F.RP[end].y-st.F.y0)*scale;
  const planted = 1-smoothstep(c.y-base-offset,0.014,0.128);
  const leg = sign<0 ? st.contactL : st.contactR;
  if (now>leg.next && planted>0.15) {
    const h = heightAt(c.x,c.z);
    leg.lift = Number.isFinite(h) && Math.abs(h-base)<0.20 ? h-base : 0;
    leg.next = now + 95;
  }
  const want = planted * clamp(base + offset + leg.lift - c.y,-0.072,0.145);
  leg.y += (want - leg.y)*(1-Math.exp(-dt*23));
  const shift = leg.y*influence;
  if (Math.abs(shift)<0.001) return false;
  goal.copy(c); goal.y+=shift;
  return solveChain(st,thigh,shin,ankle,false,sign);
}

// Shared analytic solve for the legs and the courier's arms. Input positions
// a, b, c and goal are scratch vectors and are consumed synchronously.
function solveChain (st,thigh,shin,ankle,arm,sign) {
  const lenA=a.distanceTo(b), lenB=b.distanceTo(c);
  if (lenA<0.05 || lenB<0.05) return false;
  axis.subVectors(goal,a);
  const dist=clamp(axis.length(),Math.abs(lenA-lenB)+1e-5,lenA+lenB-1e-5);
  axis.normalize(); goal.copy(a).addScaledVector(axis,dist);
  const proj = (lenA*lenA-lenB*lenB+dist*dist)/(2*dist);
  pole.subVectors(b,a); pole.addScaledVector(axis,-pole.dot(axis));
  if (arm) pole.set(sign*0.52,-1,-0.36).transformDirection(st.g.matrixWorld);
  else if (pole.lengthSq()<0.0004) pole.set(0,0,1).transformDirection(st.g.matrixWorld);
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  knee.copy(a).addScaledVector(axis,proj).addScaledVector(pole,Math.sqrt(Math.max(0,lenA*lenA-proj*proj)));
  rot.setFromUnitVectors(u.subVectors(b,a).normalize(),w.subVectors(knee,a).normalize());
  spin.setFromUnitVectors(u.subVectors(c,b).normalize(),w.subVectors(goal,knee).normalize());
  const frame = thigh.parent || st.root;
  frame.matrixWorld.decompose(u,parent,scl);
  thigh.matrixWorld.decompose(u,rootQ,scl);
  thigh.quaternion.copy(tmp.copy(parent).invert()).multiply(rot).multiply(rootQ);
  shin.matrixWorld.decompose(u,parent,scl);
  rootQ.premultiply(rot);
  shin.quaternion.copy(tmp.copy(rootQ).invert()).multiply(spin).multiply(parent);
  if (ankle.parent === shin) {
    ankle.matrixWorld.decompose(u,rootQ,scl);
    ankle.quaternion.copy(parent.premultiply(spin).invert()).multiply(rootQ);
  } else {
    ankle.position.copy(goal).applyMatrix4(inv.copy((ankle.parent || st.root).matrixWorld).invert());
  }
  return true;
}
export function plantFeet (st, now, dt, influence, heightAt) {
  if (!st.contactL) {
    st.contactL={ next:0, lift:0, y:0 };
    st.contactR={ next:now+45, lift:0, y:0 };
  }
  const J=st.F.J;
  const left=foot(st,J.legL,J.kneeL,J.footL,-1,now,dt,influence,heightAt);
  const right=foot(st,J.legR,J.kneeR,J.footR,1,now,dt,influence,heightAt);
  return left || right;
}

// Use the wheel column's real transform. Wrists slide along the rim on full lock
// so the arms never cross. Reach is clamped by the length of the two bones.
function grip (st, wheel, shoulder, elbow, hand, side, radius, influence) {
  const arm=st.bones[shoulder], forearm=st.bones[elbow], wrist=st.bones[hand];
  if (!arm || !forearm || !wrist || forearm.parent!==arm || wrist.parent!==forearm) return false;
  arm.getWorldPosition(a); forearm.getWorldPosition(b); wrist.getWorldPosition(c);
  const angle=side*1.14 - clamp(wheel.rotation.z,0.94);
  goal.set(Math.sin(angle)*radius,Math.cos(angle)*radius,-0.055).applyMatrix4(wheel.parent.matrixWorld);
  goal.lerp(c,1-influence);
  return solveChain(st,arm,forearm,wrist,true,side);
}
export function gripWheel (st, influence) {
  const car=st.g.parent?.userData.real;
  if (!car?.sw?.parent || !car.C.sw) return false;
  const J=st.F.J;
  const left=grip(st,car.sw,J.armL,J.elbowL,J.handL,-1,car.C.sw.R,influence);
  const right=grip(st,car.sw,J.armR,J.elbowR,J.handR,1,car.C.sw.R,influence);
  return left || right;
}
