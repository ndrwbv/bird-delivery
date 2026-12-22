// Offline only. Run "node tools/photo-materials.mjs <cache-dir>" with ImageMagick 7.
// Input is the original CC0 Poly Haven distribution (1K JPG / 2K Radiance).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cache = path.resolve(process.argv[2] || '.cache/photo');
const out = path.resolve('public/textures/photo');
for (const dir of [cache, out]) fs.mkdirSync(dir, { recursive: true });
function source(name, channel) {
  const sky = channel === 'hdri';
  const file = path.join(cache, name + '_' + channel + (sky ? '.hdr' : '.jpg'));
  const suffix = { Diffuse:'diff', nor_gl:'nor_gl', Rough:'rough' };
  const id = sky ? 'HDRIs/hdr/2k/' + name + '_2k.hdr'
    : 'Textures/jpg/1k/' + name + '/' + name + '_' + suffix[channel] + '_1k.jpg';
  if (!fs.existsSync(file)) execFileSync('curl', ['-fsSL', '--retry', '2', 'https://dl.polyhaven.org/file/ph-assets/' + id, '-o', file]);
  return file;
}
function magick(args, input) {
  return execFileSync('magick', args, { input, maxBuffer: 64 * 1024 * 1024 });
}
const byte = v => Math.max(0, Math.min(255, Math.round(v)));
const tile = 768, border = 16, side = 2 * tile, core = tile - 2 * border;
const atlas = Buffer.alloc(side * side * 4);
for (const [index, name] of ['worn_asphalt', 'grass_ground', 'concrete_wall_004', 'concrete_pavement'].entries()) {
  const read = (channel, fmt) => magick([source(name, channel), '-resize', core + 'x' + core + '!', '-depth', '8', fmt + ':-']);
  const l = read('Diffuse','gray'), n = read('nor_gl','rgb'), r = read('Rough','gray');
  const mean = l.reduce((a,b) => a+b, 0) / l.length;
  // R,G tangent normal. B relative luminance. A roughness in eight steps.
  // Repeat a full border on every side before the GPU builds mip levels.
  for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
    const src = ((y + core - border) % core) * core + (x + core - border) % core;
    const dest = 4 * ((y + (index >> 1) * tile) * side + x + (index & 1) * tile);
    atlas[dest] = n[src*3]; atlas[dest+1] = n[src*3+1];
    atlas[dest+2] = byte(128 + (l[src] / mean - 1) * (index===2 ? 410 : 182));
    atlas[dest+3] = byte(Math.round(r[src] * 7 / 255) * 255 / 7);
  }
}
magick(['-size',side+'x'+side,'-depth','8','rgba:-','-quality','90','-define','webp:method=6',path.join(out,'surface.webp')], atlas);

// Preserve cloud detail with a luminance shoulder, and put the solar azimuth at U=.5.
// Store just the upper hemisphere for the two sky maps. Reflection probe uses the full sphere.
for (const [file, name, exposure, sunX] of [
  ['day','kloofendal_48d_partly_cloudy_puresky',1.45,1218],
  ['evening','kloppenheim_06_puresky',0.74,1255],
  ['street','stuttgart_suburbs',0.9,1234],
]) {
  const h = file === 'street' ? 1024 : 512;
  const raw = magick([source(name,'hdri'),'-crop','2048x'+h+'+0+0','+repage','-define','quantum:format=floating-point','-depth','32','-endian','LSB','rgb:-']);
  const data = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  const bytes = Buffer.alloc(h*2048*3);
  for (let y=0;y<h;y++) for (let x=0;x<2048;x++) {
    const src=3*(y*2048+(x+sunX+1024)%2048);
    for(let i=0;i<3;i++){
      const v=data[src+i]*exposure;
      bytes[3*(y*2048+x)+i]=byte(255*Math.pow(v/(1+v),1/2.2));
    }
  }
  magick(['-size','2048x'+h,'-depth','8','rgb:-','-resize', h===1024?'1024x512':'2048x512','-quality','91',path.join(out,file+'.webp')], bytes);
}

// Periodic crown cutout. The channels carry light response, coverage and
// orientation. Seasonal hue still comes from the city's tree palette.
const N=512, foliage=Buffer.alloc(N*N*3);
let seed=1913;
function rand () {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
for (let i=0;i<N*N;i++) {
  foliage[i*3]=64;
  foliage[i*3+2]=128;
}
for(let cluster=0;cluster<120;cluster++){
  const ox=rand()*N, oy=rand()*N, dir=rand()*Math.PI*2;
  const light=0.45+rand()*0.43;
  for(let j=0;j<13;j++){
    const step=j*3.1, angle=dir+(j%2 ? 1 : -1)*(0.55+rand()*0.86);
    const len=8+rand()*10, width=len*(0.39+0.29*rand());
    const co=Math.cos(angle), si=Math.sin(angle);
    const x0=Math.floor(ox+Math.cos(dir)*step+co*len), y0=Math.floor(oy+Math.sin(dir)*step+si*len);
    const lightness=light*(0.65+0.49*rand());
    for(let y=-19;y<=19;y++) for(let x=-19;x<=19;x++){
      const u=(co*x+si*y)/len, t=(-si*x+co*y)/width;
      const shape=1-u*u-t*t*(1.0+0.43*Math.abs(u));
      if(shape<0)continue;
      const pix=3*(((y+y0+N)%N)*N+(x+x0+N)%N);
      const rib=Math.abs(t)<0.065 ? 0.095 : 0;
      foliage[pix]=byte(255*(lightness*(0.84+0.16*shape+0.09*t)+rib));
      foliage[pix+1]=byte(255*Math.min(1,shape*6));
      foliage[pix+2]=byte(128+co*75+si*t*50);
    }
  }
}
magick(['-size','512x512','-depth','8','rgb:-','-quality','90',path.join(out,'canopy.webp')],foliage);
