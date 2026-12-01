import type { WeatherKind } from '../data/types';

/**
 * LIVE WEATHER: Open-Meteo forecast API (no key, CORS-enabled).
 * https://open-meteo.com: values are numerical-model "current conditions" for the
 * requested coordinates; the API applies a lapse-rate correction to the requested
 * elevation. They are NOT on-site observations, and the UI says so.
 */
export interface LivePoint {
  label: string;
  lat: number;
  lon: number;
  elevation: number;
  temperature: number;
  windSpeed: number;
  windDirection: number;
  gusts: number;
  weatherCode: number;
  cloudCover: number;
  visibility: number | null; // metres
  isDay: boolean;
}

export interface LiveWeather {
  provider: 'Open-Meteo';
  fetchedAt: string; // ISO
  observedAt: string; // model time (UTC)
  points: LivePoint[];
}

export async function fetchLiveWeather(points: { label: string; lat: number; lon: number; elevation: number }[]): Promise<LiveWeather> {
  const q = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(4)).join(','),
    longitude: points.map((p) => p.lon.toFixed(4)).join(','),
    elevation: points.map((p) => Math.round(p.elevation)).join(','),
    current: 'temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,cloud_cover,visibility,is_day',
    wind_speed_unit: 'kmh',
    timezone: 'GMT',
  });
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: ctl.signal });
    if (!r.ok) throw new Error(`Open-Meteo responded ${r.status}`);
    const j = await r.json();
    const arr = Array.isArray(j) ? j : [j];
    const pts: LivePoint[] = arr.map((d: any, i: number) => ({
      label: points[i].label,
      lat: points[i].lat,
      lon: points[i].lon,
      elevation: points[i].elevation,
      temperature: d.current.temperature_2m,
      windSpeed: d.current.wind_speed_10m,
      windDirection: d.current.wind_direction_10m,
      gusts: d.current.wind_gusts_10m,
      weatherCode: d.current.weather_code,
      cloudCover: d.current.cloud_cover,
      visibility: d.current.visibility ?? null,
      isDay: !!d.current.is_day,
    }));
    return { provider: 'Open-Meteo', fetchedAt: new Date().toISOString(), observedAt: arr[0].current.time + 'Z', points: pts };
  } finally {
    clearTimeout(to);
  }
}

/** WMO weather code + wind → the closest SUMMIT visual state. */
export function codeToWeather(code: number, wind: number): WeatherKind {
  if (code >= 95) return 'storm';
  const snowy = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const wet = (code >= 51 && code <= 67) || (code >= 80 && code <= 82);
  if ((snowy || wet) && wind > 45) return 'blizzard';
  if (snowy || wet) return 'snow';
  if (code === 45 || code === 48) return 'fog';
  if (wind > 50) return 'wind';
  if (code >= 2) return 'cloudy';
  return 'clear';
}

export function describeCode(code: number) {
  const map: Record<number, string> = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Rime fog',
    51: 'Light drizzle', 53: 'Drizzle', 55: 'Dense drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
    61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
    71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Rain showers', 81: 'Rain showers',
    82: 'Violent showers', 85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm, hail', 99: 'Thunderstorm, hail',
  };
  return map[code] ?? `WMO code ${code}`;
}
