import type { WeatherKind } from '../data/types';

/** Visual parameters of each weather state. The scene eases between them continuously. */
export interface WeatherVisual {
  cloudCover: number; // 0..1 cloud deck density
  fog: number; // 0..1 extra distance fog
  precipitation: number; // 0..1 snowfall intensity
  wind: number; // multiplier on the simulated wind
  sun: number; // direct light multiplier
  storm: number; // lightning probability
  freshSnow: number; // terrain snow cover boost
  tempOffset: number; // °C (simulation only)
  visibilityKm: number; // indicative visibility (simulation only)
}

export const WEATHER: Record<WeatherKind, WeatherVisual> = {
  clear: { cloudCover: 0.12, fog: 0, precipitation: 0, wind: 0.7, sun: 1, storm: 0, freshSnow: 0, tempOffset: 2, visibilityKm: 60 },
  cloudy: { cloudCover: 0.85, fog: 0.15, precipitation: 0, wind: 1, sun: 0.55, storm: 0, freshSnow: 0.1, tempOffset: 0, visibilityKm: 25 },
  fog: { cloudCover: 0.6, fog: 0.85, precipitation: 0, wind: 0.5, sun: 0.35, storm: 0, freshSnow: 0.1, tempOffset: -1, visibilityKm: 0.4 },
  snow: { cloudCover: 0.95, fog: 0.45, precipitation: 0.6, wind: 1.1, sun: 0.3, storm: 0, freshSnow: 0.7, tempOffset: -4, visibilityKm: 2 },
  wind: { cloudCover: 0.25, fog: 0.05, precipitation: 0.02, wind: 2.2, sun: 0.95, storm: 0, freshSnow: 0.05, tempOffset: -3, visibilityKm: 30 },
  blizzard: { cloudCover: 1, fog: 0.75, precipitation: 1, wind: 2.8, sun: 0.2, storm: 0, freshSnow: 1, tempOffset: -9, visibilityKm: 0.15 },
  storm: { cloudCover: 1, fog: 0.4, precipitation: 0.5, wind: 1.8, sun: 0.18, storm: 1, freshSnow: 0.5, tempOffset: -5, visibilityKm: 3 },
};

export const WEATHER_LABEL: Record<WeatherKind, string> = {
  clear: 'Clear',
  cloudy: 'Overcast',
  fog: 'Fog',
  snow: 'Snowfall',
  wind: 'High wind',
  blizzard: 'Blizzard',
  storm: 'Thunderstorm',
};

export const WEATHER_ICON: Record<WeatherKind, string> = {
  clear: '○',
  cloudy: '◐',
  fog: '≋',
  snow: '❄',
  wind: '≈',
  blizzard: '✱',
  storm: 'ϟ',
};
