import * as THREE from 'three';
import type { EnvironmentProfile } from '../data/types';
import { WORLD_SCALE } from './Heightfield';
import { NOISE_GLSL } from '../shaders/noise';

export const MAX_BANDS = 6;

export interface TerrainUniforms {
  [k: string]: THREE.IUniform;
}

/**
 * Terrain material: MeshStandardMaterial (PBR lighting + shadows) extended with a
 * procedural splatting shader driven by the mountain's environment profile:
 *   altitude bands (vegetation / ground zones, noise-blended: no hard edges)
 *   → rock on steep slopes with strata
 *   → glacier ice + crevasse pattern on gentle high terrain
 *   → snow cover (altitude, slope, exposure and live weather "fresh snow")
 *   → height mist in the valleys
 * Per-pixel normals come from a full-resolution DEM normal texture.
 */
export function createTerrainMaterial(profile: EnvironmentProfile, normalTex: THREE.Texture) {
  const bands = profile.bands.slice(0, MAX_BANDS);
  const from = new Array(MAX_BANDS).fill(1e6);
  const colA = new Array(MAX_BANDS).fill(0).map(() => new THREE.Color());
  const colB = new Array(MAX_BANDS).fill(0).map(() => new THREE.Color());
  bands.forEach((b, i) => {
    from[i] = b.from;
    colA[i].set(b.color).convertSRGBToLinear();
    colB[i].set(b.color2 ?? b.color).convertSRGBToLinear();
  });

  const uniforms: TerrainUniforms = {
    uScale: { value: WORLD_SCALE },
    uNormalMap: { value: normalTex },
    uBandFrom: { value: from },
    uBandA: { value: colA },
    uBandB: { value: colB },
    uBandCount: { value: bands.length },
    uRock0: { value: new THREE.Color(profile.rock[0]).convertSRGBToLinear() },
    uRock1: { value: new THREE.Color(profile.rock[1]).convertSRGBToLinear() },
    uSnow: { value: new THREE.Color(profile.snowTint).convertSRGBToLinear() },
    uIce: { value: new THREE.Color('#bcd3e6').convertSRGBToLinear() },
    uSnowline: { value: profile.snowline },
    uGlacier: { value: profile.glacierLine ?? 1e6 },
    uVolcanic: { value: profile.volcanic },
    uFreshSnow: { value: 0 }, // 0..1 driven by weather
    uWetness: { value: 0 },
    uMist: { value: 0.0 },
    uMistAlt: { value: profile.valleyMist * WORLD_SCALE },
    uMistColor: { value: new THREE.Color('#c9d6e2') },
    uTime: { value: 0 },
    uHighlight: { value: new THREE.Vector3(0, -1000, 0) }, // selected waypoint glow
    uHalf: { value: 1 }, // half world size of the tile, set by the scene
  };

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 0.6 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld;\nvarying vec2 vGridUv;\nuniform float uHalf;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // edge falloff: the rim of the DEM tile sinks below the horizon line
        float eR = max(abs(transformed.x), abs(transformed.z)) / uHalf;
        float eF = smoothstep(0.86, 1.0, eR);
        transformed.y -= eF * eF * 18.0;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGridUv = uv;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorld;
        varying vec2 vGridUv;
        uniform float uScale;
        uniform sampler2D uNormalMap;
        uniform float uBandFrom[${MAX_BANDS}];
        uniform vec3 uBandA[${MAX_BANDS}];
        uniform vec3 uBandB[${MAX_BANDS}];
        uniform int uBandCount;
        uniform vec3 uRock0; uniform vec3 uRock1; uniform vec3 uSnow; uniform vec3 uIce;
        uniform float uSnowline; uniform float uGlacier; uniform float uVolcanic;
        uniform float uFreshSnow; uniform float uWetness;
        uniform float uMist; uniform float uMistAlt; uniform vec3 uMistColor;
        uniform float uTime; uniform vec3 uHighlight; uniform float uHalf;
        ${NOISE_GLSL}
        vec3 gWorldN; float gRough; float gAO;
        `,
      )
      .replace(
        '#include <map_fragment>',
        `
        vec4 nTex = texture2D(uNormalMap, vGridUv);
        vec3 wn = normalize(nTex.xyz * 2.0 - 1.0);
        // small-scale procedural detail on top of the DEM normal
        vec2 p = vWorld.xz;
        float dn1 = noise(p * 9.0);
        float dn2 = noise(p * 38.0 + 7.3);
        wn = normalize(wn + vec3(dn1 - 0.5, 0.0, dn2 - 0.5) * 0.09);
        gWorldN = wn;
        gAO = clamp(0.55 + nTex.a * 0.5, 0.7, 1.05);

        // macro normal (blurred mip ≈ 70-140 m) drives the material masks so snowfields,
        // rock bands and glaciers form coherent shapes instead of following DEM noise
        vec3 mn = normalize(textureLod(uNormalMap, vGridUv, 2.2).xyz * 2.0 - 1.0);
        float alt = vWorld.y / uScale;
        float slope = mix(1.0 - mn.y, 1.0 - wn.y, 0.3);
        float nLarge = fbm3(p * 0.35);
        float nMid = fbm3(p * 2.2 + 3.1);
        float nFine = fbm2(p * 14.0);
        float a = alt + (nLarge - 0.5) * 260.0 + (nMid - 0.5) * 90.0;

        // 1, altitude bands (ecological zones), smoothly cross-faded
        vec3 col = mix(uBandA[0], uBandB[0], nMid);
        for (int i = 1; i < ${MAX_BANDS}; i++) {
          if (i >= uBandCount) break;
          float t = smoothstep(uBandFrom[i] - 160.0, uBandFrom[i] + 160.0, a);
          col = mix(col, mix(uBandA[i], uBandB[i], nMid), t);
        }
        // fine ground texture (grass tufts / gravel)
        col *= 0.82 + 0.36 * nFine;
        gRough = 0.92;

        // 2, rock on steep slopes, with sedimentary strata
        float strata = 0.5 + 0.5 * sin(alt * 0.045 + nLarge * 9.0 + nMid * 3.0);
        vec3 rock = mix(uRock0, uRock1, smoothstep(0.2, 0.9, strata * 0.7 + nFine * 0.5));
        rock = mix(rock, rock * vec3(0.55, 0.45, 0.42), uVolcanic * 0.5 * nMid);
        float rockMask = smoothstep(0.15, 0.24, slope + (nLarge - 0.5) * 0.1 + (nFine - 0.5) * 0.08);
        col = mix(col, rock, rockMask);

        // 3, glaciers: gentle terrain above the glacier line, debris-covered at the snout
        float glacier = smoothstep(uGlacier - 120.0, uGlacier + 180.0, a) * (1.0 - smoothstep(0.10, 0.24, slope));
        float crev = 1.0 - abs(noise(vec2(p.x * 1.4 + p.y * 0.4, p.y * 9.0)) * 2.0 - 1.0);
        crev = smoothstep(0.90, 0.985, crev) * smoothstep(0.03, 0.12, slope);
        vec3 ice = mix(uIce, uSnow, smoothstep(0.35, 0.75, nMid));
        ice = mix(ice, uIce * vec3(0.35, 0.5, 0.65), crev);
        float debris = 1.0 - smoothstep(uGlacier + 150.0, uGlacier + 650.0, a);
        ice = mix(ice, mix(uBandA[1], uRock1, nFine) * 0.9, debris * smoothstep(0.35, 0.6, nMid + 0.2));
        col = mix(col, ice, glacier);
        gRough = mix(gRough, 0.45, glacier * (1.0 - debris));

        // 4, snow: altitude + slope + north/south exposure + fresh snow from the weather
        float snowAlt = smoothstep(uSnowline - 280.0, uSnowline + 260.0, a);
        float fresh = uFreshSnow * smoothstep(uSnowline - 1800.0, uSnowline - 400.0, a);
        float edgeN = (nFine - 0.5) * 0.14 + (noise(p * 60.0) - 0.5) * 0.06;
        float th = 0.22 + 0.08 * nLarge;
        float holds = 1.0 - smoothstep(th - 0.03, th + 0.03, slope + edgeN);
        float snow = clamp((snowAlt + fresh) * holds + snowAlt * 0.12 * (1.0 - holds) * nFine, 0.0, 1.0);
        snow *= smoothstep(0.0, 0.25, nLarge * 0.5 + snowAlt * 0.6 + fresh);
        vec3 snowCol = uSnow * (0.9 + 0.1 * nFine);
        snowCol = mix(snowCol, snowCol * vec3(0.8, 0.87, 1.0), clamp((1.0 - wn.y) * 1.5, 0.0, 1.0)); // bluish on steep snow
        col = mix(col, snowCol, snow);
        gRough = mix(gRough, 0.62, snow);

        col *= mix(1.0, 0.72, uWetness * (1.0 - snow));
        col *= gAO;

        // selected waypoint: soft ring on the ground
        float dh = length(vWorld.xz - uHighlight.xz);
        float ring = smoothstep(0.14, 0.0, abs(dh - 0.55 - 0.08 * sin(uTime * 2.0))) * step(-999.0, uHighlight.y);
        col += vec3(0.55, 0.8, 1.0) * ring * 0.6;

        diffuseColor.rgb = col;
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\nroughnessFactor = gRough;`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        normal = normalize((viewMatrix * vec4(gWorldN, 0.0)).xyz);
        nonPerturbedNormal = normal;`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          float fogF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          float mist = uMist * exp(-max(0.0, vWorld.y - uMistAlt) / 2.2) * (1.0 - exp(-vFogDepth * 0.06));
          mist *= 0.65 + 0.7 * noise(vWorld.xz * 0.18 + vec2(uTime * 0.01, 0.0));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uMistColor, clamp(mist, 0.0, 0.9));
          float edgeR = max(abs(vWorld.x), abs(vWorld.z)) / uHalf;
          fogF = max(fogF, smoothstep(0.8, 0.98, edgeR));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(fogF, 0.0, 1.0));
        #endif`,
      );
  };
  mat.customProgramCacheKey = () => 'summit-terrain-v1';
  return { material: mat, uniforms };
}
