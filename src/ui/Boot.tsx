import gsap from 'gsap';
import { useEffect, useRef } from 'react';

/** Boot screen: loading progress expressed as altitude climbed (0 → 8,849 m). */
export function Boot({ progress, active, onDone }: { progress: number; active: boolean; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLElement>(null);
  const shown = useRef({ v: 0 });
  const finished = useRef(false);

  useEffect(() => {
    const target = progress / 100;
    gsap.to(shown.current, {
      v: target,
      duration: 0.8,
      ease: 'power2.out',
      onUpdate: () => {
        if (num.current) num.current.textContent = Math.round(shown.current.v * 8849).toLocaleString('en-US');
        if (bar.current) bar.current.style.transform = `scaleX(${shown.current.v})`;
      },
    });
    if (progress >= 100 && !active && !finished.current) {
      finished.current = true;
      gsap.timeline({ delay: 0.9 })
        .to(root.current, { opacity: 0, duration: 1.1, ease: 'power2.inOut' })
        .add(onDone);
    }
  }, [progress, active, onDone]);

  // safety net: never block the experience on a stalled asset
  useEffect(() => {
    const t = setTimeout(() => {
      if (!finished.current) {
        finished.current = true;
        gsap.to(root.current, { opacity: 0, duration: 1, onComplete: onDone });
      }
    }, 15000);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div className="boot" ref={root} role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
      <div className="boot__inner">
        <div className="eyebrow">SUMMIT · The World Above</div>
        <div className="boot__alt serif">
          <span ref={num}>0</span>
          <small className="eyebrow" style={{ marginLeft: 10 }}>m</small>
        </div>
        <div className="boot__bar">
          <i ref={bar} style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}
