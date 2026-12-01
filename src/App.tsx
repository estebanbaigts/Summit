/**
 * Application shell: one persistent WebGL canvas (globe OR mountain scene), the DOM
 * overlays (navigation, HUDs, pages), hash routing and the boot screen.
 * Every heavy view is lazy-loaded so the first paint only ships the globe.
 */
import { useProgress } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useStore, parseHash } from './store/useStore';
import { Nav } from './ui/Nav';
import { GlobeHUD } from './ui/GlobeHUD';
import { Boot } from './ui/Boot';
import { Transition } from './ui/Transition';
import { NoWebGL, hasWebGL } from './ui/NoWebGL';
import { WindAudio } from './ui/WindAudio';
import { FrameGovernor } from './perf/FrameGovernor';

// Code-split: every heavy view is its own chunk, loaded on demand.
const GlobeScene = lazy(() => import('./scenes/globe/GlobeScene'));
const MountainScene = lazy(() => import('./scenes/mountain/MountainScene'));
const MountainHUD = lazy(() => import('./ui/MountainHUD'));
const Catalog = lazy(() => import('./ui/pages/Catalog'));
const Expeditions = lazy(() => import('./ui/pages/Expeditions'));
const About = lazy(() => import('./ui/pages/About'));

function CameraSetup({ mode }: { mode: 'globe' | 'mountain' }) {
  const { camera, gl } = useThree();
  useEffect(() => {
    const c = camera as THREE.PerspectiveCamera;
    if (mode === 'globe') {
      c.near = 0.01; c.far = 200; c.fov = 40;
      gl.shadowMap.enabled = false;
      gl.toneMappingExposure = 1;
    } else {
      c.near = 0.03; c.far = 4000; c.fov = 50;
      gl.shadowMap.enabled = true;
    }
    c.updateProjectionMatrix();
  }, [mode, camera, gl]);
  return null;
}

// handy for debugging and automated visual tests
if (import.meta.env.DEV || location.search.includes('debug')) (window as any).__SUMMIT__ = useStore;

export default function App() {
  const view = useStore((s) => s.view);
  const mountainId = useStore((s) => s.mountainId);
  const uiHidden = useStore((s) => s.uiHidden);
  const webgl = useMemo(hasWebGL, []);

  // hash routing (deep links + back/forward)
  useEffect(() => {
    const apply = () => {
      const { view, id } = parseHash();
      const s = useStore.getState();
      if (view === 'mountain' && id) { if (s.mountainId !== id || s.view !== 'mountain') s.go('mountain', id); }
      else if (s.view !== view) s.go(view);
    };
    apply();
    window.addEventListener('popstate', apply);
    return () => window.removeEventListener('popstate', apply);
  }, []);

  if (!webgl) return <NoWebGL />;

  const inMountain = view === 'mountain' && mountainId;

  return (
    <>
      <div className="canvas-wrap" aria-label={inMountain ? '3D mountain scene' : 'Interactive 3D globe'}>
        <Canvas
          dpr={1}
          gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, outputColorSpace: THREE.SRGBColorSpace }}
          shadows={{ type: THREE.PCFSoftShadowMap }}
          camera={{ position: [0, 0, 6], fov: 40, near: 0.01, far: 200 }}
          onPointerMissed={() => useStore.getState().set({ hoveredMarker: null })}
        >
          <FrameGovernor />
          <Suspense fallback={null}>
            {inMountain ? (
              <>
                <CameraSetup mode="mountain" />
                <MountainScene key={mountainId} id={mountainId!} />
              </>
            ) : (
              <>
                <CameraSetup mode="globe" />
                <GlobeScene />
              </>
            )}
          </Suspense>
        </Canvas>
      </div>
      <div className="vignette" />
      <div className="grain" />

      <Nav />
      {!inMountain && view === 'globe' && <GlobeHUD />}
      <Suspense fallback={null}>
        {view === 'mountains' && <Catalog />}
        {view === 'expeditions' && <Expeditions />}
        {view === 'about' && <About />}
        {inMountain && <MountainHUD key={mountainId} id={mountainId!} />}
      </Suspense>
      <Transition />
      <BootGate />
      <WindAudio />
      {uiHidden && inMountain && (
        <button className="btn unhide" onClick={() => useStore.getState().set({ uiHidden: false })}>
          Show interface
        </button>
      )}
    </>
  );
}

function BootGate() {
  const { progress, active } = useProgress();
  const [done, setDone] = useState(false);
  useEffect(() => {
    // deep links straight into a mountain don't wait for globe textures
    if (parseHash().view === 'mountain') setDone(true);
  }, []);
  if (done) return null;
  return <Boot progress={progress} active={active} onDone={() => setDone(true)} />;
}
