// Body motion follows the actual change of world velocity. Wheel supports and
// collision geometry remain authoritative, including on snow, roofs and ramps.
const states = new WeakMap();
const clamp = (x, max) => Math.max(-max, Math.min(max, x));
const axis = () => ({ x: 0, v: 0 });

// Exact solution for constant load over dt. No Euler instability after a long frame.
function spring (s, target, frequency, damping, dt) {
  const w = frequency * 2 * Math.PI, a = w * damping, b = Math.sqrt(w*w - a*a);
  const x = s.x - target, v = s.v, e = Math.exp(-a*dt);
  const c = e * Math.cos(b*dt), k = e * Math.sin(b*dt)/b;
  s.x = target + c*x + k*(v+a*x);
  s.v = c*v - k*(a*v+w*w*x);
  return s.x;
}

function wheels (car) {
  const u = car.userData, real = u.real, k = real ? real.C.k : 1;
  return (real ? real.wheels : u.wheels).map(wheel => {
    const pivot = wheel.parent;
    return { pivot, wheel, k, height: pivot.position.y, x: pivot.position.x*k, z: pivot.position.z*k };
  });
}
export function ride (car, V, dt, flying) {
  if (!(dt > 0)) return;
  let s = states.get(car);
  const roadY = V.y + V.kerb + V.cbump;
  if (!s || dt > 0.18 || Math.abs(V.x-s.x) + Math.abs(V.z-s.z) > 15 || Math.abs(roadY-s.y) > 3) {
    if (s) for (const w of s.wheels) w.pivot.position.y = w.height;
    s = { pitch:axis(), roll:axis(), bounce:axis(), x:V.x, y:roadY, z:V.z, vx:V.vx, vz:V.vz, vy:0,
      real:car.userData.real, wheels:wheels(car) };
    states.set(car,s);
  }
  if (s.real !== car.userData.real) {
    s.real = car.userData.real;
    s.wheels = wheels(car);
  }
  const grounded = !V.air && !flying && V.sink === undefined;
  const dx = (V.vx-s.vx)/dt, dz = (V.vz-s.vz)/dt, vy = clamp((roadY-s.y)/dt,12);
  const fx = Math.sin(V.h), fz = Math.cos(V.h);
  const along = clamp(dx*fx + dz*fz, 15), side = clamp(dx*fz - dz*fx, 14);
  if (grounded) s.bounce.v = clamp(s.bounce.v + (s.vy-vy)*0.46, 1.65);
  const up = clamp(spring(s.bounce,grounded ? 0 : 0.052,2.55,0.54,dt),0.095);
  const dive = clamp(spring(s.pitch,grounded ? -along*0.0032 : 0,1.94,0.65,dt),0.052);
  const lean = clamp(spring(s.roll,grounded ? side*0.0040 : 0,1.68,0.59,dt),0.065);
  car.position.y += up;
  car.rotation.x = V.pitch + dive;
  car.rotation.z = V.roll + lean;
  V.lean = lean;
  const turn = Math.tan(V.steerVis);
  for (const w of s.wheels) {
    const extension = clamp(dive*w.z - lean*w.x - up,0.132);
    w.pivot.position.y = w.height + extension/w.k;
    // Ackermann geometry. Inner front wheel traces a tighter turn.
    if (w.z > 0) w.pivot.rotation.y = Math.atan(turn / (1 - w.x * turn / 2.88));
    const radius = w.height*w.k;
    if (radius > 0.15 && radius < 0.85) w.wheel.rotation.x = V.wheel * 0.46 / radius;
  }
  s.x=V.x; s.y=roadY; s.z=V.z; s.vx=V.vx; s.vz=V.vz; s.vy=vy;
}
