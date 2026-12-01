import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { env } from './envState';
import { NOISE_GLSL } from '../shaders/noise';

/**
 * Procedural sky dome: altitude-dependent zenith colour (the sky darkens as the air thins),
 * sun disc + Mie-like halo, overcast greying, high cirrus streaks, stars at night and
 * lightning flashes. Follows the camera.
 */
export function Sky() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZenith: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uSunDir: { value: new THREE.Vector3() },
          uSunColor: { value: new THREE.Color() },
          uOvercast: { value: 0 },
          uNight: { value: 0 },
          uFlash: { value: 0 },
          uTime: { value: 0 },
          uFog: { value: new THREE.Color() },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position = p.xyww;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vDir;
          uniform vec3 uZenith, uHorizon, uSunDir, uSunColor, uFog;
          uniform float uOvercast, uNight, uFlash, uTime;
          ${NOISE_GLSL}
          void main() {
            vec3 d = normalize(vDir);
            float h = max(d.y, 0.0);
            vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
            // below the horizon: haze colour
            col = mix(col, uFog, smoothstep(0.02, -0.12, d.y));
            float sd = max(dot(d, normalize(uSunDir)), 0.0);
            float sunUp = smoothstep(-0.12, 0.05, uSunDir.y);
            // halo + disc
            col += uSunColor * (pow(sd, 8.0) * 0.35 + pow(sd, 64.0) * 0.6) * sunUp * (1.0 - uOvercast * 0.8);
            col += uSunColor * smoothstep(0.9993, 0.9997, sd) * 6.0 * sunUp * (1.0 - uOvercast);
            // warm horizon band at low sun
            float low = 1.0 - smoothstep(0.0, 0.35, uSunDir.y);
            col += vec3(1.0, 0.45, 0.2) * low * sunUp * pow(1.0 - h, 6.0) * pow(sd * 0.5 + 0.5, 3.0) * 0.6;
            // high cirrus streaks
            vec2 cp = d.xz / max(d.y + 0.15, 0.05);
            float ci = fbm(vec2(cp.x * 0.8 + uTime * 0.004, cp.y * 3.0));
            ci = smoothstep(0.55, 0.9, ci) * smoothstep(0.02, 0.25, d.y) * (0.35 + uOvercast);
            col = mix(col, mix(uHorizon, vec3(1.0), 0.6) * (0.35 + 0.65 * (1.0 - uNight)), ci * 0.45);
            // overcast
            vec3 grey = mix(uFog, uFog * 0.75, h);
            col = mix(col, grey, uOvercast * 0.85);
            // night + stars
            col *= mix(1.0, 0.08, uNight);
            vec2 sp = d.xz / (d.y + 1.0) * 380.0;
            float star = step(0.9965, hash12(floor(sp))) * smoothstep(0.0, 0.2, d.y);
            float tw = 0.6 + 0.4 * sin(uTime * 3.0 + hash12(floor(sp) + 3.0) * 40.0);
            col += vec3(0.85, 0.9, 1.0) * star * tw * uNight * (1.0 - uOvercast);
            col += vec3(0.75, 0.8, 1.0) * uFlash;
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );

  useFrame(({ camera }) => {
    const u = mat.uniforms;
    u.uZenith.value.copy(env.skyZenith);
    u.uHorizon.value.copy(env.skyHorizon);
    u.uSunDir.value.copy(env.sunDir);
    u.uSunColor.value.copy(env.sunColor);
    u.uOvercast.value = Math.min(1, env.weather.cloudCover * 0.85 + env.weather.fog * 0.3);
    u.uNight.value = 1 - env.day;
    u.uFlash.value = env.flash;
    u.uTime.value = env.time;
    u.uFog.value.copy(env.fogColor);
    mesh.position.copy(camera.position);
  });

  const mesh = useMemo(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), mat);
    m.frustumCulled = false;
    m.renderOrder = -10;
    return m;
  }, [mat]);

  return <primitive object={mesh} />;
}
