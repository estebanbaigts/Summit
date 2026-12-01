/**
 * Mountains catalogue: filterable cards (continent, altitude, difficulty, type) with sourced
 * facts and credited photographs. Cards reveal on scroll (Lenis + ScrollTrigger).
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MOUNTAINS } from '../../data/mountains/catalog';
import { DIFFICULTY_LABEL, type Continent, type Difficulty, type Morphology, type MountainFacts } from '../../data/types';
import { useStore } from '../../store/useStore';
import { fmt, photoUrl, reliefUrl } from '../GlobeHUD';
import { useSmoothScroll } from './useSmoothScroll';

type Credits = Record<string, { file: string; author: string; licence: string; source: string }>;
let creditsCache: Promise<Credits> | null = null;
export const loadCredits = () => (creditsCache ??= fetch(`${import.meta.env.BASE_URL}photos/credits.json`).then((r) => r.json()));

const ALT_BANDS: { id: string; label: string; test: (m: MountainFacts) => boolean }[] = [
  { id: '<4500', label: '< 4,500 m', test: (m) => m.elevation < 4500 },
  { id: '4500-6000', label: '4,500 to 6,000 m', test: (m) => m.elevation >= 4500 && m.elevation < 6000 },
  { id: '6000-8000', label: '6,000 to 8,000 m', test: (m) => m.elevation >= 6000 && m.elevation < 8000 },
  { id: '8000+', label: '8,000 m +', test: (m) => m.elevation >= 8000 },
];

export function Difficulty({ d }: { d: Difficulty }) {
  return (
    <span className="diff" aria-label={`Difficulty ${d} of 4`}>
      {[1, 2, 3, 4].map((i) => <i key={i} className={i <= d ? 'on' : ''} />)}
    </span>
  );
}

export default function Catalog() {
  const wrap = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useSmoothScroll(wrap, content);
  const [continent, setContinent] = useState<Continent | null>(null);
  const [alt, setAlt] = useState<string | null>(null);
  const [diff, setDiff] = useState<Difficulty | null>(null);
  const [morph, setMorph] = useState<Morphology | null>(null);
  const [credits, setCredits] = useState<Credits>({});
  useEffect(() => {
    loadCredits().then(setCredits).catch(() => {});
  }, []);

  const continents = useMemo(() => [...new Set(MOUNTAINS.map((m) => m.continent))], []);
  const morphs = useMemo(() => [...new Set(MOUNTAINS.map((m) => m.morphology))], []);
  const list = MOUNTAINS.filter(
    (m) =>
      (!continent || m.continent === continent) &&
      (!alt || ALT_BANDS.find((b) => b.id === alt)!.test(m)) &&
      (!diff || m.difficulty === diff) &&
      (!morph || m.morphology === morph),
  ).sort((a, b) => b.elevation - a.elevation);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.page__head .split-line > span', { yPercent: 110, duration: 1.3, ease: 'power4.out', stagger: 0.08 });
      gsap.from('.page__head p, .filters', { opacity: 0, y: 16, duration: 1, delay: 0.4, ease: 'power3.out' });
    }, wrap);
    return () => ctx.revert();
  }, []);

  // reveal cards on scroll (re-run when the filtered list changes)
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.set('.card', { opacity: 0 });
      ScrollTrigger.batch('.card', {
        start: 'top 92%',
        onEnter: (els) => gsap.fromTo(els, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 1, stagger: 0.08, ease: 'power3.out', overwrite: true }),
      });
      ScrollTrigger.refresh();
    }, wrap);
    return () => ctx.revert();
  }, [continent, alt, diff, morph]);

  const open = (id: string) => {
    useStore.getState().go('globe');
    setTimeout(() => useStore.getState().set({ diving: id }), 450);
  };

  return (
    <div className="page" ref={wrap}>
      <div className="page__inner" ref={content}>
        <div className="page__head">
          <div>
            <div className="eyebrow">Catalogue · {MOUNTAINS.length} summits</div>
            <h2>
              <span className="split-line"><span>The great</span></span>
              <span className="split-line"><span><em className="serif" style={{ color: 'var(--glacier-2)' }}>mountains</em></span></span>
            </h2>
          </div>
          <p>Every summit is rebuilt from real elevation data and paired with its own environment profile. Facts are sourced; the difficulty scale is SUMMIT's editorial reading aid for the standard route.</p>
        </div>

        <div className="filters" role="group" aria-label="Filters">
          <Filter label="Continent" values={continents} value={continent} onChange={setContinent} />
          <Filter label="Altitude" values={ALT_BANDS.map((b) => b.id)} labels={Object.fromEntries(ALT_BANDS.map((b) => [b.id, b.label]))} value={alt} onChange={setAlt} />
          <Filter label="Difficulty" values={[1, 2, 3, 4] as Difficulty[]} labels={{ 1: '1 · Trek', 2: '2 · High altitude', 3: '3 · Technical', 4: '4 · Extreme' }} value={diff} onChange={setDiff} />
          <Filter label="Type" values={morphs} value={morph} onChange={setMorph} />
          <div className="results-count">{String(list.length).padStart(2, '0')} / {MOUNTAINS.length}</div>
        </div>

        <div className="grid">
          {list.map((m) => (
            <article className="card" key={m.id}>
              <div className="card__img">
                <img src={photoUrl(m.id)} alt={`${m.name}`} loading="lazy" />
                <img className="card__relief" src={reliefUrl(m.id)} alt="" title="Relief rendered from the elevation model" />
                <span className={`card__badge ${m.experience === 'full' ? 'is-full' : ''}`}>{m.experience === 'full' ? 'Full expedition' : 'Terrain preview'}</span>
              </div>
              <div className="card__body">
                <div className="card__title">
                  <h3>{m.name}</h3>
                  <span className="card__alt">{fmt(m.elevation)} m</span>
                </div>
                <div className="card__sub">{m.countries.join(' / ')} · {m.continent}</div>
                <dl className="facts">
                  <dt>Range</dt><dd>{m.range} · {m.massif}</dd>
                  <dt>Type</dt><dd>{m.morphology}</dd>
                  <dt>Difficulty</dt><dd><Difficulty d={m.difficulty} />{DIFFICULTY_LABEL[m.difficulty]}</dd>
                  <dt>Terrain</dt><dd>{m.terrain.join(', ')}</dd>
                  <dt>Climate</dt><dd>{m.climate}</dd>
                  <dt>Season</dt><dd>{m.season}</dd>
                  <dt>First ascent</dt><dd>{m.firstAscent}</dd>
                  <dt>Routes</dt><dd>{m.routes.map((r) => r.name + (r.status === 'integrated' ? ' ●' : '')).join(' · ')}</dd>
                </dl>
                <div className="card__foot">
                  <span className="credit" title={credits[m.id] ? `${credits[m.id].author}, ${credits[m.id].licence}` : ''}>
                    {credits[m.id] ? <a href={credits[m.id].source} target="_blank" rel="noreferrer">Photo: {credits[m.id].author} · {credits[m.id].licence}</a> : ' '}
                  </span>
                  <button className="btn" onClick={() => open(m.id)}>Explore →</button>
                </div>
              </div>
            </article>
          ))}
        </div>
        {list.length === 0 && <p className="note" style={{ marginTop: 30 }}>No summit matches these filters.</p>}
        <p className="note" style={{ marginTop: 40 }}>● = route integrated in 3D. Sources for each summit are listed on the About page.</p>
      </div>
    </div>
  );
}

function Filter<T extends string | number>({ label, values, labels, value, onChange }: { label: string; values: T[]; labels?: Record<string, string>; value: T | null; onChange: (v: T | null) => void }) {
  return (
    <div className="filter">
      <span className="eyebrow">{label}</span>
      <div className="chips">
        <button className={`chip ${value == null ? 'is-on' : ''}`} onClick={() => onChange(null)}>All</button>
        {values.map((v) => (
          <button key={String(v)} className={`chip ${value === v ? 'is-on' : ''}`} onClick={() => onChange(value === v ? null : v)}>
            {labels?.[String(v)] ?? String(v)}
          </button>
        ))}
      </div>
    </div>
  );
}
