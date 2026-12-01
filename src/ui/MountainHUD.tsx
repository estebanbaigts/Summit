/**
 * Exploration interface shown over a mountain scene:
 *   top: name, countries, altitude
 *   left: vertical ascent rail (stages + draggable altitude cursor) and environment zones
 *   right: environmental readouts, simulated / live weather, solar time
 *   bottom: elevation profile scrubber and camera controls
 * Also drives ascent playback, keyboard shortcuts and stage-reached toasts.
 */
import gsap from 'gsap';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getMountain } from '../data/mountains/catalog';
import { loadProfile } from '../data/registry';
import type { EnvironmentProfile, Provenance } from '../data/types';
import { env, oxygenRatio, simulatedReadout } from '../environment/envState';
import type { BuiltRoute } from '../route/buildRoute';
import { sceneBridge } from '../scenes/mountain/sceneBridge';
import { useStore } from '../store/useStore';
import { describeCode, fetchLiveWeather, type LivePoint } from '../weather/liveWeather';
import { WEATHER_ICON, WEATHER_LABEL } from '../weather/presets';
import { fmt } from './GlobeHUD';

export const Tag = ({ p, children }: { p: Provenance; children?: React.ReactNode }) => (
  <span className={`tag tag--${p}`} title={PROV_HELP[p]}>{children ?? p}</span>
);
export const PROV_HELP: Record<Provenance, string> = {
  documented: 'Published value with a cited source',
  approximate: 'Position estimated: documented altitude matched on the elevation model',
  computed: 'Derived by SUMMIT from the elevation model or a physical formula',
  simulated: 'Fictional value produced by the weather simulation, not a measurement',
  live: 'Real-time numerical-model data from Open-Meteo, with date and location',
};

const ASCENT_SECONDS = 150;

export default function MountainHUD({ id }: { id: string }) {
  const facts = getMountain(id)!;
  const [profile, setProfile] = useState<EnvironmentProfile | null>(null);
  const routeReady = useStore((s) => s.routeReady);
  const route = routeReady ? sceneBridge.route : null;
  const uiHidden = useStore((s) => s.uiHidden);
  const camMode = useStore((s) => s.camMode);
  const playing = useStore((s) => s.playing);
  const selected = useStore((s) => s.selectedWaypoint);
  const loading = useStore((s) => s.loading);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadProfile(id).then(setProfile);
  }, [id]);

  // entrance choreography
  useLayoutEffect(() => {
    if (!profile) return;
    const ctx = gsap.context(() => {
      gsap.from('.hud-top > *', { y: -16, opacity: 0, stagger: 0.08, duration: 1.2, delay: 2.2, ease: 'power3.out' });
      gsap.from('.rail', { x: -30, opacity: 0, duration: 1.2, delay: 2.6, ease: 'power3.out' });
      gsap.from('.readouts', { x: 30, opacity: 0, duration: 1.2, delay: 2.7, ease: 'power3.out' });
      gsap.from('.dock', { y: 30, opacity: 0, duration: 1.2, delay: 2.9, ease: 'power3.out' });
    }, root);
    return () => ctx.revert();
  }, [profile]);

  // ascent playback with stage validation pauses
  useEffect(() => {
    if (!playing || !route) return;
    let raf = 0, last = performance.now(), hold = 0;
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      const s = useStore.getState();
      if (hold > 0) hold -= dt;
      else {
        const p0 = s.progress;
        const p1 = Math.min(1, p0 + dt / ASCENT_SECONDS);
        const crossed = route.waypoints.find((w) => w.t > p0 + 1e-6 && w.t <= p1);
        if (crossed) {
          s.set({ progress: crossed.t, toast: { title: crossed.name, sub: `${fmt(crossed.altitude)} m · stage reached`, key: Date.now() } });
          hold = 1.6;
        } else s.set({ progress: p1 });
        if (p1 >= 1) {
          s.set({ playing: false });
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, route]);

  // wheel = vertical progression while in ascent mode
  useEffect(() => {
    const on = (e: WheelEvent) => {
      const s = useStore.getState();
      if (s.camMode !== 'ascent' || !route || !(e.target as HTMLElement).closest('canvas')) return;
      s.set({ progress: Math.min(1, Math.max(0, s.progress + e.deltaY * 0.00012)), playing: false });
    };
    window.addEventListener('wheel', on, { passive: true });
    return () => window.removeEventListener('wheel', on);
  }, [route]);

  // keyboard
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const s = useStore.getState();
      if (e.key === 'h' || e.key === 'H') s.set({ uiHidden: !s.uiHidden });
      if (e.key === ' ' && route) {
        e.preventDefault();
        s.set({ playing: !s.playing, camMode: 'ascent', selectedWaypoint: null });
      }
      if (e.key === 'Escape') s.set({ camMode: 'overview', selectedWaypoint: null, playing: false });
      if (route && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) stepStage(route, e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [route]);

  if (!profile) return null;

  return (
    <div ref={root} className={`hud ${uiHidden ? 'is-hidden' : ''}`}>
      <header className="hud-top">
        <div className="meta">{facts.countries.join(' / ')} · {facts.range}</div>
        <h1>{facts.name}</h1>
        <div className="meta">{fmt(facts.elevation)} m · {facts.massif}</div>
      </header>

      <div className="hud-tools">
        <SoundButton />
        <button className="icon-btn" title="Hide interface (H)" aria-label="Hide interface" onClick={() => useStore.getState().set({ uiHidden: true })}>◫</button>
        <button className="icon-btn" title="Back to the globe" aria-label="Back to the globe" onClick={() => useStore.getState().go('globe')}>✕</button>
      </div>

      <Rail profile={profile} route={route} />
      <Readouts profile={profile} route={route} />
      {route && selected && <WaypointCard route={route} id={selected} />}
      <Toast />
      <Dock route={route} camMode={camMode} playing={playing} />
      {loading && <SceneLoader label={loading.label} progress={loading.progress} />}
    </div>
  );
}

function stepStage(route: BuiltRoute, dir: 1 | -1) {
  const s = useStore.getState();
  const list = route.waypoints;
  const cur = s.progress;
  const next = dir > 0 ? list.find((w) => w.t > cur + 1e-4) : [...list].reverse().find((w) => w.t < cur - 1e-4);
  if (!next) return;
  s.set({ playing: false, selectedWaypoint: null, camMode: s.camMode === 'free' ? 'free' : 'ascent' });
  const o = { p: cur };
  gsap.to(o, { p: next.t, duration: 2.4, ease: 'power2.inOut', onUpdate: () => useStore.getState().set({ progress: o.p }), onComplete: () => useStore.getState().set({ toast: { title: next.name, sub: `${fmt(next.altitude)} m · stage reached`, key: Date.now() } }) });
}

/** Smoothed altitude readout shared by rail + readouts (10 Hz, reads the env state). */
function useAltitude() {
  const [a, setA] = useState(env.altitude);
  useEffect(() => {
    const t = setInterval(() => setA(env.altitude), 100);
    return () => clearInterval(t);
  }, []);
  return a;
}

function currentBand(p: EnvironmentProfile, alt: number) {
  let b = p.bands[0];
  for (const x of p.bands) if (alt >= x.from - 60) b = x;
  return b;
}

// LEFT: vertical progression rail

function Rail({ profile, route }: { profile: EnvironmentProfile; route: BuiltRoute | null }) {
  const progress = useStore((s) => s.progress);
  const selected = useStore((s) => s.selectedWaypoint);
  const alt = useAltitude();
  const track = useRef<HTMLDivElement>(null);
  const lo = route ? Math.floor(route.alt[0] / 100) * 100 - 100 : 0;
  const hi = route ? route.waypoints[route.waypoints.length - 1].altitude + 60 : 1;
  const y = (a: number) => 1 - (a - lo) / (hi - lo);

  const drag = useCallback(
    (clientY: number) => {
      if (!route || !track.current) return;
      const r = track.current.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, 1 - (clientY - r.top) / r.height));
      const a = lo + f * (hi - lo);
      const s = useStore.getState();
      s.set({ progress: route.tForAltitude(a), playing: false, selectedWaypoint: null, camMode: s.camMode === 'free' ? 'free' : 'ascent' });
    },
    [route, lo, hi],
  );

  const band = currentBand(profile, alt);
  const routeAlt = route ? route.altitudeAt(progress) : alt;
  // label layout: altitude-true positions, relaxed so labels never overlap
  const labelY = useMemo(() => {
    if (!route) return {} as Record<string, number>;
    const GAP = 0.052;
    const items = route.waypoints.map((w) => ({ id: w.id, y: y(w.altitude) })).sort((a, b) => b.y - a.y);
    for (let i = 1; i < items.length; i++) items[i].y = Math.min(items[i].y, items[i - 1].y - GAP);
    const over = Math.min(0, items[items.length - 1]?.y ?? 0);
    if (over < 0) {
      // compress from the top while keeping the order
      for (let i = items.length - 1; i >= 0; i--) {
        const lim = i === items.length - 1 ? 0 : items[i + 1].y + GAP;
        items[i].y = Math.max(items[i].y, lim);
      }
    }
    return Object.fromEntries(items.map((it) => [it.id, it.y]));
  }, [route, lo, hi]);

  return (
    <aside className={`rail glass ${route ? '' : 'rail--compact'}`} aria-label="Ascent progression">
      <div className="rail__head">
        <span className="eyebrow">{route ? 'Ascent' : 'Environment zones'}</span>
        {route && <span className="mono" style={{ fontSize: 11, color: 'var(--text-2)' }}>{Math.round(progress * 100)}%</span>}
      </div>
      {route ? (
        <>
          <div className="eyebrow" style={{ fontSize: 9, marginBottom: 6 }}>{route.def.name} · {route.def.side}</div>
          <div
            className="rail__track"
            ref={track}
            role="slider"
            aria-label="Altitude cursor"
            aria-valuemin={lo}
            aria-valuemax={hi}
            aria-valuenow={Math.round(routeAlt)}
            tabIndex={0}
            onPointerDown={(e) => {
              (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
              drag(e.clientY);
            }}
            onPointerMove={(e) => e.buttons && drag(e.clientY)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') stepStage(route, 1);
              if (e.key === 'ArrowDown') stepStage(route, -1);
            }}
          >
            <div className="rail__line" />
            <div className="rail__fill" style={{ height: `${(1 - y(routeAlt)) * 100}%` }} />
            {route.waypoints.map((w) => (
              <button
                key={w.id}
                className={`rail__stop ${progress >= w.t - 1e-4 ? 'is-passed' : ''} ${selected === w.id ? 'is-selected' : ''}`}
                style={{ top: `${(labelY[w.id] ?? y(w.altitude)) * 100}%` }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => useStore.getState().set({ selectedWaypoint: w.id, camMode: 'focus', playing: false })}
              >
                <i>{progress >= w.t - 1e-4 ? '✓' : ''}</i>
                <span>{w.name}</span>
                <em>{fmt(w.altitude)}</em>
              </button>
            ))}
            <div className="rail__cursor" style={{ top: `${y(routeAlt) * 100}%` }} />
          </div>
        </>
      ) : (
        <p className="note">Route integration for this summit is planned for a next phase. Documented routes: {getMountainRoutes(profile.id)}. Explore the terrain and its environment zones freely.</p>
      )}
      <div className="rail__bands">
        {[...profile.bands].reverse().map((b) => (
          <div key={b.name} className={`band-row ${b === band ? 'is-current' : ''}`} title={b.description}>
            <i style={{ background: b.color }} />
            {b.name}
            <em>{fmt(b.from)}+</em>
          </div>
        ))}
      </div>
    </aside>
  );
}
const getMountainRoutes = (id: string) => getMountain(id)?.routes.map((r) => r.name).join(', ');

// RIGHT: environmental readouts

function Readouts({ profile, route }: { profile: EnvironmentProfile; route: BuiltRoute | null }) {
  const id = profile.id;
  const facts = getMountain(id)!;
  const weatherMode = useStore((s) => s.weatherMode);
  const weather = useStore((s) => s.weather);
  const hour = useStore((s) => s.hour);
  const live = useStore((s) => s.live);
  const liveStatus = useStore((s) => s.liveStatus);
  const liveError = useStore((s) => s.liveError);
  const alt = useAltitude();
  const band = currentBand(profile, alt);
  const sim = simulatedReadout(profile, alt, weather, hour);
  const o2 = oxygenRatio(alt);

  const fetchLive = async () => {
    const s = useStore.getState();
    s.set({ weatherMode: 'live', liveStatus: 'loading', liveError: null });
    try {
      const hf = sceneBridge.hf;
      let pts: { label: string; lat: number; lon: number; elevation: number }[];
      if (route && hf) {
        pts = route.waypoints.map((w) => {
          const [lat, lon] = w.position.kind === 'documented' ? [w.position.lat, w.position.lon] : hf.worldToLatLon(w.pos.x, w.pos.z);
          return { label: w.name, lat, lon, elevation: w.altitude };
        });
      } else {
        const lo = hf ? hf.min : facts.elevation - 2000;
        pts = [0, 0.33, 0.66, 1].map((f) => ({ label: f === 1 ? 'Summit' : `Summit coordinates, ${fmt(Math.round(lo + (facts.elevation - lo) * f))} m`, lat: facts.summit.lat, lon: facts.summit.lon, elevation: lo + (facts.elevation - lo) * f }));
      }
      const data = await fetchLiveWeather(pts);
      useStore.getState().set({ live: data, liveStatus: 'ok' });
    } catch (e) {
      useStore.getState().set({ liveStatus: 'error', liveError: (e as Error).message || 'Network error', weatherMode: 'simulation' });
    }
  };

  const lp: LivePoint | null = weatherMode === 'live' && live ? live.points.reduce((a, b) => (Math.abs(b.elevation - alt) < Math.abs(a.elevation - alt) ? b : a)) : null;
  const isLive = !!lp;
  const [open, setOpen] = useState(false);
  const t = isLive && lp ? lp.temperature : sim.temp;
  const wnd = isLive && lp ? lp.windSpeed : sim.wind;

  return (
    <aside className={`readouts glass ${open ? 'is-open' : ''}`} aria-label="Environmental conditions">
      <button className="readouts__toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="mono">{fmt(Math.round(alt))} m · {t.toFixed(0)}°C · {Math.round(wnd)} km/h</span>
        <span className={`tag tag--${isLive ? 'live' : 'simulated'}`}>{isLive ? 'Live' : 'Sim'}</span>
        <span>{open ? '▴' : '▾'}</span>
      </button>
      <div className="readouts__body">
      <div>
        <div className="eyebrow">Current altitude</div>
        <div className="alt-big">{fmt(Math.round(alt))}<small>m</small></div>
        <div className="zone">{band.name}</div>
        <div className="note hide-sm" style={{ marginTop: 4 }}>{band.description}</div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <Tag p="computed">{route ? 'Route altitude · calibrated DEM' : 'Camera altitude (free exploration)'}</Tag>
        </div>
      </div>

      <div className="seg" role="tablist" aria-label="Weather source">
        <button className={weatherMode === 'simulation' ? 'is-on' : ''} onClick={() => useStore.getState().set({ weatherMode: 'simulation' })}>Simulation</button>
        <button className={weatherMode === 'live' ? 'is-on' : ''} onClick={fetchLive}>Live weather</button>
      </div>

      {isLive && lp && live ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Tag p="live">Live · Open-Meteo</Tag>
            <span className="mono" style={{ fontSize: 10, color: 'var(--text-3)' }}>Model time {live.observedAt.replace('T', ' ').slice(0, 16)} UTC</span>
          </div>
          <div className="kv">
            <div><span className="eyebrow">Temperature</span><b>{lp.temperature.toFixed(0)}°C</b></div>
            <div><span className="eyebrow">Wind</span><b>{Math.round(lp.windSpeed)} km/h</b></div>
            <div><span className="eyebrow">Gusts</span><b>{Math.round(lp.gusts)} km/h</b></div>
            <div><span className="eyebrow">Visibility</span><b>{lp.visibility != null ? `${(lp.visibility / 1000).toFixed(lp.visibility < 10000 ? 1 : 0)} km` : 'n/a'}</b></div>
            <div style={{ gridColumn: 'span 2' }}><span className="eyebrow">Conditions</span><b style={{ fontSize: 15 }}>{describeCode(lp.weatherCode)} · {lp.cloudCover}% cloud</b></div>
          </div>
          <p className="note">
            Model data for <b style={{ color: 'var(--text-2)' }}>{lp.label}</b> ({lp.lat.toFixed(3)}°, {lp.lon.toFixed(3)}°, adjusted to {fmt(Math.round(lp.elevation))} m). Numerical forecast, not an on-site observation. Scene time follows local solar time.
          </p>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Tag p="simulated">Simulated weather</Tag>
            {liveStatus === 'loading' && <span className="note">Contacting Open-Meteo…</span>}
          </div>
          <div className="kv">
            <div><span className="eyebrow">Temperature</span><b>{sim.temp.toFixed(0)}°C</b></div>
            <div><span className="eyebrow">Wind</span><b>{Math.round(sim.wind)} km/h</b></div>
            <div><span className="eyebrow">Feels like</span><b>{sim.feels.toFixed(0)}°C</b></div>
            <div><span className="eyebrow">Visibility</span><b>{sim.visibilityKm >= 1 ? `${sim.visibilityKm} km` : `${Math.round(sim.visibilityKm * 1000)} m`}</b></div>
          </div>
          <div className="wx-chips" role="group" aria-label="Simulated weather">
            {profile.weather.map((w) => (
              <button key={w} className={weather === w ? 'is-on' : ''} onClick={() => useStore.getState().set({ weather: w, weatherMode: 'simulation' })}>
                {WEATHER_ICON[w]} {WEATHER_LABEL[w]}
              </button>
            ))}
          </div>
          <label className="hide-sm">
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span className="eyebrow">Solar time</span>
              <span className="mono" style={{ fontSize: 11 }}>{String(Math.floor(hour)).padStart(2, '0')}:{String(Math.round((hour % 1) * 60)).padStart(2, '0')}</span>
            </div>
            <input className="range" type="range" min={0} max={24} step={0.05} value={hour} onChange={(e) => useStore.getState().set({ hour: +e.target.value })} />
          </label>
          {liveStatus === 'error' && <p className="note" style={{ color: 'var(--warn)' }}>Live weather unavailable ({liveError}). Showing simulation.</p>}
          <p className="note hide-sm">Simulation: a lapse-rate model ({profile.climate.lapseRate} °C/km) tuned to the climbing season. Fictional, not a forecast.</p>
        </>
      )}
      <div className="kv hide-sm">
        <div style={{ gridColumn: 'span 2' }}>
          <span className="eyebrow">Oxygen vs sea level</span>
          <b>{Math.round(o2 * 100)}%</b>
          <span className="note">Barometric formula, standard atmosphere</span>
        </div>
      </div>
      </div>
    </aside>
  );
}

// waypoint sheet

function WaypointCard({ route, id }: { route: BuiltRoute; id: string }) {
  const w = route.waypoints.find((x) => x.id === id);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) gsap.fromTo(ref.current, { opacity: 0, x: 20 }, { opacity: 1, x: 0, duration: 0.7, ease: 'power3.out' });
  }, [id]);
  if (!w) return null;
  const sources = [w.elevationSource, w.position.kind === 'documented' ? w.position.source : null].filter(Boolean) as { label: string; url: string }[];
  const uniq = sources.filter((s, i) => sources.findIndex((x) => x.url === s.url) === i);
  return (
    <section className="wp-card glass" ref={ref} aria-label={`${w.name} details`}>
      <button className="icon-btn close" aria-label="Close" onClick={() => useStore.getState().set({ selectedWaypoint: null })}>✕</button>
      <div className="eyebrow">{w.kind === 'basecamp' ? 'Base camp' : w.kind}</div>
      <h3>{w.name}</h3>
      <div className="alt">{fmt(w.altitude)} m</div>
      <div className="tags">
        <Tag p={w.altitudeProvenance}>Altitude · {w.altitudeProvenance}</Tag>
        <Tag p={w.positionProvenance}>Position · {w.positionProvenance}</Tag>
      </div>
      <p>{w.description}</p>
      <p><span className="eyebrow" style={{ display: 'block', marginBottom: 4 }}>Environment</span>{w.conditions}</p>
      {w.hazards && (
        <div className="hazards">{w.hazards.map((h) => <span key={h}>{h}</span>)}</div>
      )}
      <p className="note" style={{ marginTop: 12 }}>
        Sources: {uniq.map((s, i) => (<span key={s.url}>{i ? ' · ' : ''}<a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></span>))}
        {w.positionProvenance === 'approximate' && <><br />Position estimated where the calibrated elevation model reaches the documented altitude.</>}
      </p>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn" onClick={() => useStore.getState().set({ camMode: 'ascent', selectedWaypoint: null, progress: w.t })}>Continue ascent from here</button>
      </div>
    </section>
  );
}

function Toast() {
  const toast = useStore((s) => s.toast);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!toast || !ref.current) return;
    gsap.timeline()
      .fromTo(ref.current, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' })
      .to(ref.current, { opacity: 0, y: -10, duration: 0.6, delay: 1.6, ease: 'power2.in' });
  }, [toast?.key]);
  return (
    <div className="toast" ref={ref} style={{ opacity: 0 }} aria-live="polite">
      {toast && (
        <>
          <div className="eyebrow">✓ {toast.sub}</div>
          <h4>{toast.title}</h4>
        </>
      )}
    </div>
  );
}

// BOTTOM: profile scrubber + controls

function Dock({ route, camMode, playing }: { route: BuiltRoute | null; camMode: string; playing: boolean }) {
  const progress = useStore((s) => s.progress);
  return (
    <div className="dock glass">
      {route && <Profile route={route} progress={progress} />}
      <div className="dock__row">
        {route && (
          <>
            <button
              className="btn btn--solid"
              onClick={() => {
                const s = useStore.getState();
                s.set({ playing: !playing, camMode: 'ascent', selectedWaypoint: null, progress: s.progress >= 1 ? 0 : s.progress });
              }}
            >
              {playing ? '❚❚ Pause' : progress > 0 && progress < 1 ? '▶ Resume ascent' : '▶ Ascension mode'}
            </button>
            <button className="btn" onClick={() => stepStage(route, -1)} aria-label="Previous stage">←</button>
            <button className="btn" onClick={() => stepStage(route, 1)} aria-label="Next stage">Next stage →</button>
          </>
        )}
        <span className="dock__spacer" />
        <button className="btn" aria-pressed={camMode === 'free'} onClick={() => useStore.getState().set({ camMode: camMode === 'free' ? 'ascent' : 'free', playing: false, selectedWaypoint: null })}>
          Free camera
        </button>
        <button className="btn" onClick={() => useStore.getState().set({ camMode: 'overview', playing: false, selectedWaypoint: null })}>
          Back to mountain
        </button>
      </div>
      <div className="disclaimer">
        Visualisation for discovery only, not a navigation or safety tool. Terrain: real elevation data. Route line: computed on the terrain between documented points.
      </div>
    </div>
  );
}

function Profile({ route, progress }: { route: BuiltRoute; progress: number }) {
  const box = useRef<HTMLDivElement>(null);
  const W = 1000, H = 70;
  const { d, area, lo, hi } = useMemo(() => {
    const lo = Math.min(...Array.from(route.alt)) - 150;
    const hi = Math.max(...Array.from(route.alt)) + 100;
    const pts: string[] = [];
    const step = Math.max(1, Math.floor(route.n / 400));
    for (let i = 0; i < route.n; i += step) pts.push(`${((route.dist[i] / route.total) * W).toFixed(1)},${(H - ((route.alt[i] - lo) / (hi - lo)) * H).toFixed(1)}`);
    pts.push(`${W},${(H - ((route.alt[route.n - 1] - lo) / (hi - lo)) * H).toFixed(1)}`);
    return { d: `M${pts.join(' L')}`, area: `M0,${H} L${pts.join(' L')} L${W},${H} Z`, lo, hi };
  }, [route]);
  const set = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const s = useStore.getState();
    s.set({ progress: t, playing: false, selectedWaypoint: null, camMode: s.camMode === 'free' ? 'free' : 'ascent' });
  };
  const a = route.altitudeAt(progress);
  const x = progress * W;
  return (
    <div
      className="profile"
      ref={box}
      role="slider"
      aria-label="Position along the route"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        set(e.clientX);
      }}
      onPointerMove={(e) => e.buttons && set(e.clientX)}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="pf" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#9fd3ff" stopOpacity="0.35" />
            <stop offset="1" stopColor="#9fd3ff" stopOpacity="0" />
          </linearGradient>
          <clipPath id="done"><rect x="0" y="-10" width={Math.max(0, x)} height={H + 20} /></clipPath>
        </defs>
        <path d={area} fill="rgba(255,255,255,0.04)" />
        <path d={d} fill="none" stroke="rgba(220,235,250,0.3)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <g clipPath="url(#done)">
          <path d={area} fill="url(#pf)" />
          <path d={d} fill="none" stroke="#e9f6ff" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </g>
        {route.waypoints.map((w) => (
          <line key={w.id} x1={w.t * W} x2={w.t * W} y1={H - ((w.altitude - lo) / (hi - lo)) * H} y2={H} stroke={progress >= w.t ? '#cfeaff' : 'rgba(220,235,250,0.25)'} strokeWidth="1" vectorEffect="non-scaling-stroke" strokeDasharray="2 2" />
        ))}
        <line x1={x} x2={x} y1={0} y2={H} stroke="#fff" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="profile__readout" style={{ left: `clamp(70px, ${progress * 100}%, calc(100% - 70px))` }}>
        {fmt(Math.round(a))} m · {(progress * route.totalMeters / 1000).toFixed(1)} km
      </div>
    </div>
  );
}

function SoundButton() {
  const sound = useStore((s) => s.sound);
  return (
    <button className="icon-btn" aria-pressed={sound} title="Wind ambience" aria-label="Toggle wind ambience" onClick={() => useStore.getState().set({ sound: !sound })}>
      {sound ? '♪' : '♩'}
    </button>
  );
}

function SceneLoader({ label, progress }: { label: string; progress: number }) {
  return (
    <div className="scene-loader">
      <div className="eyebrow">{label}</div>
      <div className="boot__bar"><i style={{ transform: `scaleX(${progress})`, transition: 'transform .6s' }} /></div>
    </div>
  );
}
