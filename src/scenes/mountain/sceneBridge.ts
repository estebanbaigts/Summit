import * as THREE from 'three';
import type { BuiltRoute } from '../../route/buildRoute';
import type { Heightfield } from '../../terrain/Heightfield';

/** Non-reactive handle the DOM UI uses to read the built route / terrain of the open scene. */
export const sceneBridge: {
  route: BuiltRoute | null;
  hf: Heightfield | null;
  summit: THREE.Vector3;
} = {
  route: null,
  hf: null,
  summit: new THREE.Vector3(),
};
