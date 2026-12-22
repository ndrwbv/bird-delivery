// Soft shoulder in linear light. Scale by peak to retain hue, desaturate
// only the brightest highlights. Screen conversion stays with Three.
export const RESPONSE = `vec3 CustomToneMapping( vec3 color ) {
  vec3 c = max(color,vec3(0.0));
  float day = smoothstep(0.54,1.0,toneMappingExposure);
  float grey = dot(c,vec3(0.2126,0.7152,0.0722));
  c = mix(vec3(grey),c,mix(1.0,0.90,day));
  float toe = 1.0-smoothstep(0.0,0.20,grey);
  c *= mix(vec3(1.0),vec3(0.76,0.82,0.94),toe*day);
  c += vec3(0.0020,0.0026,0.0034)*day;
  float peak = max(c.r,max(c.g,c.b));
  const float knee = 0.55;
  float surplus = max(peak-knee,0.0);
  float mapped = min(peak,knee) + 0.45*surplus/(0.45+surplus);
  c *= mapped/max(peak,0.00001);
  return mix(c,vec3(mapped),0.50*surplus/(0.8+surplus));
}`;

// Reuse the anti-aliasing pass, and preserve its active viewport clamp.
export const LENS = `
uniform float lensSpeed;
vec3 finishLens (vec2 uv, vec3 color) {
  vec2 p = v - vec2(0.50,0.53);
  float edge = dot(p,p);
  float motion = lensSpeed*smoothstep(0.105,0.40,edge);
  if (motion > 0.05) {
    vec2 shift = p * s * (0.0040 * motion);
    vec3 along = 0.5*(T(uv+shift)+T(uv-shift));
    color = mix(color,along,0.40*motion);
  }
  return color * (1.0 - 0.24*edge*edge);
}
`;
