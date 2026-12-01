/**
 * Landing overlay for the globe: animated title, summit list, counter and the hover card
 * (photo, altitude, country) that follows the pointer over a marker.
 */
import gsap from 'gsap';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MOUNTAINS, getMountain } from '../data/mountains/catalog';
import { useStore } from '../store/useStore';

const BASE = import.meta.env.BASE_URL;
export const photoUrl = (id: string) => `${BASE}photos/${id}.jpg`;
export const reliefUrl = (id: string) => `${BASE}terrain/${id}-relief.png`;
export const fmt = (n: number) => n.toLocaleString('en-US');

export function GlobeHUD() {
  const root = useRef<HTMLDivElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const hovered = useStore((s) => s.hoveredMarker);
  const diving = useStore((s) => s.diving);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.split-line > span', { yPercent: 110, duration: 1.4, ease: 'power4.out', stagger: 0.08, delay: 0.3 });
      gsap.from('.hero p, .hero__hint, .summit-list button', { opacity: 0, y: 12, duration: 1, stagger: 0.04, delay: 0.9, ease: 'power3.out' });
      const o = { v: 0 };
      gsap.to(o, { v: MOUNTAINS.length, duration: 2.2, delay: 0.6, ease: 'power3.out', onUpdate: () => { if (countRef.current) countRef.current.textContent = String(Math.round(o.v)).padStart(2, '0'); } });
    }, root);
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    if (diving) gsap.to(root.current, { opacity: 0, duration: 0.8, ease: 'power2.out' });
  }, [diving]);

  return (
    <div ref={root}>
      <section className="hero" aria-label="Introduction">
        <div className="eyebrow">Explore the world · Real elevation data</div>
        <h1>
          <span className="split-line"><span>The world</span></span>
          <span className="split-line"><span><em>above.</em></span></span>
        </h1>
        <p>Twelve great summits, rebuilt from satellite elevation models. Choose a mountain, follow its documented route and watch the world change with every metre of altitude.</p>
        <div className="hero__hint"><span>Drag to rotate</span><span>Scroll to zoom</span><span>Click a summit</span></div>
      </section>
      <nav className="summit-list" aria-label="Summits">
        {MOUNTAINS.map((m) => (
          <button
            key={m.id}
            className={hovered === m.id ? 'is-hot' : ''}
            onMouseEnter={(e) => {
              useStore.getState().set({ hoveredMarker: m.id });
              const r = e.currentTarget.getBoundingClientRect();
              window.dispatchEvent(new CustomEvent('summit:marker', { detail: { id: m.id, x: r.left - 290, y: r.top - 60 } }));
            }}
            onMouseLeave={() => useStore.getState().set({ hoveredMarker: null })}
            onClick={() => useStore.getState().set({ diving: m.id, hoveredMarker: null })}
          >
            <span>{m.name}</span>
            <span>{fmt(m.elevation)}</span>
          </button>
        ))}
      </nav>
      <div className="counter" aria-hidden>
        <div className="counter__n"><span ref={countRef}>00</span></div>
        <div className="counter__l">Summits available</div>
      </div>
      <HoverCard />
    </div>
  );
}

function HoverCard() {
  const hovered = useStore((s) => s.hoveredMarker);
  const card = useRef<HTMLDivElement>(null);
  const [id, setId] = useState<string | null>(null);
  const pos = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { id: string; x: number; y: number };
      pos.current = { x: Math.min(window.innerWidth - 270, Math.max(12, d.x + 18)), y: Math.min(window.innerHeight - 260, Math.max(70, d.y + 18)) };
      setId(d.id);
      if (card.current) gsap.to(card.current, { x: pos.current.x, y: pos.current.y, duration: 0.35, ease: 'power3.out' });
    };
    window.addEventListener('summit:marker', on);
    return () => window.removeEventListener('summit:marker', on);
  }, []);

  useEffect(() => {
    if (!card.current) return;
    if (hovered) {
      gsap.set(card.current, { x: pos.current.x, y: pos.current.y });
      gsap.fromTo(card.current, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.45, ease: 'power3.out' });
    } else gsap.to(card.current, { opacity: 0, scale: 0.96, duration: 0.25 });
  }, [hovered]);

  const m = id ? getMountain(id) : null;
  return (
    <div className="hovercard" ref={card} style={{ opacity: 0, left: 0, top: 0 }} aria-hidden={!hovered}>
      {m && (
        <>
          <img src={photoUrl(m.id)} alt={`Photograph of ${m.name}`} />
          <div className="hovercard__body">
            <div className="eyebrow">{m.range} · {m.continent}</div>
            <div className="hovercard__name">{m.name}</div>
            <div className="hovercard__meta">
              <span>{fmt(m.elevation)} m</span>
              <span>{m.countries.join(' / ')}</span>
            </div>
            <div className="hovercard__cta">{m.experience === 'full' ? 'Click to begin the expedition →' : 'Click to explore the terrain preview →'}</div>
          </div>
        </>
      )}
    </div>
  );
}
