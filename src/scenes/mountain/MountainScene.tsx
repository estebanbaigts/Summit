/**
 * Mountain scene: progressive data loading, terrain, environment, route, weather and
 * camera for one summit. Unmounting it frees all GPU resources of that mountain.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { getMountain } from '../../data/mountains/catalog';
import { loadProfile, loadRoutes } from '../../data/registry';
import type { EnvironmentProfile } from '../../data/types';
import { EnvironmentController } from '../../environment/EnvironmentController';
import { Sky } from '../../environment/Sky';
import { Tents, Vegetation } from '../../environment/Vegetation';
import { buildRoute, type BuiltRoute } from '../../route/buildRoute';
import { RouteVisual } from '../../route/RouteVisual';
import { useStore } from '../../store/useStore';
import { evictHeightfields, Heightfield, loadHeightfield } from '../../terrain/Heightfield';
import { createTerrainMaterial } from '../../terrain/terrainMaterial';
import { createNormalTexture, TerrainMesh } from '../../terrain/TerrainMesh';
import { Clouds, SummitPlume } from '../../weather/Clouds';
import { Precipitation } from '../../weather/Precipitation';
import { CameraRig } from './CameraRig';
import { sceneBridge } from './sceneBridge';

/**
 * One mountain = one scene. Loading is progressive:
 *   1. environment profile + routes (small JS chunks)
 *   2. 256² heightfield (≈128 KB) → terrain visible almost immediately
 *   3. 1024² heightfield (≈2 MB) → full-detail terrain, route computation, vegetation
 * Everything is disposed when leaving (React unmount + explicit GPU disposal).
 */
export default function MountainScene({ id }: { id: string }) {
  const facts = getMountain(id)!;
  const quality = useStore((s) => s.quality);
  const [profile, setProfile] = useState<EnvironmentProfile | null>(null);
  const [hf, setHf] = useState<Heightfield | null>(null);
  const [route, setRoute] = useState<BuiltRoute | null>(null);
  const [full, setFull] = useState(false);
  const { gl } = useThree();

  useEffect(() => {
    let alive = true;
    const set = useStore.getState().set;
    evictHeightfields(id);
    set({ loading: { label: 'Environment', progress: 0.1 } });
    (async () => {
      try {
        const [p, r] = await Promise.all([loadProfile(id), loadRoutes(id)]);
        if (!alive) return;
        setProfile(p);
        useStore.getState().set({ weather: p.defaultWeather, loading: { label: 'Terrain preview', progress: 0.3 } });
        const lo = await loadHeightfield(id, 256);
        if (!alive) return;
        setHf(lo);
        useStore.getState().set({ loading: { label: 'High-resolution elevation model', progress: 0.55 } });
        const hi = await loadHeightfield(id, 1024);
        if (!alive) return;
        // let the low-res scene paint first
        await new Promise((r) => setTimeout(r, 60));
        setHf(hi);
        setFull(true);
        useStore.getState().set({ loading: { label: 'Computing route on the terrain', progress: 0.8 } });
        await new Promise((r) => setTimeout(r, 30));
        const built = r[0] ? buildRoute(hi, r[0]) : null;
        if (!alive) return;
        sceneBridge.route = built;
        sceneBridge.hf = hi;
        setRoute(built);
        useStore.getState().set({ loading: null, routeReady: !!built });
      } catch (e) {
        console.error(e);
        useStore.getState().set({ loading: { label: 'Could not load terrain data', progress: 1 } });
      }
    })();
    return () => {
      alive = false;
      sceneBridge.route = null;
      sceneBridge.hf = null;
      useStore.getState().set({ routeReady: false, loading: null });
    };
  }, [id]);

  const normalTex = useMemo(() => (hf ? createNormalTexture(hf) : null), [hf]);
  const terrain = useMemo(() => {
    if (!profile || !normalTex || !hf) return null;
    const t = createTerrainMaterial(profile, normalTex);
    t.uniforms.uHalf.value = hf.worldSize / 2;
    return t;
  }, [profile, normalTex, hf]);
  useEffect(() => () => normalTex?.dispose(), [normalTex]);
  useEffect(() => () => terrain?.material.dispose(), [terrain]);
  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [hf, route, gl]);

  const summit = useMemo(() => {
    if (!hf) return new THREE.Vector3();
    const [x, z] = hf.latLonToWorld(facts.summit.lat, facts.summit.lon);
    // snap to the local DEM maximum (the DEM is smoother than the real summit)
    let bx = x, bz = z, by = hf.groundY(x, z);
    for (let dx = -0.6; dx <= 0.6; dx += 0.05)
      for (let dz = -0.6; dz <= 0.6; dz += 0.05) {
        const y = hf.groundY(x + dx, z + dz);
        if (y > by) { by = y; bx = x + dx; bz = z + dz; }
      }
    return new THREE.Vector3(bx, by, bz);
  }, [hf, facts]);

  useEffect(() => {
    sceneBridge.summit = summit;
  }, [summit]);

  // highlight ring under the selected waypoint
  useFrame(() => {
    if (!terrain) return;
    const sel = useStore.getState().selectedWaypoint;
    const w = route?.waypoints.find((x) => x.id === sel);
    const hl = terrain.uniforms.uHighlight.value as THREE.Vector3;
    if (w) hl.copy(w.pos);
    else hl.set(0, -2000, 0);
  });

  if (!profile || !hf || !terrain) return <Sky />;

  const low = quality === 'low';
  return (
    <>
      <Sky />
      <EnvironmentController profile={profile} hf={hf} route={route} uniforms={terrain.uniforms} summitLat={facts.summit.lat} />
      <TerrainMesh hf={hf} material={terrain.material} lowQuality={low} />
      {full && <Vegetation hf={hf} profile={profile} route={route} budget={low ? 9000 : 32000} />}
      {route && <Tents hf={hf} route={route} />}
      {route && <RouteVisual route={route} />}
      <Clouds hf={hf} profile={profile} count={low ? 80 : 170} />
      {profile.summitPlume > 0 && <SummitPlume position={summit} strength={profile.summitPlume} count={low ? 40 : 90} />}
      <Precipitation count={low ? 5000 : 16000} />
      <CameraRig hf={hf} route={route} summit={summit} />
    </>
  );
}
