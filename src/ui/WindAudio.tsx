import { useEffect, useRef } from 'react';
import { env } from '../environment/envState';
import { useStore } from '../store/useStore';

/**
 * Procedural wind ambience (Web Audio, no audio file): brown noise through a band-pass
 * filter whose gain and cutoff follow the scene's wind speed, with slow gusts.
 * Off by default; toggled from the exploration HUD.
 */
export function WindAudio() {
  const sound = useStore((s) => s.sound);
  const view = useStore((s) => s.view);
  const ctx = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!sound || view !== 'mountain') {
      ctx.current?.close();
      ctx.current = null;
      return;
    }
    const ac = new AudioContext();
    ctx.current = ac;
    const len = ac.sampleRate * 4;
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.7;
    const gain = ac.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start();
    let raf = 0;
    const tick = () => {
      const t = ac.currentTime;
      const gust = 0.75 + 0.25 * Math.sin(t * 0.37) * Math.sin(t * 0.11 + 1);
      const w = Math.min(1, env.windKmh / 110);
      gain.gain.setTargetAtTime((0.05 + w * 0.5) * gust, t, 0.4);
      filter.frequency.setTargetAtTime(250 + w * 900 * gust, t, 0.5);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      ac.close();
    };
  }, [sound, view]);

  return null;
}
