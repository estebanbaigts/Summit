import type { EnvironmentProfile, RouteDef } from './types';

/**
 * Lazy registries: heavy per-mountain data is only fetched when its scene opens.
 * Adding a route = add a module under ./routes and one line here.
 */
const routeLoaders: Record<string, () => Promise<{ default: RouteDef[] }>> = {
  everest: () => import('./routes/everest'),
};

export async function loadRoutes(id: string): Promise<RouteDef[]> {
  const l = routeLoaders[id];
  return l ? (await l()).default : [];
}

export async function loadProfile(id: string): Promise<EnvironmentProfile> {
  const { PROFILES } = await import('./environments/profiles');
  return PROFILES[id];
}

export interface TerrainMeta {
  id: string;
  center: [number, number];
  sizeMeters: number;
  levels: Record<string, { min: number; max: number }>;
  sourceZoom: number;
  metersPerPixel: number;
  source: string;
  generated: string;
}
