/**
 * Expeditions page: scroll-driven ascent of the Everest Southeast Ridge (pinned profile
 * scrubbed by ScrollTrigger) and the catalogue of integrated / upcoming routes.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MOUNTAINS } from '../../data/mountains/catalog';
import { loadRoutes } from '../../data/registry';
import { buildRoute, type BuiltRoute } from '../../route/buildRoute';
import { useStore } from '../../store/useStore';
import { loadHeightfield } from '../../terrain/Heightfield';
import { fmt } from '../GlobeHUD';
import { Tag } from '../MountainHUD';
import { useSmoothScroll } from './useSmoothScroll';

/**
 * EXPEDITIONS: a scroll-driven ascent of the Southeast Ridge. The altitude profile is the
 * real one computed on the elevation model; ScrollTrigger pins the section and scrubs the
 * climb (line drawing, altitude counter, stage captions) with the scroll position.
 */
export default function Expeditions() {
  const wrap = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useSmoothScroll(wrap, content);
  const [route, setRoute] = useState<BuiltRoute | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [defs, hf] = await Promise.all([loadRoutes('everest'), loadHeightfield('everest', 1024)]);
      if (alive && defs[0]) setRoute(buildRoute(hf, defs[0]));
    })();
    return () => {
      alive = false;
    };
  }, []);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.page__head .split-line > span', { yPercent: 110, duration: 1.3, ease: 'power4.out', stagger: 0.08 });
      gsap.from('.page__head p', { opacity: 0, y: 16, duration: 1, delay: 0.4 });
    }, wrap);
    return () => ctx.revert();
  }, []);

  return (
    <div className="page" ref={wrap}>
      <div className="page__inner" ref={content}>
        <div className="page__head">
          <div>
            <div className="eyebrow">Expeditions · documented routes</div>
            <h2>
              <span className="split-line"><span>Climb the</span></span>
              <span className="split-line"><span><em className="serif" style={{ color: 'var(--glacier-2)' }}>Southeast Ridge</em></span></span>
            </h2>
          </div>
          <p>Scroll to climb from Everest Base Camp to the summit along the route of the 1953 first ascent. The profile below is computed on the real elevation model and calibrated on documented altitudes.</p>
        </div>
        {route ? <Story route={route} /> : <p className="note">Loading the elevation model…</p>}
        <section style={{ marginTop: 80 }}>
          <div className="eyebrow">Route catalogue</div>
          <h3 className="serif" style={{ fontSize: 44, fontWeight: 400, margin: '8px 0 0' }}>Integrated & upcoming</h3>
          <div className="xp-routes">
            {MOUNTAINS.flatMap((m) =>
              m.routes.map((r) => (
                <div className="xp-route" key={m.id + r.name}>
                  <Tag p={r.status === 'integrated' ? 'documented' : 'approximate'}>{r.status === 'integrated' ? 'Integrated in 3D' : 'Catalogued'}</Tag>
                  <b style={{ fontWeight: 500 }}>{r.name}</b>
                  <span className="note">{m.name} · {fmt(m.elevation)} m</span>
                </div>
              )),
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function Story({ route }: { route: BuiltRoute }) {
  const story = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const altEl = useRef<HTMLSpanElement>(null);
  const [stage, setStage] = useState(0);
  const W = 800, H = 420;
  const { d, lo, hi } = useMemo(() => {
    const lo = Math.floor(route.alt[0] / 500) * 500;
    const hi = 9000;
    const pts: string[] = [];
    const step = Math.max(1, Math.floor(route.n / 500));
    for (let i = 0; i < route.n; i += step) pts.push(`${(route.dist[i] / route.total) * W},${H - ((route.alt[i] - lo) / (hi - lo)) * H}`);
    pts.push(`${W},${H - ((route.alt[route.n - 1] - lo) / (hi - lo)) * H}`);
    return { d: 'M' + pts.join(' L'), lo, hi };
  }, [route]);
  const Y = (a: number) => H - ((a - lo) / (hi - lo)) * H;

  useLayoutEffect(() => {
    const len = path.current!.getTotalLength();
    gsap.set(path.current, { strokeDasharray: len, strokeDashoffset: len });
    const ctx = gsap.context(() => {
      gsap.set('.xp-dot', { scale: 0, transformOrigin: 'center' });
      ScrollTrigger.create({
        trigger: story.current,
        start: 'top top',
        end: '+=320%',
        pin: '.xp-pin',
        scrub: 0.8,
        onUpdate: (self) => {
          const p = self.progress;
          path.current!.style.strokeDashoffset = String(len * (1 - p));
          if (altEl.current) altEl.current.textContent = fmt(Math.round(route.altitudeAt(p)));
          let k = 0;
          route.waypoints.forEach((w, i) => { if (p >= w.t - 1e-3) k = i; });
          setStage(k);
          gsap.utils.toArray<SVGElement>('.xp-dot').forEach((el, i) => gsap.to(el, { scale: p >= route.waypoints[i].t - 1e-3 ? 1 : 0, duration: 0.4, overwrite: true }));
        },
      });
    }, story);
    return () => ctx.revert();
  }, [route]);

  const w = route.waypoints[stage];
  return (
    <div className="xp-story" ref={story}>
      <div className="xp-pin">
        <div className="xp-copy">
          <div className="eyebrow">Everest · Nepal side · {(route.totalMeters / 1000).toFixed(1)} km of route on the model</div>
          <div className="xp-alt"><span ref={altEl}>{fmt(route.waypoints[0].altitude)}</span><small>m</small></div>
          <div className="xp-stage">
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
              <Tag p={w.altitudeProvenance}>Alt. {w.altitudeProvenance}</Tag>
              <Tag p={w.positionProvenance}>Pos. {w.positionProvenance}</Tag>
            </div>
            <h4>{w.name} · {fmt(w.altitude)} m</h4>
            <p className="note" style={{ fontSize: 13, color: 'var(--text-2)' }}>{w.description}</p>
          </div>
          <button className="btn btn--solid" style={{ marginTop: 20 }} onClick={() => useStore.getState().go('mountain', 'everest')}>Enter the 3D ascent →</button>
        </div>
        <div className="xp-chart">
          <svg viewBox={`-50 -20 ${W + 70} ${H + 50}`}>
            {[5000, 6000, 7000, 8000, 9000].filter((a) => a >= lo).map((a) => (
              <g key={a}>
                <line x1={0} x2={W} y1={Y(a)} y2={Y(a)} stroke="rgba(220,235,250,0.08)" />
                <text x={-10} y={Y(a) + 3} textAnchor="end">{fmt(a)}</text>
              </g>
            ))}
            <line x1={0} x2={W} y1={Y(8000)} y2={Y(8000)} stroke="rgba(255,179,107,0.35)" strokeDasharray="4 4" />
            <text x={W} y={Y(8000) - 6} textAnchor="end" style={{ fill: 'var(--warn)' }}>DEATH ZONE ≈ 8,000 m</text>
            <path d={d} fill="none" stroke="rgba(220,235,250,0.12)" strokeWidth={1.5} />
            <path ref={path} d={d} fill="none" stroke="#e9f6ff" strokeWidth={2.2} />
            {route.waypoints.map((wp, i) => {
              // labels near the summit fan out to the left so they never collide
              const crowded = route.waypoints.length - i <= 4;
              const k = route.waypoints.length - 1 - i;
              return (
                <g key={wp.id} transform={`translate(${wp.t * W},${Y(wp.altitude)})`}>
                  <circle className="xp-dot" r={4.5} fill="#cfeaff" />
                  {crowded ? (
                    <>
                      <line x1={0} y1={0} x2={-30 - k * 6} y2={-14 - k * 16} stroke="rgba(220,235,250,0.2)" />
                      <text x={-34 - k * 6} y={-10 - k * 16} textAnchor="end" style={{ fill: 'var(--text-2)' }}>{wp.name}</text>
                    </>
                  ) : (
                    <text x={8} y={-8} style={{ fill: 'var(--text-2)' }}>{wp.name}</text>
                  )}
                </g>
              );
            })}
            <text x={0} y={H + 30}>0 km</text>
            <text x={W} y={H + 30} textAnchor="end">{(route.totalMeters / 1000).toFixed(1)} km</text>
          </svg>
        </div>
      </div>
    </div>
  );
}
