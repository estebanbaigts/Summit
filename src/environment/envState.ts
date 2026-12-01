import * as THREE from 'three';
import type { EnvironmentProfile, WeatherKind } from '../data/types';
import { WEATHER, type WeatherVisual } from '../weather/presets';

/**
 * Mutable per-frame environment state (single source of truth for every 3D system).
 * Updated once per frame by <EnvironmentController/>, read by sky, clouds, particles,
 * terrain uniforms and audio. Kept outside React to avoid re-renders at 60 fps.
 */
export const env = {
  altitude: 0, // m, the explorer's altitude (route cursor), smoothed
  alt01: 0, // 0 = lowest terrain, 1 = summit
  cameraAltitude: 0,
  weather: { ...WEATHER.clear } as WeatherVisual,
  sunDir: new THREE.Vector3(0.4, 0.6, 0.2).normalize(),
  sunElevationDeg: 30,
  day: 1, // 0 = night, 1 = full day
  sunColor: new THREE.Color('#fff'),
  skyZenith: new THREE.Color('#2a5590'),
  skyHorizon: new THREE.Color('#9ab8d8'),
  fogColor: new THREE.Color('#9ab8d8'),
  fogDensity: 0.003,
  windKmh: 20,
  windDir: new THREE.Vector2(1, 0), // direction the wind blows TOWARDS (world xz)
  flash: 0, // lightning
  time: 0,
};

export function lerpWeather(cur: WeatherVisual, target: WeatherKind, k: number) {
  const t = WEATHER[target];
  (Object.keys(t) as (keyof WeatherVisual)[]).forEach((key) => {
    cur[key] += (t[key] - cur[key]) * k;
  });
}

/** Climbing-season day of year used by the simulated sun (northern/southern summer etc.). */
export const SEASON_DOY: Record<string, number> = {
  everest: 135, k2: 196, aconcagua: 15, denali: 160, kilimanjaro: 30, montblanc: 200,
  matterhorn: 200, fuji: 210, elbrus: 200, vinson: 355, toubkal: 200, cook: 15,
};

/** Approximate solar position (declination + hour angle). Returns world direction to the sun. */
export function sunDirection(latDeg: number, doy: number, hour: number, out = new THREE.Vector3()) {
  const rad = Math.PI / 180;
  const decl = 23.44 * Math.sin((2 * Math.PI * (284 + doy)) / 365) * rad;
  const H = (hour - 12) * 15 * rad;
  const lat = latDeg * rad;
  const sinEl = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H);
  const el = Math.asin(THREE.MathUtils.clamp(sinEl, -1, 1));
  // azimuth from north, clockwise
  const az = Math.atan2(-Math.sin(H), Math.tan(decl) * Math.cos(lat) - Math.sin(lat) * Math.cos(H));
  const azN = (az + 2 * Math.PI) % (2 * Math.PI);
  // world: +x east, -z north
  out.set(Math.sin(azN) * Math.cos(el), Math.sin(el), -Math.cos(azN) * Math.cos(el));
  return { dir: out, elevationDeg: el / rad };
}

/** SIMULATED readouts: a simple lapse-rate climate model, clearly labelled in the UI. */
export function simulatedReadout(p: EnvironmentProfile, altitude: number, weather: WeatherKind, hour: number) {
  const w = WEATHER[weather];
  const c = p.climate;
  const diurnal = -4 * Math.cos(((hour - 15) / 24) * Math.PI * 2); // warmest mid-afternoon
  const temp = c.refTempC - (c.lapseRate * (altitude - c.refAltitude)) / 1000 + w.tempOffset + diurnal;
  const wind = Math.max(0, (c.baseWindKmh + (c.windGainPerKm * (altitude - c.refAltitude)) / 1000) * w.wind);
  // indicative wind chill (Environment Canada formula, valid for T ≤ 10 °C, V ≥ 4.8 km/h)
  const feels = temp <= 10 && wind >= 4.8 ? 13.12 + 0.6215 * temp - 11.37 * wind ** 0.16 + 0.3965 * temp * wind ** 0.16 : temp;
  // standard-atmosphere pressure ratio (barometric formula)
  const pressure = Math.pow(1 - (2.25577e-5 * altitude), 5.25588);
  return { temp, wind, feels, visibilityKm: w.visibilityKm, oxygen: pressure };
}

/** Oxygen availability relative to sea level (barometric formula, standard atmosphere). */
export const oxygenRatio = (altitude: number) => Math.pow(1 - 2.25577e-5 * altitude, 5.25588);
