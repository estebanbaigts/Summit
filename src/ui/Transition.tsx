import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { getMountain } from '../data/mountains/catalog';
import { useStore } from '../store/useStore';
import { fmt } from './GlobeHUD';

/**
 * Cinematic bridge globe → mountain: as the camera dives through the atmosphere the screen
 * whites out into cloud, the mountain's title card appears, and the cloud clears once the
 * new environment is ready (the 3D intro flight takes over from there).
 */
export function Transition() {
  const curtain = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const diving = useStore((s) => s.diving);
  const view = useStore((s) => s.view);
  const mountainId = useStore((s) => s.mountainId);
  const loading = useStore((s) => s.loading);
  const [title, setTitle] = useState<string | null>(null);
  const shownFor = useRef<string | null>(null);
  const tShown = useRef(0);

  // whiteout during the dive
  useEffect(() => {
    if (!diving) return;
    setTitle(diving);
    gsap.to(curtain.current, { opacity: 1, duration: 1.1, delay: 2.0, ease: 'power2.in' });
  }, [diving]);

  // entering a mountain: show title card
  useEffect(() => {
    if (view !== 'mountain' || !mountainId || shownFor.current === mountainId) return;
    shownFor.current = mountainId;
    setTitle(mountainId);
    tShown.current = performance.now();
    gsap.set(curtain.current, { opacity: 1 });
    gsap.fromTo(card.current, { opacity: 0 }, { opacity: 1, duration: 0.6 });
    requestAnimationFrame(() => {
      const els = card.current?.querySelectorAll('.split-line > span');
      if (els?.length) gsap.fromTo(els, { yPercent: 110 }, { yPercent: 0, duration: 1.2, ease: 'power4.out', stagger: 0.08 });
    });
  }, [view, mountainId]);

  // reveal once the high-res terrain is in (min display time for the title)
  useEffect(() => {
    if (view !== 'mountain') {
      shownFor.current = null;
      gsap.to([curtain.current, card.current], { opacity: 0, duration: 0.6 });
      return;
    }
    const ready = !loading || (loading.progress >= 0.55 && loading.label !== 'Environment');
    if (!ready || shownFor.current !== mountainId) return;
    const wait = Math.max(0, 1.8 - (performance.now() - tShown.current) / 1000);
    gsap.timeline({ delay: wait })
      .to(card.current, { opacity: 0, y: -20, duration: 0.8, ease: 'power2.in' })
      .to(curtain.current, { opacity: 0, duration: 2.2, ease: 'power2.inOut' }, '-=0.3')
      .set(card.current, { y: 0 });
  }, [loading, view, mountainId]);

  const m = title ? getMountain(title) : null;
  return (
    <>
      <div className="curtain" ref={curtain} />
      <div className="title-card" ref={card} style={{ opacity: 0 }} aria-live="polite">
        {m && (
          <div>
            <div className="eyebrow">{m.range} · {m.countries.join(' / ')}</div>
            <h2>
              <span className="split-line"><span>{m.name}</span></span>
            </h2>
            <div className="split-line"><span className="eyebrow">{fmt(m.elevation)} m · {m.tagline}</span></div>
          </div>
        )}
      </div>
    </>
  );
}
