/**
 * Top navigation bar (Explore, Mountains, Expeditions, About) and the summit counter.
 */
import { MOUNTAINS } from '../data/mountains/catalog';
import { useStore, type View } from '../store/useStore';

const LINKS: { id: View; label: string }[] = [
  { id: 'globe', label: 'Explore' },
  { id: 'mountains', label: 'Mountains' },
  { id: 'expeditions', label: 'Expeditions' },
  { id: 'about', label: 'About' },
];

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden>
      <path d="M2 26 L12 9 L17 17 L21 12 L30 26 Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M9.6 13 L12 9 L14.4 13 L12 12 Z" fill="currentColor" />
    </svg>
  );
}

export function Nav() {
  const view = useStore((s) => s.view);
  const go = useStore((s) => s.go);
  const uiHidden = useStore((s) => s.uiHidden);
  if (uiHidden && view === 'mountain') return null;
  return (
    <header className="nav">
      <button className="brand" onClick={() => go('globe')} aria-label="SUMMIT, back to the globe">
        <Logo />
        SUMMIT
      </button>
      <nav className="nav__links" aria-label="Main">
        {LINKS.map((l) => (
          <button key={l.id} className={view === l.id || (l.id === 'globe' && view === 'mountain') ? 'is-active' : ''} onClick={() => go(l.id)}>
            {l.label.toUpperCase()}
          </button>
        ))}
      </nav>
      <div className="nav__count" aria-label={`${MOUNTAINS.length} summits available`}>
        <span className="dot-live" />
        <b>{String(MOUNTAINS.length).padStart(2, '0')}</b> SUMMITS
      </div>
    </header>
  );
}
