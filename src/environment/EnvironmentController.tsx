/**
 * Per-frame environment blending (altitude × weather × time of day × mountain profile)
 * driving lights, fog, sky colours, wind and terrain shader uniforms.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { EnvironmentProfile } from '../data/types';
import type { BuiltRoute } from '../route/buildRoute';
import { useStore } from '../store/useStore';
import type { Heightfield } from '../terrain/Heightfield';
import { WORLD_SCALE } from '../terrain/Heightfield';
import type { TerrainUniforms } from '../terrain/terrainMaterial';
import { codeToWeather } from '../weather/liveWeather';
import { env, lerpWeather, SEASON_DOY, sunDirection } from './envState';

const tmp = new THREE.Color();
const tmp2 = new THREE.Color();
const WARM_HORIZON = new THREE.Color('#ff9a5c');
const MOON = new THREE.Color('#8fa6d6');
const OVERCAST = new THREE.Color('#aab4bf');
// Constant colours used every frame (allocated once to avoid garbage-collection hitches)
const DEEP_SKY = new THREE.Color('#0a1a3a');
const HAZE = new THREE.Color('#e9eef3');
const FOG_GREY = new THREE.Color('#c7d0da');
const SNOW_BOUNCE = new THREE.Color('#dde6f0');
const WHITE = new THREE.Color('#ffffff');
const tmp3 = new THREE.Color();

/**
 * The environmental "brain": every frame it blends altitude, weather, time of day and the
 * mountain's own profile into lighting, sky, fog, mist, wind and terrain snow cover.
 * All transitions are eased (exponential smoothing): no hard switches between zones.
 */
export function EnvironmentController({
  profile,
  hf,
  route,
  uniforms,
  summitLat,
}: {
  profile: EnvironmentProfile;
  hf: Heightfield;
  route: BuiltRoute | null;
  uniforms: TerrainUniforms;
  summitLat: number;
}) {
  const { scene, gl, camera } = useThree();
  const sun = useRef<THREE.DirectionalLight>(null!);
  const hemi = useRef<THREE.HemisphereLight>(null!);
  const quality = useStore((s) => s.quality);
  const lowC = useMemo(() => new THREE.Color(profile.light.lowWarm), [profile]);
  const highC = useMemo(() => new THREE.Color(profile.light.highCold), [profile]);
  const skyLow = useMemo(() => new THREE.Color(profile.light.skyLow), [profile]);
  const skyHigh = useMemo(() => new THREE.Color(profile.light.skyHigh), [profile]);
  const groundC = useMemo(() => new THREE.Color(profile.bands[0].color), [profile]);
  const shadowTarget = useMemo(() => new THREE.Object3D(), []);
  const flashT = useRef(0);
  const lastShadow = useRef({ pos: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3() });

  useEffect(() => {
    scene.fog = new THREE.FogExp2(env.fogColor.getHex(), env.fogDensity);
    scene.add(shadowTarget);
    env.altitude = route ? route.altitudeAt(0) : hf.min;
    return () => {
      scene.fog = null;
      scene.remove(shadowTarget);
    };
  }, [scene, shadowTarget, route, hf]);

  useEffect(() => {
    // a static scene only needs its shadow map refreshed when the sun or camera area moves
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);

  useFrame((state, dt) => {
    const s = useStore.getState();
    const k = 1 - Math.exp(-dt * 1.6); // easing factor
    env.time += dt;

    // altitude of the explorer

    let targetAlt: number;
    if (route) targetAlt = route.altitudeAt(s.progress);
    else targetAlt = Math.max(hf.min, Math.min(hf.max, camera.position.y / WORLD_SCALE - 400));
    env.altitude += (targetAlt - env.altitude) * (1 - Math.exp(-dt * 3));
    const lo = Math.min(hf.min, route ? route.alt[0] : hf.min);
    const hi = route ? Math.max(route.alt[route.n - 1], hf.max) : hf.max;
    env.alt01 = THREE.MathUtils.clamp((env.altitude - lo) / (hi - lo), 0, 1);
    env.cameraAltitude = camera.position.y / WORLD_SCALE;

    // weather (simulation or live-driven), eased

    let weatherKind = s.weather;
    if (s.weatherMode === 'live' && s.live) {
      const p = nearestLive(s.live.points, env.altitude);
      weatherKind = codeToWeather(p.weatherCode, p.windSpeed);
    }
    lerpWeather(env.weather, weatherKind, 1 - Math.exp(-dt * 0.7));
    const w = env.weather;

    // sun

    const doy = s.weatherMode === 'live' ? dayOfYear(new Date()) : SEASON_DOY[profile.id] ?? 172;
    const hour = s.weatherMode === 'live' && s.live ? liveSolarHour(s.live.observedAt, hf.center[1]) : s.hour;
    const { dir, elevationDeg } = sunDirection(summitLat, doy, hour);
    env.sunDir.lerp(dir, k).normalize();
    env.sunElevationDeg += (elevationDeg - env.sunElevationDeg) * k;
    env.day = THREE.MathUtils.smoothstep(env.sunElevationDeg, -7, 6);
    const lowSun = 1 - THREE.MathUtils.smoothstep(env.sunElevationDeg, 2, 25);

    // sun colour: warm valleys → cold summit light, golden near the horizon, greyed by cloud
    tmp.copy(lowC).lerp(highC, env.alt01);
    tmp.lerp(WARM_HORIZON, lowSun * 0.55);
    tmp.lerp(OVERCAST, w.cloudCover * 0.5);
    env.sunColor.lerp(tmp, k);

    // sky: deeper blue with altitude (thinner atmosphere), grey with clouds
    tmp.copy(skyHigh).lerp(DEEP_SKY, env.alt01 * 0.45);
    tmp.lerp(OVERCAST, w.cloudCover * 0.55).multiplyScalar(0.25 + 0.75 * env.day);
    env.skyZenith.lerp(tmp, k);
    tmp2.copy(skyLow).lerp(HAZE, 0.08 + w.fog * 0.5);
    tmp2.lerp(WARM_HORIZON, lowSun * 0.3 * env.day);
    tmp2.lerp(OVERCAST, w.cloudCover * 0.6);
    tmp2.multiplyScalar(0.12 + 0.88 * env.day);
    env.skyHorizon.lerp(tmp2, k);

    // fog: visibility-driven; air is clearer higher up; above the cloud deck the fog thins
    const aboveDeck = THREE.MathUtils.smoothstep(env.cameraAltitude, profile.cloudDeck, profile.cloudDeck + 900);
    const visKm = Math.max(0.6, THREE.MathUtils.lerp(60, w.visibilityKm, Math.min(1, w.fog * 1.2 + w.precipitation * 0.5)) * (1 + aboveDeck * 2));
    const targetDensity = 1.6 / (visKm * 10) * (1 - env.alt01 * 0.35) + 0.0012;
    env.fogDensity += (targetDensity - env.fogDensity) * k;
    env.fogColor.copy(env.skyHorizon).lerp(env.skyZenith, 0.25 * (1 - w.fog)).lerp(tmp3.copy(FOG_GREY).multiplyScalar(0.15 + 0.85 * env.day), w.fog * 0.6 + w.cloudCover * 0.15);
    const fog = scene.fog as THREE.FogExp2 | null;
    if (fog) {
      fog.color.copy(env.fogColor);
      fog.density = env.fogDensity;
    }

    // wind: simulated (profile climate model) or live
    if (s.weatherMode === 'live' && s.live) {
      const p = nearestLive(s.live.points, env.altitude);
      env.windKmh += (p.windSpeed - env.windKmh) * k;
      const a = ((p.windDirection + 180) * Math.PI) / 180; // meteorological "from" → "towards"
      env.windDir.set(Math.sin(a), -Math.cos(a));
    } else {
      const c = profile.climate;
      const target = Math.max(0, (c.baseWindKmh + (c.windGainPerKm * (env.altitude - c.refAltitude)) / 1000) * w.wind);
      env.windKmh += (target - env.windKmh) * k;
      env.windDir.set(1, 0.18).normalize(); // prevailing westerlies (blowing east)
    }

    // lightning
    if (w.storm > 0.3 && Math.random() < dt * 0.25 * w.storm) flashT.current = 0.35;
    flashT.current = Math.max(0, flashT.current - dt);
    env.flash = flashT.current > 0 ? (Math.sin(flashT.current * 60) > 0 ? 0.6 : 0.1) * (flashT.current / 0.35) : 0;

    // lights

    const L = sun.current;
    const isMoon = env.day < 0.5;
    const intensity = isMoon ? 0.35 * (1 - w.cloudCover * 0.8) : 3.8 * env.day * w.sun;
    L.intensity += (intensity - L.intensity) * k;
    L.color.copy(isMoon ? MOON : env.sunColor);
    const lightDir = isMoon ? tmpV.set(-env.sunDir.x, Math.abs(env.sunDir.y) + 0.35, -env.sunDir.z).normalize() : env.sunDir;
    // shadow camera follows the area the camera looks at
    const ctrlTarget = (state.controls as any)?.target as THREE.Vector3 | undefined;
    const focus = ctrlTarget ?? tmpV2.set(0, 0, 0);
    shadowTarget.position.copy(focus);
    L.target = shadowTarget;
    L.position.copy(focus).addScaledVector(lightDir, 160);
    const moved = lastShadow.current.pos.distanceTo(focus) > 3 || lastShadow.current.dir.angleTo(lightDir) > 0.004;
    if (moved) {
      lastShadow.current.pos.copy(focus);
      lastShadow.current.dir.copy(lightDir);
      L.updateMatrixWorld();
      shadowTarget.updateMatrixWorld();
      gl.shadowMap.needsUpdate = true;
    }

    const H = hemi.current;
    H.color.copy(env.skyZenith).lerp(env.skyHorizon, 0.72);
    H.groundColor.copy(groundC).multiplyScalar(0.4).lerp(SNOW_BOUNCE, env.alt01 * 0.6);
    H.intensity = (0.32 + 0.72 * env.day + w.cloudCover * 0.5 * env.day) * (1 + env.flash * 4) + 0.05;

    gl.toneMappingExposure = profile.light.exposure * (0.85 + 0.25 * env.day) * (1 - w.fog * 0.1);

    // terrain shader uniforms

    uniforms.uTime.value = env.time;
    uniforms.uFreshSnow.value += (w.freshSnow - uniforms.uFreshSnow.value) * (1 - Math.exp(-dt * 0.35));
    uniforms.uWetness.value = w.cloudCover * 0.2 * (1 - env.alt01);
    const morning = 1 - THREE.MathUtils.smoothstep(hour, 8, 12) * 0.6;
    uniforms.uMist.value += (Math.min(0.9, 0.35 * morning + w.fog * 0.55 + w.cloudCover * 0.15) - uniforms.uMist.value) * k;
    (uniforms.uMistColor.value as THREE.Color).copy(env.fogColor).lerp(WHITE, 0.25 * env.day);
  }, -1);

  return (
    <>
      <directionalLight
        ref={sun}
        castShadow
        intensity={3}
        shadow-mapSize-width={quality === 'high' ? 2048 : 1024}
        shadow-mapSize-height={quality === 'high' ? 2048 : 1024}
        shadow-camera-left={-70}
        shadow-camera-right={70}
        shadow-camera-top={70}
        shadow-camera-bottom={-70}
        shadow-camera-near={1}
        shadow-camera-far={400}
        shadow-bias={-0.0004}
        shadow-normalBias={0.06}
      />
      <hemisphereLight ref={hemi} intensity={0.8} />
    </>
  );
}

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

function nearestLive<T extends { elevation: number }>(pts: T[], alt: number): T {
  return pts.reduce((a, b) => (Math.abs(b.elevation - alt) < Math.abs(a.elevation - alt) ? b : a));
}

function dayOfYear(d: Date) {
  return Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000);
}

/** Local mean solar time from a UTC timestamp and longitude. */
function liveSolarHour(isoUtc: string, lon: number) {
  const d = new Date(isoUtc);
  const h = d.getUTCHours() + d.getUTCMinutes() / 60 + lon / 15;
  return ((h % 24) + 24) % 24;
}

export { nearestLive, liveSolarHour };
