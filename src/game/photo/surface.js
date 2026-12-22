// Included in the existing Lambert lighting stage. The city still has one draw per batch.
export const DECLARATIONS = `
#if defined(PHOTO_GROUND) || defined(PHOTO_COAT)
uniform vec4 photoFactors;
#endif
#ifdef PHOTO_GROUND
uniform sampler2D photoSurface;
uniform vec4 photoFocus;
uniform vec2 photoFacing;
vec4 roadSample(vec2 uv, vec2 tile, vec2 dx, vec2 dy) {
  const float core = 736.0/1536.0;
  return textureGrad(photoSurface, tile * 0.5 + 16.0/1536.0 + fract(uv)*core, dx*core, dy*core);
}
// Intersection of a light ray with rounded body and cabin proxies. Softness grows with height.
float bodyShadow(vec2 p, vec2 ray, vec2 extent, float base, float height, float blur) {
  vec2 inv = 1.0 / (max(abs(ray),vec2(0.0001)) * mix(vec2(-1.0), vec2(1.0), step(vec2(0.0),ray)));
  vec2 center = -p * inv, span = extent * abs(inv);
  vec2 entry = center - span, leave = center + span;
  float t = clamp(0.5 * (max(entry.x, entry.y) + min(leave.x, leave.y)), base, height);
  vec2 edge = abs(p + ray * t) - extent + 0.13;
  float gap = length(max(edge,0.0)) + min(max(edge.x,edge.y),0.0) - 0.13;
  return 1.0 - smoothstep(-blur,blur,gap);
}
#endif
#ifdef PHOTO_COAT
uniform sampler2D photoStreet;
#endif
`;

export const SURFACE = `
#ifdef PHOTO_GROUND
  float roadWet = 1.0;
  {
    float distM = length(vViewPosition);
    float reach = 20.0 + 62.0 * photoFactors.w;
    float detail = (1.0 - smoothstep(reach * 0.52, reach, distM)) * photoFactors.x;
    bool land = flag < 127.5;
    bool floorFace = land && Nw.y > 0.78;
    bool plaster = land && abs(Nw.y) < 0.18;
    bool turf = floorFace && alb.g > max(alb.r,alb.b) + 0.028;
    bool asphalt = floorFace && !turf && aS < 0.135 && aL < 0.494;
    bool paving = floorFace && !turf && !asphalt && aL < 0.8;
    // Keep the masks and markings from city data. Asphalt and grass have lower
    // reflectance than concrete. This stays constant on both sides of the detail LOD.
    float bare = 1.0 - snow;
    if (asphalt) outgoingLight *= mix(vec3(1.0), vec3(0.49,0.48,0.47),bare);
    if (turf) outgoingLight *= mix(vec3(1.0),vec3(0.51,0.47,0.39),bare);
    vec3 dpX = dFdx(Pw), dpY = dFdy(Pw);
    if (detail > 0.0 && bare > 0.01 && (plaster || asphalt || turf || paving)) {
      vec3 tangent = plaster ? normalize(vec3(Nw.z,0.0,-Nw.x)) : vec3(1.0,0.0,0.0);
      vec3 bitan = plaster ? vec3(0.0,-1.0,0.0) : vec3(0.0,0.0,1.0);
      float freq = plaster ? 0.30 : (turf ? 0.31 : (paving ? 0.25 : 0.405));
      vec2 uv = vec2(dot(Pw,tangent),dot(Pw,bitan)) * freq;
      vec2 dx = vec2(dot(dpX,tangent),dot(dpX,bitan)) * freq;
      vec2 dy = vec2(dot(dpY,tangent),dot(dpY,bitan)) * freq;
      vec2 tile = vec2(turf || paving ? 1.0 : 0.0, plaster || paving ? 1.0 : 0.0);
      vec4 texel = roadSample(uv,tile,dx,dy);
      float gain = (texel.b - 0.502) * (turf ? 1.95 : (plaster ? 1.05 : 1.42));
      if (photoFactors.w > 0.50 && !paving) {
        // A second, oblique metre scale keeps the repeated patch out of the distance.
        mat2 rot = mat2(0.22,0.17,-0.17,0.22);
        gain += (roadSample(rot*uv,tile,rot*dx,rot*dy).b - 0.502) * 0.52;
      }
      float k = detail * bare;
      vec2 slope = (texel.rg * 2.0 - 1.0) * (plaster ? 0.46 : 0.68);
      vec3 grainN = normalize(Nw + (tangent*slope.x - bitan*slope.y) * k);
      float micro = max(0.0, dot(grainN,Lw)) - max(0.0, ndl);
      float rough = clamp(texel.a,0.32,1.0);
      outgoingLight *= max(0.32,1.0 + gain * k);
      outgoingLight += sunC * BRDF_Lambert(alb) * sLit * micro * (asphalt ? 0.45 : 0.8);
      if (asphalt || paving) {
        float puddle = smoothstep(0.12,0.95,uMatP.z - gain * 0.9 + (0.65-rough)*0.46);
        roadWet = mix(1.0,0.26+0.74*puddle,k);
        Rw = reflect(-Vw, normalize(mix(grainN,Nw,0.36+0.53*puddle)));
        float glint = pow(max(dot(Rw,Lw),0.0),mix(62.0,12.0,rough));
        outgoingLight += sunC * (0.018 + F*0.055) * (1.1 - rough*0.6) * glint * sLit * k;
        outgoingLight += skyR * (0.012+0.03*F) * k * uMatP.y;
      }
    }
    vec3 rel = Pw - photoFocus.xyz;
    if (floorFace && photoFocus.w > 0.0 && dot(rel,rel) < 164.0 && abs(rel.y) < 1.0) {
      vec2 right = vec2(photoFacing.y,-photoFacing.x);
      vec2 p = vec2(dot(rel.xz,right),dot(rel.xz,photoFacing));
      vec2 ray = vec2(dot(Lw.xz,right),dot(Lw.xz,photoFacing))/max(0.15,Lw.y);
      float shade = max(bodyShadow(p,ray,vec2(0.93,2.24),0.21,0.99,0.11),
        bodyShadow(p+vec2(0.0,0.12),ray,vec2(0.82,1.26),0.94,1.58,0.21));
      vec2 tire = (abs(p) - vec2(0.87,1.43)) * vec2(4.0,2.7);
      float ao = exp2(-dot(tire,tire))*0.56;
      float surfaceK = 1.0 - smoothstep(0.32,1.0,abs(rel.y));
      outgoingLight *= 1.0 - surfaceK * max(ao, shade * sLit * uMatP.y * 0.54);
    }
  }
#endif
`;

export const FINISH = `
#ifdef PHOTO_COAT
  if (photoFactors.y > 0.0 && uMatP.y > 0.01) {
    vec2 dir = normalize(Lw.xz + 1e-5);
    float angle = atan(Rw.x*dir.y - Rw.z*dir.x, dot(Rw.xz,dir) + 1e-6);
    vec2 uv = vec2(angle*0.15915494+0.5, 0.5-asin(ry)*0.31830989);
    float polish = 1.0 - 0.83*clamp(uWear,0.0,1.0);
    float gloss = polish * (1.0 - 0.93*sootK);
    #ifdef USE_MAP
      gloss *= mix(0.28,1.0,tx.a);
    #endif
    vec3 env = textureLod(photoStreet,uv,3.8 - 2.5 * gloss).rgb;
    env *= mix(vec3(1.0),vec3(1.22,0.90,0.66),photoFactors.z);
    env = mix(env*0.84,skyR,smoothstep(0.18,0.74,ry));
    float spec = clamp(dot(Rw,Lw),0.0,1.0);
    float flake = pow(spec,38.0) * 0.12 + pow(spec,350.0) * 2.2;
    outgoingLight = mix(outgoingLight,env,(0.13 + 0.6*F)*gloss*uMatP.y);
    outgoingLight += sunC * flake * sLit * gloss * uMatP.y;
  }
#endif
#ifdef PHOTO_PERSON
  float wrap = max(0.0,(ndl+0.36)*0.735) - max(ndl,0.0);
  outgoingLight += sunC * BRDF_Lambert(alb) * wrap * vec3(0.95,0.57,0.38) * uMatP.y;
  outgoingLight += skyR * (0.018 + 0.035*F) * smoothstep(0.02,0.34,aL) * uMatP.y;
#endif
#ifdef USE_FOG
  // Forward scattering is linear-light and behind the subject. Ordinary fog
  // still closes the far clip, including on reduced draw distance.
  float air = 1.0 - exp2(-0.0021 * max(length(vViewPosition)-9.0,0.0));
  float facingSun = pow(max(dot(-Vw,Lw),0.0),8.0);
  vec3 airTint = mix(uMatH * vec3(0.52,0.61,0.69),uMatH+sunC*0.22,facingSun);
  outgoingLight = mix(outgoingLight,airTint,air*(0.62+0.38*facingSun)*uMatP.y);
#endif
`;
