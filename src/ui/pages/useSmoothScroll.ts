import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { useLayoutEffect } from 'react';

/**
 * Lenis smooth scrolling on an overlay page, synchronised with GSAP's ticker and
 * ScrollTrigger (the page container is the scroller).
 */
export function useSmoothScroll(wrapper: React.RefObject<HTMLElement>, content: React.RefObject<HTMLElement>) {
  useLayoutEffect(() => {
    if (!wrapper.current || !content.current) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lenis = new Lenis({ wrapper: wrapper.current, content: content.current, duration: reduce ? 0 : 1.15, smoothWheel: !reduce });
    lenis.on('scroll', ScrollTrigger.update);
    const raf = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    ScrollTrigger.defaults({ scroller: wrapper.current });
    return () => {
      gsap.ticker.remove(raf);
      lenis.destroy();
      ScrollTrigger.defaults({ scroller: window });
    };
  }, [wrapper, content]);
}
