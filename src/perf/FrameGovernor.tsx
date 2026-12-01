import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useStore } from '../store/useStore';

/**
 * Frame-rate governor: keeps the experience between 40 fps (floor) and 60 fps (target).
 *
 * Every second it measures the real average frame rate and adjusts the render resolution
 * (device pixel ratio), which is the cost that scales with screen size:
 *   below 50 fps  → one step down
 *   below 40 fps  → two steps down; if already at the lowest resolution, the scene switches
 *                   to the "low" quality tier (coarser terrain LOD, less vegetation, smaller
 *                   shadow map, fewer clouds and particles)
 *   above 57 fps for 3 s in a row → one step up, never above the screen's own pixel ratio
 *
 * Measurements are paused while a scene is loading and for a moment after a view change,
 * so heavy one-off work (terrain build, route computation) never triggers a downgrade.
 */
const STEPS = [0.7, 0.85, 1, 1.25, 1.5, 1.75, 2];
const FLOOR_FPS = 40;
const LOW_FPS = 50;
const HIGH_FPS = 57;

export function FrameGovernor() {
  const setDpr = useThree((s) => s.setDpr);
  const view = useStore((s) => s.view);
  const mountainId = useStore((s) => s.mountainId);
  const maxIndex = useRef(0);
  const index = useRef(0);
  const acc = useRef({ time: 0, frames: 0, goodWindows: 0, cooldown: 1.5 });

  // initial resolution: the screen's pixel ratio capped at 1.5 (2 only if earned)
  useEffect(() => {
    const device = Math.min(2, window.devicePixelRatio || 1);
    maxIndex.current = STEPS.reduce((best, s, i) => (s <= device + 0.01 ? i : best), 0);
    index.current = Math.min(maxIndex.current, STEPS.indexOf(useStore.getState().quality === 'high' ? 1.5 : 1));
    setDpr(STEPS[index.current]);
  }, [setDpr]);

  // a new view or mountain gets a grace period before it is judged
  useEffect(() => {
    acc.current = { time: 0, frames: 0, goodWindows: 0, cooldown: 2.5 };
  }, [view, mountainId]);

  useFrame((_, delta) => {
    const a = acc.current;
    if (useStore.getState().loading || document.hidden) {
      a.cooldown = 1.5;
      return;
    }
    if (a.cooldown > 0) {
      a.cooldown -= delta;
      return;
    }
    a.time += Math.min(delta, 0.25);
    a.frames++;
    if (a.time < 1) return;

    const fps = a.frames / a.time;
    a.time = 0;
    a.frames = 0;

    let next = index.current;
    if (fps < FLOOR_FPS) next -= 2;
    else if (fps < LOW_FPS) next -= 1;

    if (fps >= HIGH_FPS) {
      a.goodWindows++;
      if (a.goodWindows >= 3 && next < maxIndex.current) {
        next += 1;
        a.goodWindows = 0;
      }
    } else a.goodWindows = 0;

    if (next < 0) {
      // resolution is already at its floor: lighten the scene itself
      const s = useStore.getState();
      if (fps < FLOOR_FPS && s.quality === 'high') {
        s.set({ quality: 'low' });
        a.cooldown = 3;
      }
      next = 0;
    }
    if (next !== index.current) {
      index.current = next;
      setDpr(STEPS[next]);
      a.cooldown = 0.5; // let the new resolution settle before measuring again
    }
  });

  return null;
}
