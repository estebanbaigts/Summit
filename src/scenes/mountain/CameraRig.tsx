/**
 * Cinematic camera: intro flight, overview orbit, GSAP flights to waypoints, chase camera
 * for the ascent, free orbit, and terrain collision.
 */
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { BuiltRoute } from '../../route/buildRoute';
import { useStore } from '../../store/useStore';
import type { Heightfield } from '../../terrain/Heightfield';

const UP = new THREE.Vector3(0, 1, 0);
// scratch vectors reused by the per-frame chase camera
const vSide = new THREE.Vector3();
const vFlat = new THREE.Vector3();
const vP = new THREE.Vector3();
const vAhead = new THREE.Vector3();
const vTan = new THREE.Vector3();

/**
 * Cinematic camera director.
 *  overview: orbit around the massif (OrbitControls, damped)
 *  focus: GSAP flight to a selected waypoint, then orbit around it
 *  ascent: the camera follows the route progress (smoothed chase cam)
 *  free: unconstrained orbit around the current route position
 * In every mode the camera is kept above the terrain.
 */
export function CameraRig({ hf, route, summit }: { hf: Heightfield; route: BuiltRoute | null; summit: THREE.Vector3 }) {
  const controls = useRef<OrbitControlsImpl>(null!);
  const { camera } = useThree();
  const camMode = useStore((s) => s.camMode);
  const selected = useStore((s) => s.selectedWaypoint);
  const tween = useRef<gsap.core.Tween | null>(null);
  const introDone = useRef(false);

  const home = useMemo(() => {
    // overview: look at the summit from the side of the route start, slightly above
    const target = summit.clone().setY(summit.y * 0.82);
    let dir = new THREE.Vector3(-0.7, 0, 0.7);
    if (route) dir = route.points[0].clone().sub(summit).setY(0).normalize();
    dir.applyAxisAngle(UP, -0.3);
    const dist = hf.worldSize * 0.33;
    const pos = target.clone().addScaledVector(dir, dist).add(new THREE.Vector3(0, dist * 0.2, 0));
    return { pos, target };
  }, [hf, route, summit]);

  const flyTo = (pos: THREE.Vector3, target: THREE.Vector3, duration = 2.4, lift = 0.25) => {
    tween.current?.kill();
    const c = controls.current;
    const p0 = camera.position.clone();
    const t0 = c.target.clone();
    const d = p0.distanceTo(pos);
    const o = { k: 0 };
    tween.current = gsap.to(o, {
      k: 1,
      duration,
      ease: 'power3.inOut',
      onUpdate: () => {
        const k = o.k;
        camera.position.lerpVectors(p0, pos, k);
        camera.position.y += Math.sin(k * Math.PI) * d * lift; // arc: rise then settle
        c.target.lerpVectors(t0, target, k);
      },
    });
  };

  // intro flight + mode transitions
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (!introDone.current) {
      introDone.current = true;
      camera.position.copy(home.pos).add(new THREE.Vector3(0, hf.worldSize * 0.9, 0)).addScaledVector(home.pos.clone().sub(home.target).setY(0).normalize(), hf.worldSize * 0.5);
      c.target.copy(home.target);
      flyTo(home.pos, home.target, 5.2, 0);
      return;
    }
    if (camMode === 'overview') flyTo(home.pos, home.target, 2.8);
    if (camMode === 'free' && route) {
      const p = route.pointAt(useStore.getState().progress);
      const back = camera.position.clone().sub(p).setLength(4).add(p).add(new THREE.Vector3(0, 1.5, 0));
      flyTo(back, p, 1.8, 0.1);
    }
    if (camMode === 'ascent') tween.current?.kill();
  }, [camMode]);

  useEffect(() => {
    if (!selected || !route) return;
    const w = route.waypoints.find((x) => x.id === selected);
    if (!w) return;
    const tan = route.tangentAt(w.t);
    const side = new THREE.Vector3().crossVectors(tan, UP).normalize();
    const pos = w.pos.clone().addScaledVector(tan, -3.2).addScaledVector(side, 2.2).add(new THREE.Vector3(0, 1.6, 0));
    // frame the waypoint left of centre: the info sheet opens on the right
    const viewDir = w.pos.clone().sub(pos).normalize();
    const right = new THREE.Vector3().crossVectors(viewDir, UP).normalize();
    const wide = window.innerWidth > 860;
    flyTo(pos, w.pos.clone().add(new THREE.Vector3(0, 0.15, 0)).addScaledVector(right, wide ? 1.1 : 0), 2.6, 0.2);
    useStore.getState().set({ progress: w.t });
  }, [selected, route]);

  // per-frame chase cam + terrain collision
  const desired = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);
  const smoothLook = useRef(new THREE.Vector3());
  useFrame((_, dt) => {
    const s = useStore.getState();
    const c = controls.current;
    if (!c) return;
    if (s.camMode === 'ascent' && route) {
      const p = route.pointAt(s.progress, vP);
      const ahead = route.pointAt(Math.min(1, s.progress + 0.03), vAhead);
      const tan = route.tangentAt(s.progress, vTan);
      const side = vSide.crossVectors(tan, UP).normalize();
      const flatTan = vFlat.copy(tan).setY(0).normalize();
      desired.copy(p).addScaledVector(flatTan, -3.4).addScaledVector(side, 1.2);
      desired.y += 1.25;
      const ground = hf.groundY(desired.x, desired.z);
      desired.y = Math.max(desired.y, ground + 0.45);
      const k = 1 - Math.exp(-dt * 2.2);
      camera.position.lerp(desired, k);
      look.copy(p).lerp(ahead, 0.35);
      look.y += 0.2;
      smoothLook.current.lerp(look, k);
      c.target.copy(smoothLook.current);
      camera.lookAt(c.target);
    } else {
      smoothLook.current.copy(c.target);
    }
    // keep the camera above the ground
    const g = hf.groundY(camera.position.x, camera.position.z);
    if (camera.position.y < g + 0.25) camera.position.y = g + 0.25;
    // and inside a sane volume
    const lim = hf.worldSize * 0.85;
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -lim, lim);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -lim, lim);
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.5}
      zoomSpeed={0.8}
      panSpeed={0.6}
      minDistance={0.6}
      maxDistance={hf.worldSize * 0.9}
      maxPolarAngle={Math.PI * 0.495}
      enabled={camMode !== 'ascent'}
      onStart={() => tween.current?.kill()}
    />
  );
}
