/**
 * Global UI state (Zustand): current view, selected mountain, ascent progress, camera
 * mode, weather source and quality tier. 3D systems read it with getState() inside their
 * frame loops, so updating it never re-renders the canvas.
 */
import { create } from 'zustand';
import type { WeatherKind } from '../data/types';
import type { LiveWeather } from '../weather/liveWeather';

export type View = 'globe' | 'mountains' | 'expeditions' | 'about' | 'mountain';
export type CamMode = 'overview' | 'ascent' | 'free' | 'focus';
export type WeatherMode = 'simulation' | 'live';

interface State {
  view: View;
  mountainId: string | null;
  /** Globe → mountain cinematic in progress. */
  diving: string | null;
  hoveredMarker: string | null;

  // mountain exploration
  progress: number; // 0..1 along the route
  camMode: CamMode;
  selectedWaypoint: string | null;
  playing: boolean;
  uiHidden: boolean;
  weatherMode: WeatherMode;
  weather: WeatherKind;
  hour: number; // simulated local solar time, 0..24
  live: LiveWeather | null;
  liveStatus: 'idle' | 'loading' | 'ok' | 'error';
  liveError: string | null;
  sound: boolean;
  loading: { label: string; progress: number } | null;
  quality: 'high' | 'low';
  routeReady: boolean;
  toast: { title: string; sub: string; key: number } | null;

  go(view: View, mountainId?: string | null): void;
  set(p: Partial<State>): void;
}

const isLow =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 820 || (navigator.hardwareConcurrency ?? 8) <= 4);

export const useStore = create<State>((set) => ({
  view: 'globe',
  mountainId: null,
  diving: null,
  hoveredMarker: null,
  progress: 0,
  camMode: 'overview',
  selectedWaypoint: null,
  playing: false,
  uiHidden: false,
  weatherMode: 'simulation',
  weather: 'clear',
  hour: 9.5,
  live: null,
  liveStatus: 'idle',
  liveError: null,
  sound: false,
  loading: null,
  quality: isLow ? 'low' : 'high',
  routeReady: false,
  toast: null,

  go(view, mountainId = null) {
    set((s) => ({
      view,
      mountainId: view === 'mountain' ? mountainId : s.mountainId,
      diving: null,
      ...(view === 'mountain'
        ? { progress: 0, routeReady: false, toast: null, uiHidden: false, camMode: 'overview' as CamMode, selectedWaypoint: null, playing: false, live: null, liveStatus: 'idle' as const, weatherMode: 'simulation' as WeatherMode }
        : {}),
    }));
    const hash = view === 'mountain' && mountainId ? `#/mountain/${mountainId}` : view === 'globe' ? '#/' : `#/${view}`;
    if (location.hash !== hash) history.pushState(null, '', hash);
  },
  set: (p) => set(p),
}));

/** Hash routing: #/, #/mountains, #/expeditions, #/about, #/mountain/:id */
export function parseHash(): { view: View; id: string | null } {
  const h = location.hash.replace(/^#\/?/, '');
  const [a, b] = h.split('/');
  if (a === 'mountain' && b) return { view: 'mountain', id: b };
  if (a === 'mountains' || a === 'expeditions' || a === 'about') return { view: a, id: null };
  return { view: 'globe', id: null };
}
