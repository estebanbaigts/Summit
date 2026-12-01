import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { EnvironmentProfile } from '../data/types';
import { env } from '../environment/envState';
import type { Heightfield } from '../terrain/Heightfield';
import { WORLD_SCALE } from '../terrain/Heightfield';

let puffTex: THREE.Texture | null = null;
/** Soft cumulus puff, generated once on a canvas (no external asset). */
export function getPuffTexture() {
  if (puffTex) return puffTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const r = S * (0.12 + rnd() * 0.2);
    const x = S / 2 + (rnd() - 0.5) * S * 0.45;
    const y = S / 2 + (rnd() - 0.5) * S * 0.3;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.32)');
    grd.addColorStop(0.6, 'rgba(255,255,255,0.12)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  puffTex = new THREE.CanvasTexture(c);
  puffTex.colorSpace = THREE.SRGBColorSpace;
  return puffTex;
}

const billboardVertex = /* glsl */ `
  attribute vec3 iOffset;
  attribute vec4 iData; // scale, seed, layer, aspect
  uniform float uTime;
  uniform vec2 uWind;
  uniform float uHalf;
  varying vec2 vUv;
  varying float vSeed;
  varying float vLayer;
  varying float vDepth;
  varying float vHeight;
  void main() {
    vec3 c = iOffset;
    c.xz += uWind * uTime * (0.6 + iData.y * 0.8);
    c.xz = mod(c.xz + uHalf, 2.0 * uHalf) - uHalf;
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    mv.xy += position.xy * vec2(iData.x, iData.x * iData.w);
    gl_Position = projectionMatrix * mv;
    vUv = uv;
    vSeed = iData.y;
    vLayer = iData.z;
    vDepth = -mv.z;
    vHeight = position.y + 0.5;
  }`;

const cloudFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uCoverDeck;
  uniform float uCoverMist;
  uniform vec3 uLit;
  uniform vec3 uShade;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uFlash;
  varying vec2 vUv;
  varying float vSeed;
  varying float vLayer;
  varying float vDepth;
  varying float vHeight;
  void main() {
    float a = texture2D(uMap, vUv).a;
    float cover = mix(uCoverDeck, uCoverMist, vLayer);
    a *= smoothstep(vSeed - 0.15, vSeed + 0.05, cover);
    a *= smoothstep(1.5, 7.0, vDepth); // soft near-camera fade
    if (a < 0.003) discard;
    vec3 col = mix(uShade, uLit, smoothstep(0.1, 0.9, vHeight));
    col += vec3(0.6, 0.65, 0.8) * uFlash;
    float f = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth * 0.55);
    col = mix(col, uFogColor, f);
    gl_FragColor = vec4(col, a * (1.0 - f * 0.6));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * Cloud system: (1) the cloud deck at the mountain's characteristic altitude: climb above
 * it and you look down on a sea of clouds; (2) valley mist banks for fog states.
 * Coverage, drift and lighting follow the eased weather state.
 */
export function Clouds({ hf, profile, count }: { hf: Heightfield; profile: EnvironmentProfile; count: number }) {
  const { mesh, mat } = useMemo(() => {
    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;
    const off = new Float32Array(count * 3);
    const data = new Float32Array(count * 4);
    const half = hf.worldSize / 2;
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const layer = i < count * 0.7 ? 0 : 1;
      const x = (rnd() * 2 - 1) * half, z = (rnd() * 2 - 1) * half;
      const ground = hf.groundY(x, z);
      let y: number;
      if (layer === 0) y = (profile.cloudDeck + (rnd() - 0.5) * 500) * WORLD_SCALE;
      else y = Math.max(ground + 0.6, (profile.valleyMist + (rnd() - 0.3) * 300) * WORLD_SCALE);
      off.set([x, y, z], i * 3);
      data.set([layer === 0 ? 9 + rnd() * 16 : 6 + rnd() * 10, rnd(), layer, layer === 0 ? 0.45 + rnd() * 0.2 : 0.3], i * 4);
    }
    geo.setAttribute('iOffset', new THREE.InstancedBufferAttribute(off, 3));
    geo.setAttribute('iData', new THREE.InstancedBufferAttribute(data, 4));
    geo.instanceCount = count;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: getPuffTexture() },
        uTime: { value: 0 },
        uWind: { value: new THREE.Vector2() },
        uHalf: { value: half },
        uCoverDeck: { value: 0 },
        uCoverMist: { value: 0 },
        uLit: { value: new THREE.Color() },
        uShade: { value: new THREE.Color() },
        uFogColor: { value: new THREE.Color() },
        uFogDensity: { value: 0 },
        uFlash: { value: 0 },
      },
      vertexShader: billboardVertex,
      fragmentShader: cloudFragment,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return { mesh, mat };
  }, [hf, profile, count]);

  useEffect(() => () => {
    mesh.geometry.dispose();
    mat.dispose();
  }, [mesh, mat]);

  useFrame(() => {
    const u = mat.uniforms;
    const w = env.weather;
    u.uTime.value = env.time;
    (u.uWind.value as THREE.Vector2).copy(env.windDir).multiplyScalar(0.004 * (6 + env.windKmh * 0.4));
    u.uCoverDeck.value = w.cloudCover;
    u.uCoverMist.value = Math.min(1, w.fog * 1.1 + 0.15 * (1 - env.day) + w.precipitation * 0.3);
    (u.uLit.value as THREE.Color).copy(env.sunColor).multiplyScalar(0.3 + 0.75 * env.day * w.sun).addScalar(0.18 * env.day);
    (u.uShade.value as THREE.Color).copy(env.skyHorizon).multiplyScalar(0.55).addScalar(0.05);
    (u.uFogColor.value as THREE.Color).copy(env.fogColor);
    u.uFogDensity.value = env.fogDensity;
    u.uFlash.value = env.flash;
  });

  return <primitive object={mesh} />;
}

/**
 * Summit plume: the banner of spindrift/condensation torn off a high summit by strong winds
 * (Everest's jet-stream plume, the Matterhorn's banner cloud). Strength follows wind speed.
 */
export function SummitPlume({ position, strength, count = 90 }: { position: THREE.Vector3; strength: number; count?: number }) {
  const { mesh, mat } = useMemo(() => {
    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) seeds.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    geo.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    geo.instanceCount = count;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: getPuffTexture() },
        uTime: { value: 0 },
        uOrigin: { value: position.clone() },
        uWind: { value: new THREE.Vector2(1, 0) },
        uStrength: { value: 0 },
        uLit: { value: new THREE.Color() },
        uLen: { value: 30 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 iSeed;
        uniform float uTime; uniform vec3 uOrigin; uniform vec2 uWind; uniform float uLen;
        varying vec2 vUv; varying float vLife; varying float vDepth;
        void main() {
          float t = fract(iSeed.x + uTime * (0.025 + iSeed.y * 0.02));
          vLife = t;
          vec3 side = normalize(vec3(-uWind.y, 0.0, uWind.x));
          vec3 c = uOrigin + vec3(uWind.x, 0.0, uWind.y) * t * uLen;
          c += side * (iSeed.z - 0.5) * (0.6 + t * 6.0) + vec3(0.0, -t * 2.5 + (iSeed.w - 0.5) * (0.4 + t * 3.0), 0.0);
          c += side * sin(uTime * 0.5 + iSeed.x * 20.0) * t * 1.5;
          vec4 mv = modelViewMatrix * vec4(c, 1.0);
          float s = 0.8 + t * 8.0;
          mv.xy += position.xy * vec2(s, s * 0.6);
          gl_Position = projectionMatrix * mv;
          vUv = uv; vDepth = -mv.z;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uStrength; uniform vec3 uLit;
        varying vec2 vUv; varying float vLife; varying float vDepth;
        void main() {
          float a = texture2D(uMap, vUv).a * uStrength;
          a *= smoothstep(0.0, 0.08, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
          a *= smoothstep(0.3, 2.0, vDepth);
          if (a < 0.003) discard;
          gl_FragColor = vec4(uLit, a * 0.9);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    return { mesh, mat };
  }, [count, position]);

  useEffect(() => () => {
    mesh.geometry.dispose();
    mat.dispose();
  }, [mesh, mat]);

  useFrame(() => {
    const u = mat.uniforms;
    u.uTime.value = env.time;
    (u.uWind.value as THREE.Vector2).copy(env.windDir);
    const windF = THREE.MathUtils.smoothstep(env.windKmh, 25, 90);
    u.uStrength.value = strength * windF * (1 - env.weather.cloudCover * 0.6) * (0.4 + 0.6 * env.day);
    u.uLen.value = 14 + windF * 26;
    (u.uLit.value as THREE.Color).copy(env.sunColor).multiplyScalar(0.55 + 0.6 * env.day).addScalar(0.15);
  });

  return <primitive object={mesh} />;
}
