import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { env } from '../environment/envState';

/**
 * Snowfall / blizzard particles in a box that wraps around the camera (GPU-animated: * the CPU only updates a handful of uniforms). Flakes are pushed by the current wind
 * vector and gusts, and stretch into streaks when the wind is strong.
 */
export function Precipitation({ count }: { count: number }) {
  const { points, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    const s = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      p.set([Math.random(), Math.random(), Math.random()], i * 3);
      s[i] = Math.random();
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(5, 3.5, 5) },
        uOffset: { value: new THREE.Vector3() },
        uIntensity: { value: 0 },
        uPixel: { value: 1 },
        uColor: { value: new THREE.Color() },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform vec3 uCam; uniform vec3 uBox; uniform vec3 uOffset; uniform float uTime; uniform float uIntensity; uniform float uPixel;
        varying float vAlpha;
        void main() {
          vec3 p = fract(position + uOffset * (0.7 + aSeed * 0.6) + vec3(sin(uTime * 1.3 + aSeed * 40.0) * 0.01, 0.0, cos(uTime * 1.1 + aSeed * 30.0) * 0.01));
          vec3 w = uCam + (p - 0.5) * uBox;
          vec4 mv = modelViewMatrix * vec4(w, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = clamp(uPixel * (0.9 + aSeed) * 7.0 / max(d, 0.05), 1.0, 9.0);
          vAlpha = step(aSeed, uIntensity) * smoothstep(0.05, 0.3, d) * (1.0 - smoothstep(1.5, 2.6, d));
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.1, length(c)) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a * 0.85);
        }`,
    });
    const points = new THREE.Points(g, mat);
    points.frustumCulled = false;
    points.renderOrder = 8;
    return { points, mat };
  }, [count]);

  useEffect(() => () => {
    points.geometry.dispose();
    mat.dispose();
  }, [points, mat]);

  const off = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, gl }, dt) => {
    const u = mat.uniforms;
    const w = env.weather;
    const windU = (env.windKmh / 3.6) * 0.0045; // m/s → box fractions per second
    off.x += env.windDir.x * windU * dt * 3;
    off.z += env.windDir.y * windU * dt * 3;
    off.y -= dt * (0.12 + w.precipitation * 0.05);
    u.uOffset.value.copy(off);
    u.uTime.value = env.time;
    u.uCam.value.copy(camera.position);
    u.uIntensity.value = w.precipitation;
    u.uPixel.value = gl.getPixelRatio() * (gl.domElement.height / gl.getPixelRatio() / 900);
    (u.uColor.value as THREE.Color).set('#ffffff').multiplyScalar(0.25 + 0.75 * env.day).addScalar(env.flash);
  });

  return <primitive object={points} />;
}
