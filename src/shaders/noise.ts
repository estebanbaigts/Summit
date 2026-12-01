/** Cheap value-noise + fbm, shared by terrain, sky and cloud shaders. */
export const NOISE_GLSL = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Cheaper variants for per-pixel terrain work: fewer octaves, same look at a distance.
float fbm2(vec2 p) {
  return (noise(p) + 0.5 * noise(p * 2.03 + vec2(17.1, 9.2))) / 1.5;
}
float fbm3(vec2 p) {
  float v = noise(p);
  v += 0.5 * noise(p * 2.03 + vec2(17.1, 9.2));
  v += 0.25 * noise(p * 4.12 + vec2(3.7, 41.3));
  return v / 1.75;
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v / 0.9375;
}
`;
