import * as THREE from '../../vendor/three.module.min.js';
import { PHOTO } from './profile.js';

// Uniform references shared by all batches, including streamed ground and replacement cars.
const surface = { value: null }, street = { value: null };
const factors = { value: new THREE.Vector4(0, 0, 0, 1) }; // surface ready, probe ready, dusk, quality
const focus = { value: new THREE.Vector4(0, 0, 0, 0) };
const facing = { value: new THREE.Vector2(0, 1) };
export const skyMaps = {
  photoDay: { value: null }, photoEvening: { value: null }, photoSky: { value: new THREE.Vector3() }
};

export function loadLighting (renderer) {
  if (!PHOTO || surface.value) return;
  const loader = new THREE.TextureLoader();
  function load (file, ready) {
    const t = loader.load((import.meta.env.BASE_URL || './') + 'textures/photo/' + file + '.webp', ready, undefined,
      () => console.warn('[photo] Texture not available', file));
    t.flipY = false;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    if (file === 'surface') t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    else { t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; }
    return t;
  }
  skyMaps.photoDay.value = load('day', () => { skyMaps.photoSky.value.x = 1; });
  skyMaps.photoEvening.value = load('evening', () => { skyMaps.photoSky.value.y = 1; });
  street.value = load('street', () => { factors.value.y = 1; });
  canopy.value = load('canopy', () => { leafReady.value = 1; });
  canopy.value.colorSpace = THREE.NoColorSpace;
  canopy.value.wrapT = THREE.RepeatWrapping;
  surface.value = load('surface', () => { factors.value.x = 1; });
}

export function updateLighting (sun, dt, visibility) {
  sunDir.set(sun.x,sun.y,sun.z,visibility);
  const sunY = sun.y;
  // Angular elevation controls both the camera sky and the lighting on the car.
  const k = 1 - THREE.MathUtils.smoothstep(sunY, 0.12, 0.49);
  const old = factors.value.z;
  factors.value.z = skyMaps.photoSky.value.z = dt > 0 ? old + (k - old) * (1 - Math.exp(-dt * 3)) : k;
}

export function setFocus (V, car, preset, scale, dt) {
  if (!PHOTO) return;
  const target = (preset === 'low' ? 0.28 : preset === 'mid' ? 0.7 : 1) * scale * scale;
  factors.value.w += (target - factors.value.w) * (1 - Math.exp(-dt * 4));
  focus.value.set(car.position.x, car.position.y, car.position.z, car.visible && !V.air && V.sink === undefined ? 1 : 0);
  facing.value.set(Math.sin(car.rotation.y), Math.cos(car.rotation.y));
}

export function hideFocus () { focus.value.w = 0; }

export function applyPhotoSurface (m) {
  if (!PHOTO) return;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.defines = { ...m.defines, PHOTO_GROUND: 1 };
  m.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    Object.assign(sh.uniforms, { photoSurface: surface, photoFactors: factors, photoFocus: focus, photoFacing: facing });
  };
  m.customProgramCacheKey = () => key + '|surface-v1';
}

export function carProbe (sh) {
  sh.uniforms.photoStreet = street;
  sh.uniforms.photoFactors = factors;
}

// Equirectangular maps have north at the top. Warp elevation on either side of the
// sun separately so its highlight meets the game's moving directional light.
export const SKY_HEAD = `
uniform sampler2D photoDay, photoEvening;
uniform vec3 photoSky;
float skyY (float h, float sunH, float sourceH) {
  float above = max(h - sunH, 0.0) / max(0.01, 1.0 - sunH);
  return 1.0 - (min(1.0, h / sunH) * sourceH + above * (1.0 - sourceH));
}
`;
export const SKY_COLOR = `
  float skyMix = mix(photoSky.x, photoSky.y, photoSky.z) * (1.0 - smoothstep(0.05, 0.95, uNight))
                 * (1.0 - 0.86 * uOver);
  if (skyMix > 0.001 && d.y > 0.0) {
    float longitude = 0.5 + atan(d.x * sxz.y - d.z * sxz.x, dot(d.xz, sxz) + 1e-6) * 0.15915494;
    float h = asin(clamp(y, 0.0, 1.0)) * 0.63661977;
    float sunH = clamp(asin(clamp(uSun.y, 0.0, 1.0)) * 0.63661977, 0.045, 0.95);
    vec3 noon = textureLod(photoDay,vec2(longitude,skyY(h,sunH,0.5332)),0.0).rgb;
    vec3 dusk = textureLod(photoEvening,vec2(longitude,skyY(h,sunH,0.0527)),0.0).rgb;
    vec3 sky = mix(noon, dusk * vec3(1.12,0.94,0.81),photoSky.z);
    sky += uGlowC * (0.13 * pow(sd,24.0) + 0.26 * pow(sd,160.0) + smoothstep(0.99992,0.99998,sd));
    col = mix(col,sky,smoothstep(0.0,0.105,y) * skyMix);
  }
`;

// Windscreen stays transparent. Damage switches to the game's crack map.
export function windscreen (mat) {
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => key + '|photo-glass';
  mat.onBeforeCompile = function (sh, r) {
    prev.call(this,sh,r);
    carProbe(sh);
    sh.uniforms.photoSun = { value: sunDir };
    sh.vertexShader = 'varying vec3 paneW;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\npaneW = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = `
      varying vec3 paneW;
      uniform sampler2D photoStreet;
      uniform vec4 photoFactors;
      uniform vec4 photoSun;
    ` + sh.fragmentShader.replace('#include <opaque_fragment>', `
      #ifndef USE_MAP
      vec3 N = normalize(cross(dFdx(paneW),dFdy(paneW)));
      vec3 V = normalize(cameraPosition - paneW);
      vec3 R = reflect(-V,N);
      vec2 dir = normalize(photoSun.xz + 1e-5);
      float az = atan(R.x*dir.y - R.z*dir.x,dot(R.xz,dir)+1e-6);
      vec2 uv = vec2(0.5+az*0.15915494,0.5-asin(clamp(R.y,-1.0,1.0))*0.31830989);
      vec3 city = textureLod(photoStreet,uv,1.15).rgb;
      float fr = pow(1.0-clamp(abs(dot(N,V)),0.0,1.0),4.0);
      float amount = photoFactors.y*photoSun.w;
      outgoingLight = mix(outgoingLight,city*vec3(0.76,0.91,1.0),amount*0.82);
      outgoingLight += vec3(1.0,0.85,0.62)*pow(max(0.0,dot(R,photoSun.xyz)),340.0)*amount;
      diffuseColor.a = mix(diffuseColor.a,0.24+fr*0.59,amount);
      #endif
      #include <opaque_fragment>
    `);
  };
}
const sunDir = new THREE.Vector4(0,1,0,0);

const canopy = { value:null }, leafReady = { value:0 };
export function crownDetail (sh) {
  sh.uniforms.leafDetail = canopy;
  sh.uniforms.leafReady = leafReady;
  sh.uniforms.photoFactors = factors;
  sh.vertexShader = 'varying vec2 canopyUV;\n' + sh.vertexShader.replace('#include <project_vertex>', `
    canopyUV = vec2(position.x + position.z*0.65,position.y - position.z*0.53)*0.43;
    if (vK==1.0) {
      float gust = sin(uTime*1.52+position.x*0.43+position.z*0.15);
      transformed.xz += vec2(0.038,0.015) * (gust + 0.35*sin(3.2*uTime+position.y*1.32));
    }
    #include <project_vertex>
  `);
  sh.fragmentShader = `
    uniform sampler2D leafDetail;
    uniform vec4 photoFactors;
    uniform float leafReady;
    varying vec2 canopyUV;
  ` + sh.fragmentShader.replace('if (fH < smoothstep(', `
        float rangeM = 22.0 + 52.0 * photoFactors.w;
        float coverage = leafReady * (1.0-smoothstep(0.54*rangeM,rangeM,fD));
        if (coverage > 0.0) {
          vec3 leaf = texture2D(leafDetail,canopyUV).rgb;
          float holes = 1.0 - smoothstep(0.18,0.80,leaf.g);
          fH = mix(fH,0.06 + leaf.g*0.85,coverage);
          diffuseColor.rgb *= mix(1.0,0.44+0.93*leaf.r-0.18*holes,coverage);
          normal = normalize(normal + vec3(leaf.b-0.50,leaf.r-0.54,0.0)*0.55*coverage);
        }
        if (fH < smoothstep(`);
}
