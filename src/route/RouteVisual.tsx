/**
 * 3D representation of a built route: full line, travelled line, progress head and
 * clickable waypoint markers.
 */
import { Html, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Line2 } from 'three-stdlib';
import { useStore } from '../store/useStore';
import type { BuiltRoute, ResolvedWaypoint } from './buildRoute';

const KIND_GLYPH: Record<string, string> = {
  start: '◇', basecamp: '▲', camp: '△', refuge: '⌂', passage: '◦', glacier: '❖', summit: '✦',
};

/**
 * The route drawn on the terrain: a faint full line, a bright "travelled" line whose
 * extent follows the progress (by limiting instanced segments: no geometry rebuild),
 * a moving head, and clickable waypoint markers.
 */
export function RouteVisual({ route }: { route: BuiltRoute }) {
  const done = useRef<Line2>(null!);
  const head = useRef<THREE.Group>(null!);
  const beam = useRef<THREE.Mesh>(null!);
  const pts = useMemo(() => route.points.map((p) => p.clone().add(new THREE.Vector3(0, 0.07, 0))), [route]);

  useFrame(({ clock }) => {
    const p = useStore.getState().progress;
    const geo = done.current?.geometry as any;
    if (geo) geo.instanceCount = Math.max(1, Math.round(route.indexAt(p)));
    if (head.current) {
      route.pointAt(p, head.current.position);
      const s = 1 + Math.sin(clock.elapsedTime * 3) * 0.15;
      head.current.scale.setScalar(s);
    }
    if (beam.current) (beam.current.material as THREE.MeshBasicMaterial).opacity = 0.18 + Math.sin(clock.elapsedTime * 2) * 0.06;
  });

  return (
    <group>
      {/* x-ray pass: the route stays readable behind ridges and coarse LOD tiles */}
      <Line points={pts} color="#9fc4e0" lineWidth={1.2} transparent opacity={0.28} depthTest={false} renderOrder={9} />
      <Line points={pts} color="#cfe6f5" lineWidth={1.6} transparent opacity={0.7} dashed dashSize={0.25} gapSize={0.15} depthTest />
      <Line ref={done as any} points={pts} color="#ffffff" lineWidth={3.2} transparent opacity={0.95} depthTest={false} renderOrder={10} />
      <group ref={head}>
        <mesh>
          <sphereGeometry args={[0.022, 16, 16]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.05, 16, 16]} />
          <meshBasicMaterial color="#9fd3ff" transparent opacity={0.25} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={beam} position={[0, 1.2, 0]}>
          <cylinderGeometry args={[0.0035, 0.0035, 2.4, 6, 1, true]} />
          <meshBasicMaterial color="#cfeaff" transparent opacity={0.2} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
      {route.waypoints.map((w) => (
        <WaypointMarker key={w.id} w={w} />
      ))}
    </group>
  );
}

function WaypointMarker({ w }: { w: ResolvedWaypoint }) {
  const selected = useStore((s) => s.selectedWaypoint === w.id);
  const passed = useStore((s) => s.progress >= w.t - 1e-4);
  const uiHidden = useStore((s) => s.uiHidden);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (passed && ref.current) {
      ref.current.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  }, [passed]);
  return (
    <group position={w.pos}>
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[0.004, 0.004, 0.5, 4]} />
        <meshBasicMaterial color={passed ? '#ffffff' : '#9fb7c9'} transparent opacity={0.6} toneMapped={false} />
      </mesh>
      <Html position={[0, 0.52, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: uiHidden ? 'none' : 'auto', opacity: uiHidden ? 0 : 1, transition: 'opacity .6s' }}>
        <button
          ref={ref}
          className={`wp ${selected ? 'is-selected' : ''} ${passed ? 'is-passed' : ''} wp--${w.kind}`}
          onClick={(e) => {
            e.stopPropagation();
            useStore.getState().set({ selectedWaypoint: w.id, camMode: 'focus', playing: false });
          }}
          aria-label={`${w.name}, ${w.altitude} metres`}
        >
          <span className="wp__dot">{KIND_GLYPH[w.kind]}</span>
          <span className="wp__label">
            <span className="wp__name">{w.name}</span>
            <span className="wp__alt">{w.altitude.toLocaleString('en-US')} m</span>
          </span>
        </button>
      </Html>
    </group>
  );
}
