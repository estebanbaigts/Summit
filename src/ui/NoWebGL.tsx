import { MOUNTAINS } from '../data/mountains/catalog';
import { DIFFICULTY_LABEL } from '../data/types';
import { fmt, photoUrl } from './GlobeHUD';

export function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Fallback when WebGL is unavailable: the full catalogue, as an accessible document. */
export function NoWebGL() {
  return (
    <div className="fallback">
      <div className="page__inner">
        <div className="eyebrow">SUMMIT · The World Above</div>
        <h2 className="serif" style={{ fontSize: 64, margin: '10px 0' }}>WebGL is not available</h2>
        <p style={{ color: 'var(--text-2)', maxWidth: 560 }}>
          The 3D experience needs WebGL, which this browser or device does not provide (it may be disabled, or hardware acceleration may be off).
          Here is the summit catalogue in a simple format.
        </p>
        <div className="grid" style={{ marginTop: 40 }}>
          {MOUNTAINS.map((m) => (
            <article className="card" key={m.id}>
              <div className="card__img"><img src={photoUrl(m.id)} alt={m.name} loading="lazy" /></div>
              <div className="card__body">
                <div className="card__title"><h3>{m.name}</h3><span className="card__alt">{fmt(m.elevation)} m</span></div>
                <dl className="facts">
                  <dt>Country</dt><dd>{m.countries.join(', ')}</dd>
                  <dt>Range</dt><dd>{m.range} · {m.massif}</dd>
                  <dt>Difficulty</dt><dd>{DIFFICULTY_LABEL[m.difficulty]}</dd>
                  <dt>Season</dt><dd>{m.season}</dd>
                  <dt>First ascent</dt><dd>{m.firstAscent}</dd>
                </dl>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
