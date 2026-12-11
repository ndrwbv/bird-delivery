/* Карта сверху с поворотом по курсу машины. */
const WIDTH = 144, HEIGHT = 54, DRIVER_Y = 34;
const SCALE = 0.14, RANGE = 580, FRAME_MS = 40, MAX_PIXELS = 1280;

const PIN_FILL = '#dc2152', PIN_EDGE = '#4d102a', PIN_LIGHT = '#fff8ef';

export const MAP_INK = {
  houseFill: '#49332348',
  houseEdge: '#f0c19f70',
  route: '#ffad6c',
  routeEdge: '#412417bd',
  driver: '#fff0df',
  driverEdge: '#4c2d1e',
};

export const PAPER_MAP = {
  paper: '#f1dfbb', water: '#a6b7ac', lot: '#e5cfac', green: '#cad1a3', forest: '#b7c691',
  path: '#ad906b', sidewalk: '#c9ad84', mainRoad: '#fff8e4', road: '#f9ecce',
  crossing: '#c0a179', houseFill: '#ccb28f', houseEdge: '#9a7352',
  label: '#6b4830', rail: '#a5886d', railTie: '#f1d8b1', boundary: '#9b714f',
  closed: '#8a6b4e38', route: '#e95424', routeEdge: '#fff8e5',
  driver: '#543123', driverEdge: '#fff4d9',
};

export function strokeRoute (ctx, ink, width, edge, outline = MAP_INK.routeEdge) {
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.lineWidth = width + edge;
  ctx.strokeStyle = outline;
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = ink;
  ctx.stroke();
}

export function drawDriver (ctx, x, y, angle = 0, scale = 1, ink = MAP_INK) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.lineTo(3, 2.5);
  ctx.lineTo(0, 1.2);
  ctx.lineTo(-3, 2.5);
  ctx.closePath();
  ctx.fillStyle = ink.driver;
  ctx.strokeStyle = ink.driverEdge;
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawDestination (ctx, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-3, -3, -4.1, -5, -4.1, -7);
  ctx.arc(0, -7, 4.1, Math.PI, 0);
  ctx.bezierCurveTo(4.1, -5, 3, -3, 0, 0);
  ctx.closePath();
  ctx.fillStyle = PIN_FILL;
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PIN_EDGE;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.strokeStyle = PIN_LIGHT;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -7, 1.45, 0, Math.PI * 2);
  ctx.fillStyle = PIN_LIGHT;
  ctx.fill();
  ctx.restore();
}

function buildingShape ({ p }) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of p) {
    x0 = Math.min(x0, x); z0 = Math.min(z0, z);
    x1 = Math.max(x1, x); z1 = Math.max(z1, z);
  }
  return { p, x0, z0, x1, z1 };
}

export function createMinimap (canvas, outerCanvas, markerCanvas, buildings) {
  const outer = outerCanvas.getContext('2d');
  const ctx = canvas.getContext('2d');
  const markers = markerCanvas.getContext('2d');
  function resize (width) {
    const height = Math.round(width * HEIGHT / WIDTH);
    for (const layer of [canvas, outerCanvas, markerCanvas]) {
      layer.width = width;
      layer.height = height;
    }
    for (const layer of [ctx, markers]) layer.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0);
  }
  resize(WIDTH * 2);
  const houses = buildings.filter(b => b.p.length >= 3).map(buildingShape);
  let lastFrame = -Infinity, lastX, lastZ, lastHeading, lastRoute, lastTarget, lastFirstShift;
  let visible = false, resized = false;
  const observer = new ResizeObserver(([entry]) => {
    const { width } = entry.contentRect;
    if (!width) return;
    const pixels = Math.min(MAX_PIXELS, Math.round(width * Math.min(2, window.devicePixelRatio || 1)));
    if (pixels === canvas.width) return;
    resize(pixels);
    resized = true;
  });
  observer.observe(canvas);

  function draw (car, target, route, firstShift) {
    const sin = Math.sin(car.h), cos = Math.cos(car.h);
    const project = (x, z) => {
      const dx = x - car.x, dz = z - car.z;
      // Совпадает со штатным радаром: при нулевом курсе +Z — вперёд, −X — вправо.
      return [WIDTH / 2 + (dz * sin - dx * cos) * SCALE, DRIVER_Y - (dx * sin + dz * cos) * SCALE];
    };

    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    markers.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.85;
    ctx.fillStyle = MAP_INK.houseFill;
    ctx.strokeStyle = MAP_INK.houseEdge;
    for (const house of houses) {
      if (house.x0 > car.x + RANGE || house.x1 < car.x - RANGE ||
          house.z0 > car.z + RANGE || house.z1 < car.z - RANGE) continue;
      ctx.beginPath();
      for (let i = 0; i < house.p.length; i++) {
        const [x, y] = project(house.p[i][0], house.p[i][1]);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    const x = WIDTH / 2, y = DRIVER_Y;
    if (target) {
      const path = ctx.createRadialGradient(x, y, 10, x, y, 91);
      path.addColorStop(0, firstShift ? '#ffd363' : '#ffb272ef');
      path.addColorStop(0.65, firstShift ? '#ffb046' : '#ffa45bd9');
      path.addColorStop(1, '#f0803b76');
      const lineWidth = firstShift ? 2.65 : 1.45;
      const outlineWidth = firstShift ? 1.65 : 0.95;
      for (const [points, dashed] of [[route, false], [route.offroadStart, true], [route.offroad, true]]) {
        if (!points || points.length < 2 || Math.hypot(points[0][0] - car.x, points[0][1] - car.z) > RANGE) continue;
        ctx.setLineDash(dashed ? [2, 2] : []);
        ctx.beginPath();
        ctx.moveTo(...project(points[0][0], points[0][1]));
        let remaining = RANGE;
        for (let i = 1; i < points.length && remaining > 0; i++) {
          const [ax, az] = points[i - 1], [bx, bz] = points[i];
          const length = Math.hypot(bx - ax, bz - az);
          const fraction = length > remaining ? remaining / length : 1;
          ctx.lineTo(...project(ax + (bx - ax) * fraction, az + (bz - az) * fraction));
          remaining -= length;
        }
        strokeRoute(ctx, path, lineWidth, outlineWidth);
      }
      ctx.setLineDash([]);
      const [tx, ty] = project(target.x, target.z);
      if (tx >= 0 && tx <= WIDTH && ty >= 0 && ty <= HEIGHT) drawDestination(markers, tx, ty);
    }
    drawDriver(markers, x, y, 0, firstShift ? 1.28 : 1);
  }

  return (show, car, target, route, firstShift) => {
    const now = performance.now();
    const changed = !visible || resized || target !== lastTarget || route !== lastRoute || firstShift !== lastFirstShift;
    visible = show;
    if (!show || (!changed && now - lastFrame < FRAME_MS)) return;
    if (!changed && Math.hypot(car.x - lastX, car.z - lastZ) < 0.3 && Math.abs(car.h - lastHeading) < 0.01) return;
    draw(car, target, route, firstShift);
    resized = false;
    outer.clearRect(0, 0, outerCanvas.width, outerCanvas.height);
    outer.drawImage(canvas, 0, 0);
    lastX = car.x; lastZ = car.z; lastHeading = car.h;
    lastFrame = now; lastRoute = route; lastTarget = target; lastFirstShift = firstShift;
  };
}
