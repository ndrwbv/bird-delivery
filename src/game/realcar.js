/* ──────────────────────────────────────────────────────────────────────────
   Настоящие модели машин вместо кубиков (проба, ветка test/real-car, 13.10.2026).
   Как добавить машину — docs/CARS3D.md.

   MODELS — какие машины игры уже с настоящей моделью и как она сидит: папка (public/models/<dir>,
   её готовит tools/realcar.mjs), во сколько раз больше настоящей (k), где глаза водителя, руль,
   щиток, торпедо, габариты для вмятин. «Семёрка» — «Old Car - VAZ 2107», Arkady Gribachev,
   CC-BY-4.0 (в титры): https://sketchfab.com/3d-models/old-car-vaz-2107-91270dab9d1a47c7ba7ffaaf8c8b0beb

   dress(car, id, hex) — своя машина: прежний кузов (рама, панели, стёкла, колёса, курьер) уходит
   в спрятанную подгруппу — вмятины и стёкла у него считаются как раньше, — а модель встаёт
   на его место. У каждой машины свои материалы (взрыв красит их в чёрный — новая после
   воскрешения чистая) и своя сетка кузова (мнётся).
   • Краска — маской (tools/realcar.mjs paint): серый оттенок × цвет машины из гаража (hex) —
     перекраска работает; хром, резина, фары — как есть.
   • Колёса крутятся и поворачивают как спрятанные; руль крутится с рулём игрока; щиток —
     спидометр и тахометр со стрелками; торпедо, дефлекторы, магнитола, бардачок, рычаг КПП,
     зеркало, козырьки — своё (неподвижное — одной склейкой).
   • Стёкла светлые и прозрачные; трескаются и бьются вместе со стёклами старого кузова.
   • Вмятины — от тех же ударов (game.js dentCar → dent), числа — как в cardent.js.
   • Фары и фонари (23.10.2026) — светятся сами пиксели модели в местах C.lamps (LAMP, lampInject); сила — carlights.js
     (своя), trafficLamps (поток); разбитая — гаснет (carglass.js → carlights.js kill; поток — dent).
   • Кровь (только взрослая версия): сбил человека — на кузове с той стороны пятна растут
     и стекают (до BODY_BLOOD.N пятен, копятся — машина «в кровище»), на лобовом — брызги,
     растекаются и текут вниз; дворники машут, пока стекло в крови, и стирают её.
   ────────────────────────────────────────────────────────────────────────── */
import * as THREE from '../vendor/three.module.min.js';
import { inject as dirtInject } from './cardirt.js';
import { PHOTO } from './photo/profile.js';
import { carProbe, windscreen } from './photo/light.js';
import { carMats as shadeMats, shadeInject } from './fakeshadows.js';   // тень домов на кузове (fakeshadows.js carMat)
import { samplesFrom } from './warmup.js';

const ROOT = (import.meta.env.BASE_URL || './') + 'models/';
/* всё — в осях модели до увеличения k (метры настоящей машины): x — влево по ходу, y — вверх, z — вперёд, 0 — середина длины.
   k — во сколько раз больше настоящей (люди в игре рослые: в настоящий размер машина рядом с ними игрушечная);
   eye — глаза водителя; sw — руль (C — середина, R — радиус, tilt — наклон верхом к водителю, turn — рад на весь руль);
   dash — щиток приборов; box — полуширина и полудлина кузова (вмятины, кровь);
   torpedo — панель: W — полуширина, top — верх, lip — кромка (z), low — низ лица, back — у лобового (z), floor — пол,
   visor — козырьки [высота, z] (зеркало — от них) */
export const MODELS = {
  semerka: {
    dir: 'vaz2107', k: 1.2,
    eye: [0.36, 1.19, 0.24],
    sw: { C: [0.36, 0.9, 0.58], R: 0.17, tilt: -0.5, turn: 2.2 },
    dash: { C: [0.36, 0.84, 0.655], tilt: 0.08, KMH: 180, RPM: 8 },   // щиток — заподлицо в нарисованной рамке на лице торпедо
    box: { W2: 0.89, HL: 2.08 },
    taxi: { x: 0.885, y: 0.78, z: [-1.55, 1.35], roof: 1.47, roofZ: -0.2 },   // такси потока: шашечки по бортам (x, высота, от–до по длине), фонарь на крыше
    torpedo: { W: 0.68, top: 0.95, lip: 0.68, low: 0.6, back: 1.0, floor: 0.4 },
    driver: { x: 0.36, seat: 0.5, z: 0.1 },        // курьер: середина сиденья (x), его высота, где голова по длине
    dark: [                                        // краска темнее (0п85): бамперы, задняя панель с фонарями, крышка багажника
      { k: 0.45, y: [0.28, 0.575], z: [1.74, 9] }, { k: 0.45, y: [0.25, 0.565], z: [-9, -1.74] },
      { k: 0.55, y: [0.565, 0.8], z: [-9, -1.87] }, { k: 0.62, x: [0, 0.7], y: [0.78, 9], z: [-9, -1.28] },
    ],
    lamps: {                                       // где фары и фонари (по вершинам и картинке деталей, 23.10.2026); светятся детали и стёкла фар
      on: ['detail', 'lens'], zF: 1.9, zB: -1.92,
      head: [0.35, 0.62, 0.59, 0.81],              // ближний свет: |x| от—до, высота от—до (снаружи — оранжевый поворотник, не светит)
      turnF: [0.62, 0.71, 0.59, 0.81],
      tail: [0.3, 0.7, 0.665, 0.785],              // верхний ряд фонаря — габарит и стоп-сигнал
      rev: [0.3, 0.5, 0.575, 0.665],               // нижний ряд у середины — задний ход (снаружи — поворотник)
      turnB: [0.5, 0.7, 0.575, 0.665],
    },
  },
  /* «Копейка» — «VAZ 2101», Javkal, CC-BY-4.0: https://sketchfab.com/3d-models/vaz-2101-95d34f63b5b14e2197fd41383776e031
     Модель в 1,13 раза крупнее настоящей — k меньше; салона нет — всё своё, как у «Семёрки» × 1,12 и ближе к стеклу на 0,1 м */
  kopeyka_off: {                                 // выключена (автор 13.10: «копейка оч плохо вышла») — id не совпадает с машиной игры
    dir: 'vaz2101', k: 1.06,
    eye: [0.4, 1.33, 0.37],
    sw: { C: [0.4, 1.0, 0.74], R: 0.19, tilt: -0.5, turn: 2.2 },
    dash: { C: [0.4, 0.95, 0.835], tilt: 0.08, KMH: 180, RPM: 8 },
    box: { W2: 0.95, HL: 2.34 },
    torpedo: { W: 0.76, top: 1.06, lip: 0.86, low: 0.67, back: 1.15, floor: 0.45, visor: [1.52, 0.7], seats: [0.4, 0.5, 0.1] },
    driver: { x: 0.4, seat: 0.56, z: 0.22 },
    lamps: {                                       // по вершинам картинки кузова (проба 23.10: модель выключена, в потоке — через TRAFFIC.MODELS); краска — не светит
      on: ['body'], zF: 2.15, zB: -2.2,
      head: [0.54, 0.78, 0.62, 0.84], turnF: [0.8, 0.86, 0.5, 0.6],
      tail: [0.58, 0.88, 0.55, 0.82], rev: [0, 0, 0, 0], turnB: [0.58, 0.88, 0.55, 0.82],   // фонарь на картинке — одно пятно: заднего хода нет
    },
  },
};
/* on — настоящие модели вместо коробочных (?oldcar — прежние, коробочные: их код остаётся, автор 23.10 «может потом вернём»);
   ownCab — свой салон модели из-за руля (торпедо, щиток, руль модели); выключен (автор 23.10): из-за руля — салон игры, как у всех машин (camview.js) */
export const REAL = { on: !(typeof location !== 'undefined' && /[?&]oldcar\b/.test(location.search || '')), ownCab: false, k: 1.2, eye: new THREE.Vector3(0.36, 1.19, 0.24) };   // текущая (для game.js camStep и отладки)
const CACHE = {};
let SEQ = 0;                                       // номер машины — свой ключ программы кузова (bodyShader)

const lambert = (hex, flat = true) => new THREE.MeshLambertMaterial({ color: hex, flatShading: flat });

/* ─── склейка: много мелких частей одного вида → одна сетка с цветом по вершинам (одна отрисовка) ─── */
function merge (parts) {
  const P = [], N = [], C = [], col = new THREE.Color();
  for (const { geo, m, hex } of parts) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    g.computeVertexNormals();
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    col.set(hex);
    for (let i = 0; i < p.length; i += 3) { P.push(p[i], p[i + 1], p[i + 2]); N.push(n[i], n[i + 1], n[i + 2]); C.push(col.r, col.g, col.b); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return out;
}
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...s));

/* ─── торпедо: объём — один (профиль сбоку, вытянут по ширине, скруглён) + консоль, рычаг КПП, зеркало, козырьки;
   вся приборка — нарисована на лицевой панели (как у моделей с картинкой-салоном): рамка щитка с двумя малыми
   приборами по бокам (живые спидометр и тахометр — cluster, заподлицо в рамке), дефлекторы, магнитола с часами,
   бардачок с ручкой. Сиденья — если у модели их нет (T.seats) ─── */
const DASHC = { plastic: 0x55504a, dark: 0x1d1c20, chrome: 0xa9aeb5, boot: 0x1f1e22, visor: 0x8b8378, seat: 0x7a5232, seatD: 0x5d3d24 };
function dashFace (T, D) {
  const W = 512, H = 128, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const u = mx => (0.5 - mx / (2 * T.W)) * W;      // x машины → холст (лицом к водителю: слева — водитель, +x)
  x.fillStyle = '#4c4844'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)'; x.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
  x.fillStyle = '#3a3734'; x.fillRect(0, 0, W, 10);                                   // кромка сверху темнее
  x.fillStyle = '#625d57'; x.fillRect(0, 34, W, 3);                                   // молдинг
  const rr = (X, Y, w, h, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); };
  // щиток: рамка; два малых прибора по бокам (топливо, температура); середина — живые приборы (cluster)
  const fh = T.top - 0.06 - (T.low + 0.04);           // высота лица, м (как в torpedo)
  const cx = u(D.C[0]), cw = 0.3 / (2 * T.W) * W + 10, ch = 0.15 / fh * H + 10;   // рамка — по живым приборам (0,3 × 0,15 м) + поля
  const cy = (T.top - 0.06 - (D.C[1] - 0.025)) / fh * H - ch / 2;
  x.fillStyle = '#121114'; rr(cx - cw / 2 - 26, cy, cw + 52, ch, 14); x.fill();
  x.strokeStyle = '#8e8a84'; x.lineWidth = 3; rr(cx - cw / 2 - 26, cy, cw + 52, ch, 14); x.stroke();
  for (const sx of [-1, 1]) {
    const gx = cx + sx * (cw / 2 + 6), gy = cy + ch / 2;
    x.fillStyle = '#0b0b0d'; x.beginPath(); x.arc(gx, gy, 15, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#b9b2a4'; x.lineWidth = 2; x.beginPath(); x.arc(gx, gy, 15, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = '#f3ecdc'; x.lineWidth = 1.5; for (let k = 0; k < 5; k++) { const a = Math.PI * (0.75 + k * 0.125); x.beginPath(); x.moveTo(gx + Math.cos(a) * 9, gy + Math.sin(a) * 9); x.lineTo(gx + Math.cos(a) * 13, gy + Math.sin(a) * 13); x.stroke(); }
    x.strokeStyle = '#ff6a2a'; x.lineWidth = 2; x.beginPath(); x.moveTo(gx, gy); x.lineTo(gx + Math.cos(Math.PI * (1.05 + sx * 0.12)) * 11, gy + Math.sin(Math.PI * (1.05 + sx * 0.12)) * 11); x.stroke();
  }
  // середина: решётка дефлекторов, магнитола, часы
  const mx = u(0);
  x.fillStyle = '#1b1a1d'; rr(mx - 60, 16, 120, 30, 5); x.fill();
  x.fillStyle = '#5b5752'; for (let k = 0; k < 6; k++) x.fillRect(mx - 56, 20 + k * 4.4, 112, 2);
  x.fillStyle = '#121115'; rr(mx - 58, 54, 116, 34, 4); x.fill();
  x.fillStyle = '#3d2a12'; x.fillRect(mx - 50, 60, 70, 12); x.fillStyle = '#ffb347'; for (let k = 0; k < 8; k++) x.fillRect(mx - 46 + k * 8, 64, 1, 6);
  x.fillStyle = '#ff3b1f'; x.fillRect(mx - 18, 61, 2, 10);
  x.fillStyle = '#9da2a9'; for (const kx of [-42, 6]) { x.beginPath(); x.arc(mx + kx, 80, 5, 0, Math.PI * 2); x.fill(); }
  x.strokeStyle = '#e8e2d2'; x.lineWidth = 2; x.beginPath(); x.arc(mx + 38, 71, 11, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.moveTo(mx + 38, 71); x.lineTo(mx + 38, 63); x.moveTo(mx + 38, 71); x.lineTo(mx + 44, 74); x.stroke();
  // бардачок (пассажир): шов крышки и хромовая ручка
  const bx = u(-T.W * 0.55);
  x.strokeStyle = '#2e2b28'; x.lineWidth = 2; rr(bx - 85, 42, 170, 62, 8); x.stroke();
  x.fillStyle = '#b8bcc2'; x.fillRect(bx - 18, 48, 36, 5);
  // круглые боковые дефлекторы по краям
  for (const ex of [16, W - 16]) { x.fillStyle = '#141316'; x.beginPath(); x.arc(ex + (ex < W / 2 ? 8 : -8), 30, 13, 0, Math.PI * 2); x.fill(); x.strokeStyle = '#a9aeb5'; x.lineWidth = 2; x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function torpedo (T, D) {
  const parts = [];
  // профиль панели (по x шейпа — z машины, по y — высота): от лобового по верху назад, скруглённая кромка, вниз к коленям
  const s = new THREE.Shape();
  s.moveTo(T.back, T.top - 0.03);
  s.lineTo(T.lip + 0.1, T.top);
  s.quadraticCurveTo(T.lip, T.top, T.lip - 0.01, T.top - 0.06);
  s.lineTo(T.lip + 0.02, T.low + 0.1);
  s.quadraticCurveTo(T.lip + 0.04, T.low, T.lip + 0.12, T.low);
  s.lineTo(T.back, T.low + 0.02);
  s.lineTo(T.back, T.top - 0.03);
  const panel = new THREE.ExtrudeGeometry(s, { depth: T.W * 2, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 6 });
  parts.push({ geo: panel, m: M4(T.W, 0, 0, 0, -Math.PI / 2, 0), hex: DASHC.plastic });   // шейп в (z, y), выдавлен поперёк машины
  // консоль: от панели вниз-назад к полу
  const cs = new THREE.Shape();
  cs.moveTo(T.lip + 0.02, T.low + 0.12); cs.lineTo(T.lip - 0.02, T.low - 0.02);
  cs.quadraticCurveTo(T.lip - 0.08, T.floor + 0.12, T.lip - 0.3, T.floor);
  cs.lineTo(T.lip + 0.1, T.floor); cs.lineTo(T.lip + 0.1, T.low + 0.12);
  parts.push({ geo: new THREE.ExtrudeGeometry(cs, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 6 }), m: M4(0.12, 0, 0, 0, -Math.PI / 2, 0), hex: DASHC.plastic });
  // рычаг КПП: чехол-конус, хромовый стержень, чёрный шар
  const gz = T.lip - 0.3, gy = T.floor + 0.02;
  parts.push({ geo: new THREE.ConeGeometry(0.06, 0.1, 10), m: M4(0, gy + 0.05, gz, -0.25), hex: DASHC.boot });
  parts.push({ geo: new THREE.CylinderGeometry(0.008, 0.01, 0.22, 8), m: M4(0, gy + 0.15, gz - 0.025, -0.25), hex: DASHC.chrome });
  parts.push({ geo: new THREE.SphereGeometry(0.03, 12, 8), m: M4(0, gy + 0.26, gz - 0.055), hex: DASHC.dark });
  // зеркало заднего вида и козырьки
  const [vy, vz] = T.visor || [1.39, 0.6];          // козырьки — под крышей у лобового; зеркало — чуть ниже и ближе к стеклу
  parts.push({ geo: new THREE.CylinderGeometry(0.008, 0.008, 0.07, 6), m: M4(0, vy - 0.03, vz + 0.06, 0.5), hex: DASHC.dark });
  parts.push({ geo: new THREE.BoxGeometry(0.16, 0.05, 0.02), m: M4(0, vy - 0.07, vz + 0.04, 0.15), hex: DASHC.dark });
  for (const sx of [-1, 1]) parts.push({ geo: new THREE.BoxGeometry(0.36, 0.012, 0.15), m: M4(sx * 0.32, vy, vz, -0.12), hex: DASHC.visor });
  // сиденья (если у модели своих нет): подушка и спинка с подголовником, коричневый кожзам
  if (T.seats) for (const sx of [-1, 1]) {
    const [sxw, sy, sz] = T.seats, X = sx * sxw;
    parts.push({ geo: new THREE.BoxGeometry(0.46, 0.12, 0.5), m: M4(X, sy, sz), hex: DASHC.seat });
    parts.push({ geo: new THREE.BoxGeometry(0.46, 0.58, 0.12), m: M4(X, sy + 0.34, sz - 0.27, -0.18), hex: DASHC.seat });
    parts.push({ geo: new THREE.BoxGeometry(0.26, 0.16, 0.1), m: M4(X, sy + 0.72, sz - 0.34, -0.18), hex: DASHC.seatD });
  }
  const mesh = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'torpedo';
  // лицевая панель — нарисованная приборка; чуть впереди кромки, наклон — как у лица
  const fh = T.top - 0.06 - (T.low + 0.04);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(T.W * 2 - 0.02, fh), new THREE.MeshLambertMaterial({ map: dashFace(T, D) }));
  face.position.set(0, T.low + 0.04 + fh / 2, T.lip + 0.003);
  face.rotation.set(-0.08, Math.PI, 0);
  const g = new THREE.Group();
  g.add(mesh, face);
  return g;
}

/* пол салона (0ад, 23.10.2026: «в машине нет пола — видно при ускорении»): у модели днище — только тоннель и
   балки, между сиденьями и под ногами видно асфальт. Коврик от задних сидений до ног под торпедо (T.floor — его
   высота, там же низ торпедо) и пороги по бокам — одна склейка, одна отрисовка */
const FLOOR = { Z0: -1.0, W: 0.8, SILL: 0.12, HEX: 0x2e2b2c, SILL_HEX: 0x3a3634 };
function cabFloor (T) {
  const parts = [], z1 = T.lip - 0.25, zc = (FLOOR.Z0 + z1) / 2, L = z1 - FLOOR.Z0;
  parts.push({ geo: new THREE.BoxGeometry(FLOOR.W * 2, 0.04, L), m: M4(0, T.floor - 0.02, zc), hex: FLOOR.HEX });
  for (const s of [-1, 1]) parts.push({ geo: new THREE.BoxGeometry(0.08, FLOOR.SILL, L), m: M4(s * (FLOOR.W - 0.02), T.floor + FLOOR.SILL / 2, zc), hex: FLOOR.SILL_HEX });
  const m = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));   // как у торпедо: та же программа шейдера
  m.name = 'floor';
  return m;
}

/* курьер за рулём (как люди в игре — из коробок): оранжевая куртка, кепка, руки к рулю. Из-за руля (V) не виден */
const DRV = { jacket: 0xf0522a, dark: 0xc93f1f, skin: 0xe2b48c, pants: 0x2f3440 };
function driver (D, SW) {
  const parts = [], B = (w, h, d, hex, x, y, z, rx = 0) => parts.push({ geo: new THREE.BoxGeometry(w, h, d), m: M4(x, y, z, rx), hex });
  const y0 = D.seat;
  B(0.4, 0.14, 0.42, DRV.pants, 0, y0 + 0.07, D.z + 0.18);                 // бёдра на сиденье
  B(0.42, 0.5, 0.26, DRV.jacket, 0, y0 + 0.4, D.z - 0.02, -0.12);           // торс, чуть откинут
  B(0.2, 0.22, 0.21, DRV.skin, 0, y0 + 0.75, D.z + 0.01);                   // голова
  B(0.22, 0.07, 0.23, DRV.jacket, 0, y0 + 0.88, D.z);                       // кепка
  B(0.2, 0.025, 0.11, DRV.dark, 0, y0 + 0.86, D.z + 0.16);                  // козырёк
  for (const s of [-1, 1]) B(0.08, 0.08, 0.4, DRV.jacket, s * 0.17, y0 + 0.47, D.z + 0.2, -0.45);   // руки к рулю
  const g = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  g.position.x = D.x;
  g.name = 'driver';
  return g;
}

/* руль: тонкий чёрный обод, две спицы чуть вниз, мягкая накладка, колонка в торпедо */
function steeringWheel (SW) {
  const g = new THREE.Group(), rot = new THREE.Group();   // g — наклон колонки, rot — поворот руля
  const dark = lambert(0x1d1c20, false), pad = lambert(0x2a282d, false), chrome = lambert(0x9da3aa, false);
  rot.add(new THREE.Mesh(new THREE.TorusGeometry(SW.R, 0.016, 10, 40), dark));
  const hub = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.1, 6, 12), pad);
  hub.rotation.z = Math.PI / 2; hub.scale.set(1, 1, 0.55); hub.position.z = 0.012;
  rot.add(hub);
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.006, 16), chrome);
  badge.rotation.x = Math.PI / 2; badge.position.z = -0.014;
  rot.add(badge);
  const L = SW.R - 0.06;
  for (const s of [-1, 1]) {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.009, L, 8), dark);
    const a = s * (Math.PI / 2 + 0.28);              // от «вверх» на 106° в сторону: чуть ниже горизонта
    sp.position.set(-Math.sin(a) * (0.05 + L / 2), Math.cos(a) * (0.05 + L / 2), 0.004);
    sp.rotation.z = a; sp.scale.z = 0.6;
    rot.add(sp);
  }
  const low = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, SW.R - 0.05, 8), dark);
  low.position.set(0, -(SW.R / 2 + 0.02), 0.004);
  rot.add(low);
  g.add(rot);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.042, 0.32, 12), dark);
  col.rotation.x = Math.PI / 2; col.position.z = 0.18;
  g.add(col);
  const shroud = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.08, 4, 10), pad);
  shroud.rotation.x = Math.PI / 2; shroud.scale.set(1.1, 0.7, 1); shroud.position.set(0, -0.04, 0.13);
  g.add(shroud);
  g.position.set(...SW.C);
  g.rotation.x = SW.tilt;
  rot.name = 'sw-rot';                              // по имени находит dress: clone копирует userData как JSON, ссылки теряются
  return g;
}

/* щиток: козырёк над двумя круглыми приборами; лицо — холст, стрелки — отдельно (needle0 — спидометр, needle1 — тахометр) */
function gaugeFace () {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#141316'; x.fillRect(0, 0, 256, 128);
  for (const [cx, n, lab] of [[64, 9, 'км/ч'], [192, 8, '×1000']]) {
    x.fillStyle = '#0b0b0d'; x.beginPath(); x.arc(cx, 64, 58, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#b9b2a4'; x.lineWidth = 3; x.beginPath(); x.arc(cx, 64, 58, 0, Math.PI * 2); x.stroke();
    for (let i = 0; i <= n * 2; i++) {
      const a = (-135 + 270 * i / (n * 2)) * Math.PI / 180, big = i % 2 === 0;
      const r0 = big ? 42 : 47, r1 = 53;
      x.strokeStyle = cx > 128 && i >= n * 2 - 3 ? '#e2462a' : '#f3ecdc'; x.lineWidth = big ? 3 : 1.5;
      x.beginPath(); x.moveTo(cx + Math.sin(a) * r0, 64 - Math.cos(a) * r0); x.lineTo(cx + Math.sin(a) * r1, 64 - Math.cos(a) * r1); x.stroke();
      if (big) {
        x.fillStyle = '#f3ecdc'; x.font = 'bold 11px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(String(cx < 128 ? i / 2 * 20 : i / 2), cx + Math.sin(a) * 32, 64 - Math.cos(a) * 32);
      }
    }
    x.fillStyle = '#f0522a'; x.font = '9px monospace'; x.fillText(lab, cx, 92);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}
function cluster (D) {
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshBasicMaterial({ map: gaugeFace() }));
  face.rotation.y = Math.PI;
  face.position.set(0, -0.025, 0.03);
  g.add(face);
  for (const s of [1, -1]) {
    const pv = new THREE.Group();
    pv.position.set(s * 0.075, -0.025, 0.027);
    const n = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.05, 0.002), new THREE.MeshBasicMaterial({ color: 0xff6a2a }));
    n.position.y = 0.02;
    pv.add(n);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 10), new THREE.MeshBasicMaterial({ color: 0x2b2b2e }));
    cap.rotation.x = Math.PI / 2;
    pv.add(cap);
    pv.name = s > 0 ? 'needle0' : 'needle1';
    g.add(pv);
  }
  g.position.set(...D.C);
  g.rotation.x = D.tilt;
  return g;
}

/* ─── стёкла: светлые и прозрачные; трещины — общий холст «паутина» ─── */
const GLASS = { CLEAR: 0.14, CRACK: 0.6, CRACK2: 0.78, HEX: 0xdcecf7, TINT: 0x1c2630, TINT_A: 0.88 };   // TINT — стёкла машин потока
let CRACK = null, CRACK2 = null;
/* lv 1 — паутина от одной точки; 2 — «ещё трещины» (0п34, 24.10.2026): вторая паутина и лучи через всё стекло */
function crackTex (lv = 1) {
  if (lv < 2 && CRACK) return CRACK;
  if (lv >= 2 && CRACK2) return CRACK2;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const web = (cx, cy, n, len, rings) => {
    x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineWidth = 1.5;
    for (let i = 0; i < n; i++) {
      let a = i / n * Math.PI * 2 + Math.random() * 0.4, px = cx, py = cy;
      x.beginPath(); x.moveTo(px, py);
      for (let s = 0; s < len; s++) { a += (Math.random() - 0.5) * 0.5; px += Math.cos(a) * 14; py += Math.sin(a) * 14; x.lineTo(px, py); }
      x.stroke();
    }
    x.lineWidth = 1;
    for (const r of rings) {
      x.beginPath();
      for (let i = 0; i <= 22; i++) { const a = i / 22 * Math.PI * 2, rr = r * (0.8 + Math.random() * 0.4); x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      x.stroke();
    }
  };
  web(78, 56, 11, 6, [9, 20, 34]);
  if (lv >= 2) {
    web(34, 84, 9, 7, [7, 16, 27, 40]);
    x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(0, 0, 128, 128);   // стекло помутнело
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  if (lv >= 2) CRACK2 = t; else CRACK = t;
  return t;
}
/* стёкла по ступеням (0п34): удар с GLASS_HIT.CRACK / BREAK / FULL добавляет 1 / 2 / 3 ступени; 1 — трещины, 2 — ещё трещины,
   3 — разбито. RCW.staged — включает carwreck.js (?oldwreck — как было: трещины, второй удар или BREAK — разбито) */
export const RCW = { staged: false };
const glassAdd = f => (f >= 22 ? 3 : f >= 15 ? 2 : f >= 9 ? 1 : 0);
export const p0Of = o => P0.get(o) || null;         // несмятые вершины сетки модели (carwreck.js режет детали по ним)

/* ─── краска и кровь на кузове (своя программа поверх «Ламберта») ───
   uPaint — цвет машины (маска краски — прозрачность картинки кузова); uBlood[i] — пятно: xyz — центр
   в осях модели, w — радиус (0 — нет). Ниже центра пятно вытянуто — стекает */
const BODY_BLOOD = { N: 40, GROW: 0.9, DRIP: 0.07, DRIP_MIN: 0.3, K: 1.1 };   // K — размер пятен (13.10 было 1,5 — «кровищи больше»; 24.10, 0п59 — «с одного человека меньше»)

/* ─── фары и фонари (0а, автор 23.10.2026: «горят ровно там, где фары на модели, а не коробочные огни поверх») ───
   Светятся сами пиксели модели: в программе детали (и стёкла фар) внутри коробок C.lamps — свечение поверх света
   (emissive), узор фары — по картинке, краска кузова не светит. Ни мешей, ни материалов, ни отрисовок — только две
   униформы машины: uLampOn — x ближний свет, y габариты, z стоп-сигнал, w задний ход (0…1);
   uLampDead — разбиты: x левая фара (+x), y правая, z левый фонарь, w правый (1 — не горит).
   Своя машина — силу ставит carlights.js (ночь, тормоз, задний ход), ореолы и пятно на асфальте — там же и в game.js;
   поток — trafficLamps (ночь, тормозит или стоит), пятно на асфальте — roadlife.js */
const LAMP = { HEAD: [1.0, 0.9, 0.7], TAIL: [1.0, 0.04, 0.03], REV: [0.95, 0.97, 1.0], TAIL_K: 0.45, BRAKE_K: 1.1, HEAD_K: 1.15, LENS_A: 0.92,
  NIGHT: [0.08, 0.3],                              // поток: фары с ночи 0,08 (сумерки), в полную силу — с 0,3
  DECEL: 1.6, HOLD: 0.5, STOP_V: 0.4,              // поток: стоп-сигнал — тормозит сильнее 1,6 м/с² (и ещё 0,5 с) или стоит (медленнее 0,4 м/с)
  HIT: 8, BOTH: 16 };                              // поток: удар у угла с 8 м/с — фара (фонарь) той стороны гаснет, с 16 — обе на этом конце
const f3 = a => a.map(n => (+n).toFixed(3)).join(', ');
function lampGLSL (L, paint) {
  return `uniform vec4 uLampOn;\nuniform vec4 uLampDead;
float lBox (vec3 p, vec4 b) { float ax = abs(p.x); return step(b.x, ax) * step(ax, b.y) * step(b.z, p.y) * step(p.y, b.w); }
vec3 lampGlow (vec3 p, vec4 tx) {
  float side = step(0.0, p.x);
  float k = ${paint ? '(1.0 - tx.a)' : '1.0'} * (0.5 + 0.8 * dot(tx.rgb, vec3(0.3, 0.59, 0.11)));
  if (p.z > ${f3([L.zF])}) return vec3(${f3(LAMP.HEAD)}) * (uLampOn.x * ${f3([LAMP.HEAD_K])} * lBox(p, vec4(${f3(L.head)})) * (1.0 - mix(uLampDead.y, uLampDead.x, side)) * k);
  if (p.z < ${f3([L.zB])}) return (vec3(${f3(LAMP.TAIL)}) * ((uLampOn.y * ${f3([LAMP.TAIL_K])} + uLampOn.z * ${f3([LAMP.BRAKE_K])}) * lBox(p, vec4(${f3(L.tail)})))
    + vec3(${f3(LAMP.REV)}) * (uLampOn.w * lBox(p, vec4(${f3(L.rev)})))) * ((1.0 - mix(uLampDead.w, uLampDead.z, side)) * k);
  return vec3(0.0);
}
float lampHurt (vec3 p) {
  float side = step(0.0, p.x);
  if (p.z > ${f3([L.zF])}) return mix(uLampDead.y, uLampDead.x, side) * max(lBox(p, vec4(${f3(L.head)})), lBox(p, vec4(${f3(L.turnF || L.head)})));
  if (p.z < ${f3([L.zB])}) return mix(uLampDead.w, uLampDead.z, side) * max(max(lBox(p, vec4(${f3(L.tail)})), lBox(p, vec4(${f3(L.rev)}))), lBox(p, vec4(${f3(L.turnB || L.tail)})));
  return 0.0;
}
`;
}
/* в программу Ламберта: lens — стекло фары (полупрозрачное): где горит — плотнее */
function lampInject (sh, U, L, paint, lens) {
  sh.uniforms.uLampOn = U.lampOn;
  sh.uniforms.uLampDead = U.lampDead;
  if (lens) sh.vertexShader = 'varying vec3 vBLoc;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvBLoc = transformed;');
  sh.fragmentShader = (lens ? 'varying vec3 vBLoc;\n' : '') + lampGLSL(L, paint) + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
#ifdef USE_MAP
  vec4 ltx = texture2D(map, vMapUv);
#else
  vec4 ltx = vec4(1.0, 1.0, 1.0, 0.0);
#endif
  vec3 lg = lampGlow(vBLoc, ltx);
  // фара на месте всегда (0п61): в трещинах — светлые трещины и тёмные сколы, разбита — тёмное стекло с блёстками осколков
  float lh = lampHurt(vBLoc);
  if (lh > 0.3) {
    float hn = fract(sin(dot(floor(vBLoc * 55.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    if (lh > 0.97) { diffuseColor.rgb *= hn > 0.84 ? 0.85 : 0.28; lg = vec3(0.0); }
    else diffuseColor.rgb = hn > 0.8 ? mix(diffuseColor.rgb, vec3(0.95), 0.55) : hn < 0.16 ? diffuseColor.rgb * 0.5 : diffuseColor.rgb;
  }
  totalEmissiveRadiance += lg;${lens ? `\n  diffuseColor.a = max(diffuseColor.a, min(${f3([LAMP.LENS_A])}, dot(lg, vec3(0.8))));` : ''}
}`);
}
const lampOf = (C, role) => (C && C.lamps && C.lamps.on.includes(role) ? C.lamps : null);
function lensShader (mat, U, C) {
  const L = lampOf(C, 'lens');
  if (!L) return;
  mat.onBeforeCompile = sh => lampInject(sh, U, L, false, true);
  mat.customProgramCacheKey = () => 'realcar-lens-' + C.dir;   // одна программа на модель (униформы — свои у каждого материала)
}
/* места огней в осях машины (× k): lampQ — плашки ореолов carlights.js [x, y, z, w, h, назад?], по сторонам [−x, +x];
   lampPts — середины фар и фонарей для carglass.js (удар у угла — бьётся; fl — левая фара, +x) */
function lampPlaces (C) {
  const L = C.lamps;
  if (!L) return { lampQ: null, lampPts: null };
  const k = C.k, zf = (L.zF + 0.15) * k, zb = (L.zB - 0.12) * k;
  const q = (b, s, z, back) => [s * (b[0] + b[1]) / 2 * k, (b[2] + b[3]) / 2 * k, z, (b[1] - b[0]) * k, (b[3] - b[2]) * k, back];
  const two = (b, z, back) => [q(b, -1, z, back), q(b, 1, z, back)];
  const pt = (b, s, z) => [s * (b[0] + b[1]) / 2 * k, (b[2] + b[3]) / 2 * k, z];
  return {
    lampQ: { head: two(L.head, zf, 0), tail: two(L.tail, zb, 1), rev: two(L.rev, zb, 1),
      turn: [-1, 1].map(s => [q(L.turnB || L.tail, s, zb, 1), q(L.turnF || L.head, s, zf, 0)]) },
    lampPts: { fl: pt(L.head, 1, zf), fr: pt(L.head, -1, zf), rl: pt(L.tail, 1, zb), rr: pt(L.tail, -1, zb) },
  };
}
export const LAMP_KEY = { fl: 'x', fr: 'y', rl: 'z', rr: 'w' };   // разбитая фара → компонента uLampDead
/* копоть на месте отлетевшего (0п82, автор 24.10: «полностью разбитая становится белым пятном без всего»): отлетела деталь
   (carwreck.js off) — вокруг дыры кузов в саже, тёмными рваными краями. N — пятен у машины (кольцом), K — насколько тёмная
   середина, C — цвет сажи (линейный) */
export const SOOT = { N: 8, K: 0.93, C: [0.006, 0.005, 0.0045] };   // C почти чёрный: свет в городе сильный (полусфера + солнце ~3,7), 0,035 выходил серым
const SOOT0 = { value: Array.from({ length: SOOT.N }, () => new THREE.Vector4(0, 0, 0, 0)) };   // у кого своих пятен нет
const lampU = () => ({ lampOn: { value: new THREE.Vector4(0, 0, 0, 0) }, lampDead: { value: new THREE.Vector4(0, 0, 0, 0) },
  soot: { value: Array.from({ length: SOOT.N }, () => new THREE.Vector4(0, 0, 0, 0)) } });   // w = 0 — пятна нет
/** копоть на кузове «Семёрки»: x, y, z — в осях модели (как REAL_PARTS), r — радиус, м модели. Вернёт true, если легла */
export function soot (car, x, y, z, r) {
  const R = car && car.userData && car.userData.real, U = R && (R.U || R.sootU && { soot: R.sootU });
  const arr = U && U.soot && U.soot.value;
  if (!arr) return false;
  for (const v of arr) if (v.w > 0 && v.x === x && v.y === y && v.z === z) { v.w = Math.max(v.w, r); return true; }   // уже есть (копия собрана заново)
  R.sootI = (R.sootI || 0) + 1;
  arr[(R.sootI - 1) % SOOT.N].set(x, y, z, r);
  return true;
}

/* краска темнее на деталях (0п85, автор 24.10: «бампер, подфарники, багажник — тёмными оттенками выбранного цвета»):
   C.dark — зоны в осях модели { k — во сколько темнее, x / y / z — от—до (|x| — по модулю) } */
function darkGLSL (D) {
  const r = v => (+v).toFixed(3);
  const zone = q => `mix(1.0, ${r(q.k)}, step(${r(q.x ? q.x[0] : -9)}, abs(p.x)) * step(abs(p.x), ${r(q.x ? q.x[1] : 9)}) * step(${r(q.y[0])}, p.y) * step(p.y, ${r(q.y[1])}) * step(${r(q.z[0])}, p.z) * step(p.z, ${r(q.z[1])}))`;
  return `float paintDark (vec3 p) { return min(1.0, ${D.map(zone).join(' * ')}); }\n`;
}
function bodyShader (mat, U, paint, traffic, C) {
  const L = lampOf(C, mat.userData.role), D = paint && C && C.dark;   // D — бамперы, крышка, задняя панель темнее (0п85)
  mat.userData.dirt = 1;                            // cardirt.js свою программу не ставит — грязь и снег вставляем сами
  mat.onBeforeCompile = sh => {
    if (PHOTO && paint) {
      carProbe(sh);
      sh.fragmentShader = '#define PHOTO_COAT 1\n' + sh.fragmentShader;
    }
    if (!traffic) dirtInject(sh);                   // грязь и снег — своей машине (считаются от неё); у потока — износ uWear
    else shadeInject(sh);                           // тень домов (своей — в грязи, cardirt.js)
    sh.uniforms.uWear = U.wear || { value: 0 };
    sh.uniforms.uGrit = { value: { x: 0.35, y: 0 } };   // глубина города (grit.js) на машине — втрое слабее: не сереет
    sh.uniforms.uPaint = U.paint;
    sh.uniforms.uRBlood = U.blood;
    sh.uniforms.uRSoot = U.soot || SOOT0;           // копоть на месте отлетевшего (0п82, carwreck.js off)
    sh.vertexShader = 'varying vec3 vBLoc;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvBLoc = transformed;');
    sh.fragmentShader = `uniform vec3 uPaint;\nuniform float uWear;\nuniform vec4 uRBlood[${BODY_BLOOD.N}];\nuniform vec4 uRSoot[${SOOT.N}];\nvarying vec3 vBLoc;\n
float bH (vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n` + (D ? darkGLSL(D) : '') +
      sh.fragmentShader
        .replace('#include <map_fragment>', paint ? `#ifdef USE_MAP
  vec4 tx = texture2D(map, vMapUv);
  diffuseColor.rgb *= mix(tx.rgb, tx.rgb * uPaint${D ? ' * paintDark(vBLoc)' : ''}, tx.a);
#endif` : '#include <map_fragment>')
        .replace('#include <color_fragment>', `#include <color_fragment>
  // копоть (0п82): вокруг дыры от отлетевшей детали — сажа рваными краями, крупным пикселем. Кладётся после грязи и снега
  // (cardirt.js carDirt идёт сразу за этим куском — зимняя слякоть делала сажу серой), у alphamap_fragment ниже
  float sootK = 0.0;
  {
    vec3 qs = floor(vBLoc * 14.0) / 14.0;
    for (int i = 0; i < ${SOOT.N}; i++) {
      vec4 s = uRSoot[i];
      if (s.w <= 0.0) continue;
      float r = length(qs - s.xyz) / s.w + (bH(qs * 2.3 + float(i) * 1.7) - 0.5) * 0.45;
      sootK = max(sootK, smoothstep(1.0, 0.7, r));
    }
  }
{
  float bl = 0.0;
  vec3 q = floor(vBLoc * 22.0) / 22.0;
  for (int i = 0; i < ${BODY_BLOOD.N}; i++) {
    vec4 s = uRBlood[i];
    if (s.w <= 0.0) continue;
    vec3 d = q - s.xyz;
    if (d.y < 0.0) d.y *= 0.3;
    float r = length(d) / s.w + (bH(q * 3.1 + float(i)) - 0.5) * 0.6;
    bl = max(bl, smoothstep(1.0, 0.7, r));
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.015, 0.02), bl * 0.92);
  // износ (машины потока): ржавые пятна крупным пикселем, чем старше — тем больше; краска тусклее
  float wn = bH(floor(vBLoc * 7.0)) * 0.6 + bH(floor(vBLoc * 2.0) + 3.0) * 0.4;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.7, 0.52, 0.38), uWear * 0.8 * smoothstep(0.68 - uWear * 0.25, 0.92, wn));
  diffuseColor.rgb *= 1.0 - uWear * 0.06;
}`)
        .replace('#include <alphamap_fragment>', `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${SOOT.C.map(v => v.toFixed(3)).join(', ')}), sootK * ${SOOT.K.toFixed(2)});   // копоть — поверх грязи и снега
#include <alphamap_fragment>`);
    if (L) lampInject(sh, U, L, paint, false);
  };
  // ключ — общий у машин одной модели (23.10.2026; был свой у каждой машины — каждая новая «Семёрка» потока собирала
  // две программы посреди езды, ~2—30 мс на «Деке»). three.js r169 зовёт onBeforeCompile у каждого нового материала
  // (свои униформы uPaint / uBlood / uLampOn), программа — общая по ключу
  mat.customProgramCacheKey = () => 'realcar-body' + (paint ? '-paint-' : '-') + (traffic ? 'traffic-' : '') + (L ? 'lamp-' + C.dir : '') + (D ? '-dark-' + C.dir : '');
}

/* ─── кровь на лобовом: холст на геометрии стекла; брызги растут, потёки текут вниз ─── */
const BLOOD = { W: 128, H: 64, WET: 0.6 };
function bloodLayer (R, win) {
  const c = document.createElement('canvas');
  c.width = BLOOD.W; c.height = BLOOD.H;
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(win.geometry, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.renderOrder = 3;
  m.visible = false;
  win.parent.add(m);
  R.blood = { c, x: c.getContext('2d'), t, m, n: 0, drops: [] };
}
const RED = ['#7d0a10', '#9b0f15', '#b3161b'];
function glassBlood (B, side) {
  // брызги: со стороны удара гуще; каждая растёт от точки до своего размера за ~0,25 с; мелкие капли вокруг; потёки
  const cx = BLOOD.W * (0.5 + side * 0.25);
  for (let i = 0; i < 22; i++) {
    const x = Math.max(2, Math.min(BLOOD.W - 2, cx + (Math.random() - 0.5) * BLOOD.W * 0.9)), y = BLOOD.H * (0.1 + Math.random() * 0.8);
    B.drops.push({ x, y, r: 0.5, R: 3 + Math.random() * 7, vy: 0, t: 0, life: 0.3, hex: RED[i % 3] });
    for (let k = 0; k < 5; k++) B.drops.push({ x: x + (Math.random() - 0.5) * 22, y: y + (Math.random() - 0.5) * 14, r: 0.3, R: 0.6 + Math.random() * 1.2, vy: 0, t: 0, life: 0.2, hex: RED[k % 3] });
    if (Math.random() < 0.5) B.drops.push({ x, y, r: 1.4, R: 1.4, vy: 8 + Math.random() * 12, t: 0, life: 1.5 + Math.random() * 2.5, hex: RED[0] });
  }
  B.n = 1; B.m.visible = true;
}
function bloodTick (B, dt) {
  if (!B || !B.drops.length) return;
  const x = B.x;
  for (const d of B.drops) {
    d.t += dt;
    const k = Math.min(1, d.t / Math.max(0.05, d.life));
    if (d.vy) { d.y += d.vy * dt * (1 - k * 0.7); d.r = d.R * (1 - k * 0.4); }
    else d.r = d.R * Math.min(1, d.t / 0.25);
    x.fillStyle = d.hex;
    x.beginPath(); x.arc(d.x, d.y, Math.max(0.5, d.r), 0, Math.PI * 2); x.fill();
  }
  B.drops = B.drops.filter(d => d.t < d.life && d.y < BLOOD.H + 4);
  B.t.needsUpdate = true;
}
/* дождь для дворников: пока на стекле кровь — машут, как в дождь */
export const bloodWet = car => { const B = car && car.userData.real && car.userData.real.blood; return B && B.n > 0 ? BLOOD.WET : 0; };

/* сбил человека: wx, wz — где он был (мир) */
export function blood (car, wx, wz, kmh = 40) {
  const R = car && car.userData.real;
  if (!R) return;
  const C = R.C, L = new THREE.Vector3(wx === undefined ? car.position.x : wx, car.position.y + 0.8, wz === undefined ? car.position.z + 9 * Math.cos(car.rotation.y) : wz);
  car.updateMatrixWorld();
  car.worldToLocal(L).divideScalar(C.k);
  const { W2, HL } = C.box, end = Math.abs(L.z) / HL >= Math.abs(L.x) / W2;
  const nz = end ? Math.sign(L.z) || 1 : 0, nx = end ? 0 : Math.sign(L.x) || 1;
  const x = end ? Math.max(-W2, Math.min(W2, L.x)) : nx * W2, z = end ? nz * HL : Math.max(-HL, Math.min(HL, L.z));
  const add = (px, py, pz, r, drip) => {
    const v = R.bloodU.value[R.bloodI++ % BODY_BLOOD.N];
    v.set(px, py, pz, 0.01);
    R.splats = R.splats.filter(s => s.v !== v);
    R.splats.push({ v, R: r * BODY_BLOOD.K, t: 0, drip });
  };
  add(x, 0.6, z * 0.98, 0.2 + Math.random() * 0.08, 0);                      // удар — морда / бок (0п59: 2—4 небольших пятна на человека)
  add(x + (Math.random() - 0.5) * 0.5, 0.45, z * 0.99, 0.15, 1);                // бампер, стекает
  if (end && nz > 0) add(x * 0.8, 0.98, HL - 0.5 - Math.random() * 0.3, 0.2, 0);   // капот
  else if (!end && Math.random() < 0.5) add(x, 1.0, z, 0.15, 1);                // дверь повыше
  if (kmh > 55) add((Math.random() - 0.5) * 1.2, 1.46, -0.6 + Math.random() * 1.2, 0.15, 0);   // камера сзади — одно пятно на крышу
  if (R.blood && end && nz > 0 && R.panes.f && R.panes.f.st < 2) glassBlood(R.blood, Math.sign(x) || 0);
}

/* дворники стирают кровь: сектор от опоры до угла дворника (wipers.js: опоры px от середины, лежат влево) */
function wipeBlood (R, W) {
  const B = R.blood, F = R.glassF;
  if (!B || !(B.n > 0) || !W || !W.arms || !(W.a > 0.05)) return;
  const x = B.x;
  x.save();
  x.globalCompositeOperation = 'destination-out';
  x.translate(0, BLOOD.H);
  x.scale(BLOOD.W / F.w0, -BLOOD.H / F.H);
  for (const m of W.arms) {
    if (m.F !== F) continue;
    const ox = F.w0 / 2 + m.px;
    x.beginPath(); x.moveTo(ox, 0);
    for (let i = 0; i <= 12; i++) { const a = W.a * m.k * i / 12; x.lineTo(ox - Math.cos(a) * m.len * 1.05, Math.sin(a) * m.len * 1.05); }
    x.closePath(); x.fill();
  }
  x.restore();
  B.t.needsUpdate = true;
  if (W.a >= 1.7 && !B.drops.length) {
    const d = x.getImageData(0, 0, BLOOD.W, BLOOD.H).data;
    let left = 0;
    for (let i = 3; i < d.length; i += 16) if (d[i] > 40) left++;
    if (left < 6) { x.clearRect(0, 0, BLOOD.W, BLOOD.H); B.n = 0; B.m.visible = false; }
  }
}

function load (C, lite) {
  const key = C.dir + (lite ? ':lite' : '');
  if (CACHE[key]) return CACHE[key];
  const BASE = ROOT + C.dir + '/', NAME = lite ? 'car_lite' : 'car';
  CACHE[key] = Promise.all([fetch(BASE + NAME + '.json').then(r => r.json()), fetch(BASE + NAME + '.bin').then(r => r.arrayBuffer())])
    .then(([J, bin]) => {
      const g = new THREE.Group(), tl = new THREE.TextureLoader(), mats = {};
      const cz = (J.box.min[2] + J.box.max[2]) / 2, gy = J.box.min[1];   // середина по длине и низ колёс — в ноль, как у кузова игры
      for (const p of J.parts) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(bin, p.pos[0], p.pos[1]), 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(bin, p.uv[0], p.uv[1]), 2));
        geo.setIndex(new THREE.BufferAttribute(p.idx[2] === 4 ? new Uint32Array(bin, p.idx[0], p.idx[1]) : new Uint16Array(bin, p.idx[0], p.idx[1]), 1));
        const pane = /^win/.test(p.name) || p.role === 'glass';
        const key = pane ? p.name : p.file + '|' + p.blend + '|' + p.alpha;
        let mat = mats[key];
        if (!mat && pane) {
          // у потока салона нет — стёкла тёмные, тонированные (пустоты не видно); у своей — светлые, почти прозрачные
          mat = mats[key] = lite ? new THREE.MeshLambertMaterial({ color: GLASS.TINT, transparent: true, opacity: GLASS.TINT_A, side: THREE.DoubleSide })
            : new THREE.MeshBasicMaterial({ color: GLASS.HEX, transparent: true, opacity: GLASS.CLEAR, depthWrite: false, side: THREE.DoubleSide });
        } else if (!mat) {
          mat = mats[key] = new THREE.MeshLambertMaterial({ flatShading: true, side: THREE.DoubleSide });
          if (p.file) {
            const t = tl.load(BASE + p.file);
            t.colorSpace = THREE.SRGBColorSpace; t.flipY = false;
            if (PHOTO) t.anisotropy = 4;
            else { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapNearestFilter; }
            mat.map = t;
          }
          if (p.blend) { mat.transparent = true; mat.opacity = Math.min(1, p.alpha); mat.depthWrite = false; }
          const role = p.role || (/CarBody/.test(p.name) ? 'body' : /Details_0/.test(p.name) ? 'detail' : '');
          mat.userData.body = !p.blend && (role === 'body' || role === 'detail');   // кровь — на кузове и деталях
          mat.userData.paint = role === 'body';                                  // краска маской — только кузов
          mat.userData.role = p.blend ? 'lens' : role;                           // lens — полупрозрачные стёкла фар и фонарей (C.lamps.on)
        }
        if (PHOTO && mat.userData.paint && !lite) mat.flatShading = false;
        const m = new THREE.Mesh(geo, mat);
        m.name = 'real:' + p.name;
        if (p.blend || pane) m.renderOrder = 2;
        if (p.pivot) {
          const steer = new THREE.Group(), spin = new THREE.Group();
          steer.position.set(p.pivot[0], p.pivot[1] - gy, p.pivot[2] - cz);
          spin.add(m); steer.add(spin); g.add(steer);
          steer.name = p.name;
        } else {
          geo.translate(0, -gy, -cz);
          g.add(m);
        }
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
      }
      if (lite) { g.userData.liteOf = C; return g; }   // поток: без салона, руля и курьера
      if (C.torpedo) g.add(torpedo(C.torpedo, C.dash));
      if (C.torpedo) g.add(cabFloor(C.torpedo));     // пол салона: у модели днище с дырами — сквозь стёкла была видна дорога (0ад)
      if (C.driver) g.add(driver(C.driver, C.sw));
      if (C.sw) g.add(steeringWheel(C.sw));
      if (C.dash) g.add(cluster(C.dash));
      if (window.__dlv) window.__dlv.REAL = REAL;
      return g;
    })
    .catch(e => { console.error('realcar: модель не загрузилась', C.dir, e); return null; });   // ошибкой: проверки (probe --errors, npm run check) её видят
  return CACHE[key];
}

/* лобовое для дворников (wipers.js): O — середина низа снаружи, ex — вбок, ey — вверх по стеклу, n — наружу, H, w;
   w0 — полная ширина (для крови); в осях машины (с увеличением k) */
function glassFrame (win, k) {
  const a = win.geometry.attributes.position;
  let y0 = 1e9, y1 = -1e9, z0 = 0, z1 = 0, x0 = 1e9, x1 = -1e9;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
    if (y < y0) { y0 = y; z0 = z; }
    if (y > y1) { y1 = y; z1 = z; }
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
  }
  const ey = new THREE.Vector3(0, y1 - y0, z1 - z0).normalize(), n = new THREE.Vector3(0, -ey.z, ey.y);
  const O = new THREE.Vector3(0, y0 * k, z0 * k).addScaledVector(n, 0.03).addScaledVector(ey, 0.03);
  const H = Math.hypot(y1 - y0, z1 - z0) * k, w0 = (x1 - x0) * k;
  return { O, ex: new THREE.Vector3(1, 0, 0), ey, n, H, w: w0 * 0.9, w0 };
}

export const has = id => REAL.on && !!MODELS[id];

/* ─── машины потока (проба 13.10.2026, автор: «такие же машины на дороге — разного цвета, износа, низкополигональные,
   и бились так же, как моя»). TRAFFIC.MODELS — какие модели ездят; TRAFFIC.SHARE — доля потока (game.js newCar).
   Облегчённая модель (tools/realcar.mjs … lite): без салона, ~1,5—2,5 тыс. треугольников, колёса не крутятся;
   у каждой машины — свой цвет, свой износ (ржавчина пятнами, тусклее), своя сетка (мнётся, как твоя: dent),
   стёкла трескаются с GLASS_HIT.CRACK м/с и бьются с GLASS_HIT.BREAK */
export const TRAFFIC = { MODELS: ['semerka'], SHARE: 0.5, WEAR: [0, 0.8] };   // «Копейка» — вышла плохо (автор 13.10), ждёт модель получше
const GLASS_HIT = { CRACK: 9, BREAK: 15, BOTH: 24 };   // BOTH — подробная копия: с такого удара трескаются и остальные стёкла
const LITE = {};
export function preloadTraffic (onReady) {
  const all = TRAFFIC.MODELS.filter(id => MODELS[id]).map(id => load(MODELS[id], true).then(g => { if (g) LITE[id] = g; }));
  Promise.all(all).then(() => { if (onReady && Object.keys(LITE).length) onReady(); });
}
/* прогрев (warmup.js): программы кузова, деталей и стёкол фар машин потока — при загрузке, а не с первой «Семёркой» в кадре
   (ключ общий у модели — bodyShader, lensShader). Материалы — тех же настроек, что у trafficCar (картинка — любая) */
samplesFrom((T, geo) => {
  if (!REAL.on) return [];
  const out = [], map = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  for (const id of TRAFFIC.MODELS) {
    const C = MODELS[id];
    if (!C) continue;
    const U = { paint: { value: new T.Color(1, 1, 1) }, blood: { value: Array.from({ length: BODY_BLOOD.N }, () => new T.Vector4(0, 0, 0, 0)) }, wear: { value: 0 }, ...lampU() };
    for (const role of ['body', 'detail']) {
      const mt = new T.MeshLambertMaterial({ flatShading: true, side: T.DoubleSide, map });
      mt.userData.role = role;
      bodyShader(mt, U, role === 'body', true, C);
      out.push(['настоящая машина потока: ' + id + ' ' + role + ' (realcar.js bodyShader)', new T.Mesh(geo, mt)]);
    }
    if (lampOf(C, 'lens')) {
      const mt = new T.MeshLambertMaterial({ flatShading: true, side: T.DoubleSide, map, transparent: true, opacity: 0.5, depthWrite: false });
      mt.userData.role = 'lens';
      lensShader(mt, U, C);
      const m = new T.Mesh(geo, mt);
      shadeMats(m);                                  // как у машины: тень домов поверх (ключ «…|fsc»)
      out.push(['стёкла фар настоящей машины: ' + id + ' (realcar.js lensShader)', m]);
    }
  }
  // треснувшие стёкла машин потока: облегчённой (trafficGlass) и подробной копии (paneGlass, 12ар) — картинка трещин на тонированном
  for (const [hex, a] of [[GLASS.TINT, GLASS.TINT_A], [DET.GLASS, DET.A]]) {
    const m = new T.Mesh(geo, new T.MeshLambertMaterial({ color: hex, transparent: true, opacity: a, side: T.DoubleSide, map }));
    shadeMats(m);
    out.push(['треснувшее стекло машины потока (realcar.js trafficGlass / paneGlass)', m]);
  }
  return out;
});
export const trafficReady = () => REAL.on && Object.keys(LITE).length > 0;
export function trafficCar (hex, taxi) {
  const ids = Object.keys(LITE).filter(id => !taxi || MODELS[id].taxi);
  if (!REAL.on || !ids.length) return null;
  const id = ids[Math.floor(Math.random() * ids.length)], C = MODELS[id];
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const m = LITE[id].clone();
  m.scale.setScalar(C.k);
  g.add(m);
  const U = { id: ++SEQ, paint: { value: dull(new THREE.Color(hex)) }, blood: { value: Array.from({ length: BODY_BLOOD.N }, () => new THREE.Vector4(0, 0, 0, 0)) },
    wear: { value: TRAFFIC.WEAR[0] + Math.random() ** 1.5 * (TRAFFIC.WEAR[1] - TRAFFIC.WEAR[0]) }, ...lampU() };
  const R = { C, m, dent: [], glass: [], traffic: true, lamp: { on: U.lampOn.value, dead: U.lampDead.value }, lv: 0, bkT: 0, U, det: null, broke: [] };   // lv — скорость в прошлом кадре, bkT — стоп-сигнал ещё горит, с; U — униформы (подробная копия — те же), det — подробная копия, broke — стёкла, разбитые последним ударом
  const own = new Map();
  m.traverse(o => {
    if (!o.isMesh) return;
    if (!own.has(o.material)) {
      const mt = o.material.clone();
      if (o.material.userData.body) bodyShader(mt, U, o.material.userData.paint, true, C);
      else if (o.material.userData.role === 'lens') lensShader(mt, U, C);
      own.set(o.material, mt);
    }
    o.material = own.get(o.material);
    o.geometry = o.geometry.clone();                 // своя: мнётся (и её можно выбросить — game.js fullCar и стройки так делают)
    if (o.material.transparent && !o.material.map) R.glass.push(o); else R.dent.push(o.geometry);
  });
  if (taxi) { m.add(taxiDecor(C.taxi)); U.wear.value *= 0.4; }   // такси — ухоженнее
  shadeMats(m);                                      // в тени дома — темнее, как асфальт (до первой отрисовки: одна программа, без перекомпиляции)
  g.userData.real = R;
  return { g, hl: C.box.HL * C.k, id };
}
/* ─── подробная копия машины потока (12ар, 23.10.2026; автор: «ударенная мнётся в месте удара, стёкла трескаются и
   бьются, фары гаснут, на сильном ударе отлетают колёса и бамперы»). Облегчённая — одна сетка стёкол (трескаются все
   сразу), колёса в днище. Ударили (foewreck.js решает, кому — не больше FW.SLOTS ближних) — облегчённую прячем, в ту же
   группу ставим полную модель (как своя: стёкла по одному, четыре колеса, салон с сиденьями), с теми же униформами
   (цвет, износ, огни — один в один) и программами (ключи bodyShader / lensShader общие). Стёкла — светлее облегчённых
   (DET.A): через них видно водителя. Облегчённая мнётся вместе с ней (dent) — undetail возвращает её битой.
     detail(car)    — поставить (false — полной модели ещё нет: грузится, preloadFull)
     undetail(car)  — вернуть облегчённую
     wheel(car, k)  — группа колеса 'LF' / 'RF' / 'LB' / 'RB' (отлетает — foewreck.js)
     bumper(car, e) — 'f' / 'r': бампер вырезается из кузова и деталей модели своей сеткой (BUMPER — где он); так же — у своей
                      «Семёрки» (cardent.js hit, 0п30) */
const FULL = {};
const DET = { GLASS: 0x2c3946, A: 0.5 };
export const TST = { details: 0, back: 0, cracked: 0, broken: 0, bumpers: 0 };
export function preloadFull () {
  for (const id of TRAFFIC.MODELS) if (MODELS[id] && !FULL[id]) load(MODELS[id]).then(g => { if (g) FULL[id] = g; });
}
const SHARE_GEO = /^real:(win|Car_Interior|wheel)/;   // не мнутся: сетка общая с моделью (respawnTraffic её не выбрасывает)
export function detail (car) {
  const u = car && car.userData, R1 = u && u.real;
  if (!R1 || !R1.traffic || R1.detail || R1.det) return false;
  const id = Object.keys(MODELS).find(k => MODELS[k] === R1.C), M = id && FULL[id];
  if (!M) { preloadFull(); return false; }
  const C = R1.C, U = R1.U, m = new THREE.Group();
  m.name = 'real-detail';
  m.scale.setScalar(C.k);
  for (const c of M.children) if (/^real:/.test(c.name) || /^wheel/.test(c.name)) m.add(c.clone());   // без торпедо, руля и коробочного курьера
  const R2 = { C, m, dent: [], glass: [], panes: {}, wheelG: {}, traffic: true, detail: true, lite: R1, U, lamp: R1.lamp, lv: R1.lv, bkT: R1.bkT, broke: [], own: [], cut: {} };
  const own = new Map();
  m.traverse(o => {
    if (/^wheel(LF|RF|LB|RB)$/.test(o.name)) R2.wheelG[o.name.slice(5)] = o;
    if (!o.isMesh) return;
    const src = o.material;
    if (!own.has(src)) {
      let mt;
      if (/^real:win/.test(o.name)) mt = new THREE.MeshLambertMaterial({ color: DET.GLASS, transparent: true, opacity: DET.A, side: THREE.DoubleSide });
      else {
        mt = src.clone();
        if (src.userData.body) bodyShader(mt, U, src.userData.paint, true, C);
        else if (src.userData.role === 'lens') lensShader(mt, U, C);
      }
      own.set(src, mt); R2.own.push(mt);
    }
    o.material = own.get(src);
    if (SHARE_GEO.test(o.name)) o.geometry.userData.shared = true;
    else { P0.set(o, o.geometry.attributes.position); o.geometry = o.geometry.clone(); R2.dent.push(o.geometry); }   // p0 — несмятая (bumper)
    const pk = /^real:win([FBLR])$/.exec(o.name);
    if (pk) R2.panes[pk[1].toLowerCase()] = { m: o, st: 0 };
  });
  shadeMats(m);
  R1.m.visible = false;
  car.add(m);
  R1.det = R2;
  u.real = R2;
  u._pose = undefined;                              // стоящая машина потока матрицы не пересчитывает (cull.js moved) — пересчитать
  car.updateMatrixWorld(true);
  TST.details++;
  return true;
}
export function undetail (car) {
  const u = car && car.userData, R2 = u && u.real;
  if (!R2 || !R2.detail) return false;
  const R1 = R2.lite;
  liteFromDetail(R1, R2);                            // облегчённая возвращается битой: стёкла по окнам, отлетевшие колёса (0п51)
  if (R2.m.parent) R2.m.parent.remove(R2.m);
  for (const g of R2.dent) g.dispose();
  for (const mt of R2.own) { if (mt.map === CRACK) mt.map = null; mt.dispose(); }
  R1.m.visible = true;
  R1.det = null;
  u.real = R1;
  u._pose = undefined;                              // облегчённая была спрятана — её матрицы старые (cull.js moved)
  car.updateMatrixWorld(true);
  TST.back++;
  return true;
}
/* ─── облегчённая после подробной (0п51, 24.10.2026; автор: «подробная копия, убранная дальше 90 м, возвращается облегчённой
   и целой»). Облегчённая мнётся вместе с копией (dent), но стёкла у неё — одна сетка (трещины / разбито — все сразу), а
   колёса и детали — в той же сетке кузова. Возвращаем: у стёкол облегчённой снимаем треугольники разбитых окон (какое
   окно — paneOf по середине треугольника), треснувшие — картинка трещин; отлетевшие колёса — треугольники у их ступицы;
   отлетевшие детали — carwreck.js liteLost (foewreck.js evict). Снова ударили — подробная копия берёт окна из paneSt
   (liteBack). */
const _li = new THREE.Matrix4(), _lm = new THREE.Matrix4(), _lv = new THREE.Vector3(), _lw = new THREE.Vector3(), _lx = new THREE.Vector3();
/** снять у облегчённой треугольники, для которых test(x, y, z, |ny|, стекло) — да (середина в осях модели); сколько сняли */
export function liteCut (R, test) {
  if (!R || !R.m) return 0;
  R.m.updateWorldMatrix(true, true);
  _li.copy(R.m.matrixWorld).invert();
  let n = 0;
  R.m.traverse(o => {
    if (!o.isMesh || !o.geometry || o.geometry.userData.shared) return;
    const geo = o.geometry, pa = geo.attributes.position;
    if (!pa) return;
    _lm.multiplyMatrices(_li, o.matrixWorld);
    const glass = R.glass.includes(o), I = geo.index ? geo.index.array : null, nt = I ? I.length / 3 : pa.count / 3;
    const keep = [];
    let drop = 0;
    for (let t = 0; t < nt; t++) {
      const a = I ? I[t * 3] : t * 3, b = I ? I[t * 3 + 1] : t * 3 + 1, c = I ? I[t * 3 + 2] : t * 3 + 2;
      _lv.fromBufferAttribute(pa, a).applyMatrix4(_lm); _lw.fromBufferAttribute(pa, b).applyMatrix4(_lm); _lx.fromBufferAttribute(pa, c).applyMatrix4(_lm);
      const x = (_lv.x + _lw.x + _lx.x) / 3, y = (_lv.y + _lw.y + _lx.y) / 3, z = (_lv.z + _lw.z + _lx.z) / 3;
      _lw.sub(_lv); _lx.sub(_lv); _lw.cross(_lx);
      const l = _lw.length() || 1;
      if (test(x, y, z, Math.abs(_lw.y / l), glass)) drop++; else keep.push(a, b, c);
    }
    if (drop) { geo.setIndex(keep); n += drop; }
  });
  return n;
}
function liteFromDetail (R1, R2) {
  if (!R1 || !R2) return;
  const ps = R1.paneSt || (R1.paneSt = {}), cut = R1.glassCut || (R1.glassCut = {});
  let cracked = false;
  for (const k in R2.panes) {
    const q = R2.panes[k], o = ps[k];
    if (q.st && (!o || q.st > o.st || q.st === o.st && (q.lv || 1) > o.lv)) ps[k] = { st: q.st, lv: q.lv || 1 };
    if (ps[k] && ps[k].st === 1) cracked = true;
  }
  const broken = Object.keys(ps).filter(k => ps[k].st >= 2 && !cut[k]);
  const wl = [];
  R2.m.updateWorldMatrix(true, true);
  for (const k in R2.wheelG) {
    const w = R2.wheelG[k];
    if (!w.userData.lost || R1.wheelCut && R1.wheelCut[k]) continue;
    const p = R2.m.worldToLocal(w.getWorldPosition(new THREE.Vector3()));   // в осях модели (группа колеса может сидеть глубже)
    wl.push([k, p.x, p.y, p.z]);
  }
  if (broken.length || wl.length) {
    for (const k of broken) cut[k] = 1;
    const wc = R1.wheelCut || (R1.wheelCut = {});
    for (const w of wl) wc[w[0]] = [+w[1].toFixed(2), +w[2].toFixed(2), +w[3].toFixed(2)];   // где была ступица (для отладки)
    liteCut(R1, (x, y, z, ny, glass) => {
      if (glass) return broken.includes(paneOf(R1, x, z));
      for (const w of wl) if (Math.sign(x) === Math.sign(w[1]) && Math.abs(x) > Math.abs(w[1]) - 0.3 && Math.hypot(y - w[2], z - w[3]) < LITE_WHEEL_R) return true;
      return false;
    });
  }
  // стёкла облегчённой: видны (разбитые окна сняты выше); пока была спрятана, сильный удар гасил их все разом (trafficGlass)
  for (const o of R1.glass) {
    o.visible = true;
    if (cracked && !o.material.map) { o.material.map = crackTex(); o.material.opacity = GLASS.CRACK; o.material.color.setHex(0xffffff); o.material.needsUpdate = true; }
  }
}
const LITE_WHEEL_R = 0.34;                           // ступица → край шины, в осях модели (колесо ~0,3)
/** подробная копия снова собрана (foewreck.js pre, после повтора ударов): окна — не целее, чем были у прошлой копии */
export function liteBack (car) {
  const R2 = car && car.userData.real, R1 = R2 && R2.detail ? R2.lite : null, ps = R1 && R1.paneSt;
  if (!ps) return;
  for (const k in ps) {
    const q = R2.panes[k], o = ps[k];
    if (!q || q.st >= o.st && (q.st === 2 || (q.lv || 1) >= o.lv)) continue;
    if (o.st >= 2) { q.st = 2; q.m.visible = false; } else crackPane(q, o.lv);
  }
}
export const wheel = (car, k) => { const R = car && car.userData.real; return R && R.detail ? R.wheelG[k] || null : null; };
/* бампер в осях модели: все три вершины треугольника дальше z (морда) / ближе (корма) и на высоте от—до; |x| до — весь по
   ширине. Бампер «Семёрки» — от 2,08 у середины до 1,76 по углам (огибает их): до 23.10.2026 (0п30) было 1,93 / −1,9 — длинные
   треугольники лица бампера от угла к середине оставались на машине, улетала только хромовая полоса и номер */
const P0 = new WeakMap();                          // сетка → её несмятые вершины (общие с моделью; не в userData — clone копирует его в JSON)
const BUMPER = { f: { z: 1.75, y: [0.3, 0.57] }, r: { z: -1.75, y: [0.27, 0.56] }, X: 0.95 };
export function bumper (car, e) {
  const R = car && car.userData.real;
  if (!R || (R.traffic && !R.detail) || R.C !== MODELS.semerka) return null;   // своя (0п30, 23.10.2026) и подробная копия потока; облегчённая — нет (одна сетка); BUMPER — места «Семёрки»
  const cut = R.cut || (R.cut = {});
  if (cut[e] !== undefined) return null;
  cut[e] = null;
  const Q = BUMPER[e], P = [], UV = [], parts = [];   // parts — кусок кузова и кусок деталей: у каждого своя картинка (группа сетки)
  R.m.traverse(o => {
    if (!o.isMesh || !/^real:Car_(CarBody|Details)_0$/.test(o.name) || !o.geometry.index) return;
    const g = o.geometry, pa = g.attributes.position, ua = g.attributes.uv;
    const q0 = P0.get(o), p0 = q0 && q0.count === pa.count ? q0 : pa;   // где бампер — по несмятой сетке: вмятина от этого же удара уже сдвинула его за Q.z
    const inZone = i => { const z = p0.getZ(i), y = p0.getY(i); return (e === 'f' ? z > Q.z : z < Q.z) && y >= Q.y[0] && y <= Q.y[1] && Math.abs(p0.getX(i)) <= BUMPER.X; };
    const test = (a, b, c) => inZone(a) && inZone(b) && inZone(c);
    let tris;
    const L = R.lids && R.lids.body === o && R.lids.trim ? R.lids : null;
    if (L) tris = L.trim(test);                      // своя: у кузова крышки — свой индекс на каждое сочетание открытых (crashfx.js realLids), резать там
    else {
      const I = g.index.array, keep = [];
      tris = [];
      for (let t = 0; t < I.length; t += 3) {
        if (test(I[t], I[t + 1], I[t + 2])) tris.push(I[t], I[t + 1], I[t + 2]);
        else keep.push(I[t], I[t + 1], I[t + 2]);
      }
      if (tris.length) g.setIndex(keep);
    }
    if (!tris.length) return;
    parts.push({ start: P.length / 3, count: tris.length, mat: o.material });
    for (const i of tris) { P.push(pa.getX(i), pa.getY(i), pa.getZ(i)); UV.push(ua.getX(i), ua.getY(i)); }
  });
  if (P.length < 9 * 6) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.computeVertexNormals();
  let mat = parts[0].mat;
  if (parts.length > 1) { mat = parts.map(q => q.mat); parts.forEach((q, k) => geo.addGroup(q.start, q.count, k)); }
  const m = new THREE.Mesh(geo, mat);
  m.name = 'real:bumper-' + e;
  R.m.add(m);
  cut[e] = m;
  TST.bumpers++;
  return m;
}
/* ─── такси потока (своё, не из чужой модели): жёлтая краска — маской, как у всех; шашечки двумя рядами вдоль
   бортов и фонарь «ТАКСИ» на крыше — одна сетка на одну картинку (верх — шашки, низ — надпись) ─── */
let TAXI_TEX = null;
function taxiTex () {
  if (TAXI_TEX) return TAXI_TEX;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const x = c.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#141414' : '#ffd21f'; x.fillRect(i * 8, j * 8, 8, 8); }   // шашки: 0—16 px
  x.fillStyle = '#ffd21f'; x.fillRect(0, 16, 128, 48);
  x.fillStyle = '#141414'; x.font = 'bold 22px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ТАКСИ', 64, 42);
  TAXI_TEX = new THREE.CanvasTexture(c); TAXI_TEX.colorSpace = THREE.SRGBColorSpace; TAXI_TEX.magFilter = THREE.NearestFilter;
  return TAXI_TEX;
}
function taxiDecor (T) {
  const P = [], U = [], I = [];
  const quad = (a, b, c, d, uv) => {                 // a b c d — углы (по часовой с левого нижнего), uv — [u0, v0, u1, v1]
    const v = P.length / 3;
    P.push(...a, ...b, ...c, ...d);
    U.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    I.push(v, v + 1, v + 2, v, v + 2, v + 3);
  };
  const CH = [0, 0.75, 1, 1], TX = [0, 0, 1, 0.75];   // шашки — верхняя четверть картинки (flipY), надпись — остальное
  const [z0, z1] = T.z, h = 0.13;
  for (const sx of [-1, 1]) {                         // ряды шашек на бортах
    const X = sx * T.x;
    quad([X, T.y - h / 2, sx > 0 ? z0 : z1], [X, T.y - h / 2, sx > 0 ? z1 : z0], [X, T.y + h / 2, sx > 0 ? z1 : z0], [X, T.y + h / 2, sx > 0 ? z0 : z1], CH);
  }
  // фонарь: коробка 0,46 × 0,15 × 0,16, надпись — спереди и сзади, шашки — по бокам и сверху
  const w = 0.23, d = 0.08, y0 = T.roof, y1 = T.roof + 0.15, zc = T.roofZ;
  quad([-w, y0, zc + d], [w, y0, zc + d], [w, y1, zc + d], [-w, y1, zc + d], TX);
  quad([w, y0, zc - d], [-w, y0, zc - d], [-w, y1, zc - d], [w, y1, zc - d], TX);
  quad([w, y0, zc + d], [w, y0, zc - d], [w, y1, zc - d], [w, y1, zc + d], CH);
  quad([-w, y0, zc - d], [-w, y0, zc + d], [-w, y1, zc + d], [-w, y1, zc - d], CH);
  quad([-w, y1, zc + d], [w, y1, zc + d], [w, y1, zc - d], [-w, y1, zc - d], CH);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setIndex(I);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: taxiTex(), side: THREE.DoubleSide }));
  m.name = 'taxi';
  return m;
}

/* стёкла машины потока: одним куском — трескаются все и бьются все */
function trafficGlass (R, force) {
  for (const o of R.glass) {
    if (force >= GLASS_HIT.BREAK) { if (o.visible) R.broke.push(o); o.visible = false; }
    else if (force >= GLASS_HIT.CRACK && !o.material.map) { o.material.map = crackTex(); o.material.opacity = GLASS.CRACK; o.material.color.setHex(0xffffff); o.material.needsUpdate = true; }
  }
}
/* подробная копия (12ар): стёкла по одному, как у своей — ближнее к удару трескается с GLASS_HIT.CRACK, бьётся с
   GLASS_HIT.BREAK или вторым ударом по треснувшему; сильный удар (с GLASS_HIT.BOTH) — заодно трескает соседние */
const PANE_Z = { F: 0.22, B: -0.3 };                 // доли полудлины: дальше вперёд — лобовое, назад — заднее, между — бок
function paneOf (R, x, z) {
  const HL = R.C.box.HL;
  return z > HL * PANE_Z.F ? 'f' : z < HL * PANE_Z.B ? 'b' : x > 0 ? 'l' : 'r';
}
function crackPane (q, lv = 1) {
  const mt = q.m.material;
  if (q.st !== 1) TST.cracked++;
  q.st = 1; q.lv = lv;
  mt.map = crackTex(lv); mt.opacity = lv >= 2 ? GLASS.CRACK2 : GLASS.CRACK; mt.color.setHex(0xffffff); mt.needsUpdate = true;
}
function paneGlass (R, x, z, force) {
  const k = paneOf(R, x, z), q = R.panes[k];
  if (RCW.staged) {                                  // по ступеням: трещины → ещё трещины → разбито
    if (q && q.st < 2) {
      const lv = (q.st === 1 ? q.lv || 1 : 0) + glassAdd(force);
      if (lv >= 3) { q.st = 2; q.m.visible = false; R.broke.push(q.m); TST.broken++; }
      else if (lv > (q.st === 1 ? q.lv || 1 : 0)) crackPane(q, lv);
    }
    if (force >= GLASS_HIT.BOTH) for (const n in R.panes) { const o = R.panes[n]; if (o !== q && o.st === 0) crackPane(o); }
    return;
  }
  if (q && q.st < 2 && force >= GLASS_HIT.CRACK) {
    if (force >= GLASS_HIT.BREAK || q.st === 1) { q.st = 2; q.m.visible = false; R.broke.push(q.m); TST.broken++; }
    else crackPane(q);
  }
  if (force >= GLASS_HIT.BOTH) for (const n in R.panes) { const o = R.panes[n]; if (o !== q && o.st === 0) crackPane(o); }
}

export function dress (car, id = 'semerka', hex) {
  const C = MODELS[id];
  if (!REAL.on || !car || !C) return;
  load(C).then(M => {
    if (!M || car.userData.real) return;
    const ud = car.userData;
    const old = new THREE.Group();
    old.name = 'old-body';
    old.visible = false;
    for (const c of [...car.children]) old.add(c);   // позиции детей — в осях машины, подгруппа без сдвига: всё на месте
    car.add(old);
    const m = M.clone();
    m.scale.setScalar(C.k);
    car.add(m);
    const U = { id: ++SEQ, paint: { value: dull(new THREE.Color(hex || '#f0522a')) }, blood: { value: Array.from({ length: BODY_BLOOD.N }, () => new THREE.Vector4(0, 0, 0, 0)) }, ...lampU() };   // w = 0 — пятна нет (у Vector4 по умолчанию w = 1)
    const R = { C, m, wheels: [], front: [], sw: null, needles: [], dent: [], panes: {}, glassF: null, blood: null, bloodU: U.blood, sootU: U.soot, bloodI: 0, splats: [], paint: U.paint,
      lamp: { on: U.lampOn.value, dead: U.lampDead.value }, ...lampPlaces(C) };   // огни: силу ставит carlights.js, места — lampQ (ореолы) и lampPts (carglass.js: бьются)
    const own = new Map();                           // у каждой машины свои материалы: взрыв красит их в чёрный (game.js gameOver)
    m.traverse(o => {
      if (o.isMesh) {
        if (!own.has(o.material)) {
          const mt = o.material.clone();
          if (PHOTO && /^real:win/.test(o.name)) windscreen(mt);
          if (o.material.userData.body) bodyShader(mt, U, o.material.userData.paint, false, C);
          else if (o.material.userData.role === 'lens') lensShader(mt, U, C);
          own.set(o.material, mt);
        }
        o.material = own.get(o.material);
        if (/^real:(?!wheel)/.test(o.name)) { P0.set(o, o.geometry.attributes.position); o.geometry = o.geometry.clone(); R.dent.push(o.geometry); }   // мнётся — своя сетка; p0 — несмятая (bumper: где бампер)
        const pk = /^real:win([FBLR])$/.exec(o.name);
        if (pk) R.panes[pk[1].toLowerCase()] = { m: o, st: 0 };
      }
      if (/^wheel/.test(o.name)) { R.wheels.push(o.children[0]); if (o.name[6] === 'F') R.front.push(o); }
      if (o.name === 'sw-rot') R.sw = o;
      if (o.name === 'driver') R.driver = o;
      if (o.name === 'needle0') R.needles[0] = o;
      if (o.name === 'needle1') R.needles[1] = o;
    });
    if (R.panes.f) {
      R.glassF = glassFrame(R.panes.f.m, C.k);
      bloodLayer(R, R.panes.f.m);
      ud.realGlass = R.glassF;                       // дворники — по новому лобовому (wipers.js)
      ud.wipers = undefined;                         // уже собранные (по старому стеклу) ушли в old-body — собрать заново
    }
    shadeMats(m);                                    // тень домов: хром, резина, стёкла — до первой отрисовки (кузов — в грязи)
    REAL.k = C.k; REAL.eye.set(...C.eye);
    ud.real = R;
    // огни — по местам модели: собранные по старому кузову (ушли в old-body, коробочные углы) — заново (carlights.js rig);
    // фары и фонари для ударов (carglass.js lampsOf) — тоже; разбитые раньше — не горят
    if (R.lampQ) { ud.lights = undefined; ud.lamps = undefined; }
    if (ud.lampDead) for (const kk in ud.lampDead) if (LAMP_KEY[kk]) R.lamp.dead[LAMP_KEY[kk]] = 1;
  });
}

/* вид из-за руля (game.js camStep): курьера не видно — ни головы, ни рук */
export function fp (car, on) {
  const R = car && car.userData.real;
  if (R && R.driver) R.driver.visible = !on;
}

/* перекрасить на ходу (гараж, песочница машин) */
export function paint (car, hex) {
  const R = car && car.userData.real;
  if (R) dull(R.paint.value.set(hex));
}
/* краска: к серому на DULL.GRAY, темнее ×DULL.DARK (13.10: сперва «тусклее», потом «ярче, как другие машины» — почти без приглушения) */
const DULL = { GRAY: 0.04, DARK: 1.0 };   // было 0,22 / 0,88 — серые рядом с яркими машинами города (автор 13.10: «ярче»)
function dull (c) {
  const g = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  return c.lerp(new THREE.Color(g, g, g), DULL.GRAY).multiplyScalar(DULL.DARK);
}

/* вмятина (game.js dentCar → тут же, как cardent.js hit): lx, lz — точка удара в осях машины, force — м/с.
   Числа — как у старого кузова (DENT в cardent.js): с 4 м/с, во всю глубину 0,3 м с 22 м/с, радиус 0,45—1,05 м;
   глубже 0,5 м от морды / кормы и 0,28 м от бока не мнётся — машина не складывается */
const DENT = { MIN: 4, FULL: 22, DEPTH: 0.3, R0: 0.45, R1: 0.6, IN_END: 0.5, IN_SIDE: 0.28 };
export function dent (car, lx, lz, force, rear) {
  const R = car && car.userData.real;
  if (!R || !(force > DENT.MIN)) return;
  if (R.traffic && !rear) { if (R.detail) paneGlass(R, lx / R.C.k, lz / R.C.k, force); else trafficGlass(R, force); }
  if (!rear) rearDent(car, lx, lz, force);
  // своя «Семёрка»: коробочный кузов спрятан — cardent.js dent его не мнёт и вмятин не считает; считаем свои (акт осмотра
  // в конце смены, shiftsteps.js carState: «удары · вмятины», 0п53)
  if (dentR(R, lx, lz, force, rear) && !rear && !R.traffic) car.userData.dents = (car.userData.dents || 0) + 1;
  if (R.lite) { dentR(R.lite, lx, lz, force, rear); if (!rear) { trafficGlass(R.lite, force); R.lite.broke.length = 0; } }   // подробная копия: облегчённая (спрятана) мнётся тоже — вернётся битой
}
function dentR (R, lx, lz, force, rear) {
  const K = R.C.k, { W2, HL } = R.C.box, x = lx / K, z = lz / K, k = Math.min(1, (force - DENT.MIN) / (DENT.FULL - DENT.MIN));
  // поток: удар у угла — фара (фонарь) той стороны гаснет, сильный — обе на этом конце (своя — carglass.js, как у старого кузова)
  if (R.traffic && R.lamp && !rear && force >= LAMP.HIT && Math.abs(z) > HL * 0.5 && !(RCW.staged && (R.detail || R.det))) {   // подробная копия (и спрятанная под ней облегчённая — огни общие) — по ступеням (carwreck.js)
    const e = z > 0 ? 'f' : 'r', both = force >= LAMP.BOTH || Math.abs(x) < 0.12;
    for (const s of both ? ['l', 'r'] : [x > 0 ? 'l' : 'r']) R.lamp.dead[LAMP_KEY[e + s]] = 1;
  }
  const end = Math.abs(z) / HL >= Math.abs(x) / W2;
  const nx = end ? 0 : Math.sign(x) || 1, nz = end ? Math.sign(z) || 1 : 0;
  const cx = end ? Math.max(-W2, Math.min(W2, x)) : nx * W2, cz = end ? nz * HL : Math.max(-HL, Math.min(HL, z)), cy = 0.6;
  const depth = DENT.DEPTH * k / K, rad = (DENT.R0 + DENT.R1 * k) / K;
  let any = false;
  for (const g of R.dent) {
    const a = g.attributes.position;
    let hit = false;
    for (let i = 0; i < a.count; i++) {
      const px = a.getX(i), py = a.getY(i), pz = a.getZ(i);
      if (end ? Math.abs(pz) < HL - DENT.IN_END : Math.abs(px) < W2 - DENT.IN_SIDE) continue;
      const d = Math.hypot(px - cx, (py - cy) * 0.8, pz - cz);
      if (d >= rad) continue;
      const f = (1 - d / rad) ** 2 * depth * (0.75 + 0.5 * Math.abs(Math.sin(px * 37 + py * 53 + pz * 71)));   // «мятый» шум
      a.setXYZ(i, px - nx * f, py - f * 0.15, pz - nz * f);
      hit = true;
    }
    if (hit) { a.needsUpdate = true; if (PHOTO && g.attributes.normal) g.computeVertexNormals(); g.computeBoundingSphere(); any = true; }
  }
  return any;
}
/* «Следы сзади» (как cardent.js REARD; автор 13.10: «ломаться чаще сзади» — камера сзади): любой удар не в корму
   мнёт и корму — REAR.K силы, в случайном месте по ширине, на высоте бампера */
const REAR = { K: 0.55 };
function rearDent (car, lx, lz, force) {
  const R = car.userData.real, { W2, HL } = R.C.box;
  if (lz / R.C.k < -HL * 0.6) return;                 // и так в корму
  const f = DENT.MIN + (force - DENT.MIN) * REAR.K;
  if (f > DENT.MIN) dent(car, (Math.random() - 0.5) * W2 * 1.4 * R.C.k, -(HL + 0.3) * R.C.k, f, true);
}

/* каждый кадр (game.js после колёс): spin — угол колёс, steerY — поворот передних, steer — руль −1…1,
   vf — скорость, м/с; dt — шаг. Колёса модели в k раз больше — крутятся в k раз медленнее */
export function step (car, spin, steerY, steer, vf, dt = 1 / 60) {
  const R = car.userData.real;
  if (!R) return;
  const a = spin / R.C.k;
  for (let i = 0; i < R.wheels.length; i++) R.wheels[i].rotation.x = a;
  for (let i = 0; i < R.front.length; i++) R.front[i].rotation.y = steerY;
  if (R.sw) R.sw.rotation.z = steer * R.C.sw.turn;
  if (R.needles.length) {
    const kmh = Math.abs(vf) * 3.6, rpm = 0.9 + (Math.abs(vf) % 9) / 9 * 4.5;   // тахометр — «передачи» каждые 9 м/с
    R.needles[0].rotation.z = -(-135 + 270 * Math.min(1, kmh / R.C.dash.KMH)) * Math.PI / 180;
    R.needles[1].rotation.z = -(-135 + 270 * Math.min(1, rpm / R.C.dash.RPM)) * Math.PI / 180;
  }
  // стёкла — как у старого кузова (carglass.js: 0 целое, 1 в трещинах, 2 разбито)
  const cg = car.userData.cg;
  if (cg) for (const p of cg.panes) {
    const q = R.panes[p.k];
    if (!q || (q.st === p.st && (q.lv || 1) === (p.lv || 1))) continue;
    q.st = p.st; q.lv = p.lv || 1;
    const mt = q.m.material;
    if (p.st === 1) { mt.map = crackTex(q.lv); mt.opacity = q.lv >= 2 ? GLASS.CRACK2 : GLASS.CRACK; mt.color.setHex(0xffffff); mt.needsUpdate = true; }
    if (p.st === 2) { q.m.visible = false; if (p.k === 'f' && R.blood) R.blood.m.visible = false; }
  }
  // заднее стекло — от износа зада (cardent.js REARD: 2 — трещины, 3 — разбито), как фонари у старого кузова
  const rw = car.userData.rear && car.userData.rear.st, pb = cg && cg.panes.find(p => p.k === 'b');
  if (pb && rw >= 2 && pb.st < (rw >= 3 ? 2 : 1)) pb.st = rw >= 3 ? 2 : 1;
  // кровь на кузове: пятна растут, потёки сползают вниз
  for (const s of R.splats) {
    if (s.t > 4) continue;
    s.t += dt;
    s.v.w = s.R * Math.min(1, s.t / BODY_BLOOD.GROW) ** 0.5;
    if (s.drip && s.v.y > BODY_BLOOD.DRIP_MIN) s.v.y -= BODY_BLOOD.DRIP * dt;
  }
  bloodTick(R.blood, dt);
  wipeBlood(R, car.userData.wipers);
}

/* огни настоящих машин потока, каждый кадр (game.js, CL.step 'carlamps'): A.list — машины в движении (TACT), A.env — ENV.
   Фары и габариты — с сумерек (LAMP.NIGHT), стоп-сигнал — тормозит (быстрее LAMP.DECEL м/с²; горит ещё LAMP.HOLD с)
   или стоит на ходу (светофор, пробка); разбитая — не горит ничего, водитель вышел — не горит стоп-сигнал */
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function trafficLamps (dt, A) {
  if (!REAL.on || !A || !A.list || !(dt > 0)) return;
  const nk = smooth(LAMP.NIGHT[0], LAMP.NIGHT[1], (A.env && A.env.night) || 0);
  for (const t of A.list) {
    const u = t.mesh && t.mesh.userData, R = u && u.realLite ? u.real : null;
    if (!R || !R.lamp) continue;
    const on = R.lamp.on, v = t.speed || 0;
    if (t.wreck || t.knock || t.gone) { on.set(0, 0, 0, 0); R.lv = v; continue; }   // разбита, отлетает, уехала
    if ((R.lv - v) / dt > LAMP.DECEL && v > LAMP.STOP_V) R.bkT = LAMP.HOLD;
    else if (R.bkT > 0) R.bkT -= dt;
    R.lv = v;
    on.x = nk; on.y = nk;
    on.z = !t.stalled && !t.noDriver && (R.bkT > 0 || v < LAMP.STOP_V) ? 1 : 0;   // водитель вышел (stallCar) — на тормозе никого
  }
}
