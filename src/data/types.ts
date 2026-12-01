// SUMMIT data model
//
// Every piece of information carries an explicit provenance so the UI can always
// tell the visitor what is documented, what is approximate and what is simulated.

export type Continent =
  | 'Asia'
  | 'Africa'
  | 'Europe'
  | 'North America'
  | 'South America'
  | 'Antarctica'
  | 'Oceania';

/** Editorial morphology classes used by the catalogue filter. */
export type Morphology = 'Pyramidal peak' | 'Glaciated massif' | 'Volcano' | 'Rock massif';

/**
 * Editorial difficulty of the *standard route*, on SUMMIT's own 4-step scale.
 * It is a reading aid for the catalogue, not an official alpine grade.
 */
export type Difficulty = 1 | 2 | 3 | 4;
export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  1: 'Trek · non-technical',
  2: 'High altitude · glacier / scree',
  3: 'Technical alpine',
  4: 'Extreme altitude & objective hazard',
};

export type Provenance =
  | 'documented' // published value / position, with a source
  | 'approximate' // position estimated (e.g. documented altitude matched on the DEM)
  | 'computed' // derived by SUMMIT (path on DEM, lapse-rate temperature, …)
  | 'simulated' // fictional, controlled by the experience
  | 'live'; // real-time measurement / forecast from an API
export interface Source {
  label: string;
  url: string;
}

export interface MountainFacts {
  id: string;
  name: string;
  localNames?: string;
  elevation: number; // metres, documented
  elevationNote?: string;
  countries: string[];
  continent: Continent;
  range: string;
  massif: string;
  summit: { lat: number; lon: number }; // documented summit coordinates
  morphology: Morphology;
  difficulty: Difficulty;
  difficultyNote: string;
  terrain: string[];
  climate: string;
  season: string;
  firstAscent: string;
  routes: { name: string; status: 'integrated' | 'catalogued'; note?: string }[];
  tagline: string;
  experience: 'full' | 'preview';
  sources: Source[];
}

// Routes

export type WaypointKind =
  | 'start'
  | 'basecamp'
  | 'camp'
  | 'refuge'
  | 'passage'
  | 'glacier'
  | 'summit';

export type WaypointPosition =
  | { kind: 'documented'; lat: number; lon: number; source: Source }
  /** Placed on the computed path where the DEM reaches the documented altitude. */
  | { kind: 'altitude-match'; between: [string, string] };

export interface Waypoint {
  id: string;
  name: string;
  kind: WaypointKind;
  elevation: number | null; // documented altitude in metres (null = not documented, read from DEM)
  elevationSource: Source;
  position: WaypointPosition;
  description: string;
  conditions: string; // environmental conditions, editorial summary
  hazards?: string[];
  /** Small cluster of illustrative tents is drawn at this waypoint. */
  tents?: number;
}

export interface RouteDef {
  id: string;
  name: string;
  side: string;
  summary: string;
  sources: Source[];
  waypoints: Waypoint[];
  /**
   * Optional documented coordinates the computed path must pass through between two
   * waypoints (e.g. a named glacier feature). Keyed by "fromId>toId".
   */
  via?: Record<string, { lat: number; lon: number; label: string }[]>;
}

// Environment

export type GroundKind =
  | 'cultivated'
  | 'rainforest'
  | 'forest'
  | 'boreal'
  | 'heath'
  | 'meadow'
  | 'steppe'
  | 'desert'
  | 'scree'
  | 'ash'
  | 'rock'
  | 'snow';

export interface BiomeBand {
  name: string;
  /** Altitude (m) where this band is fully established. */
  from: number;
  ground: GroundKind;
  color: string;
  /** Optional colour variation used by the shader noise. */
  color2?: string;
  description: string;
}

export type VegetationKind = 'conifer' | 'broadleaf' | 'shrub' | 'groundsel' | 'tussock' | 'boulder' | 'birch';

export interface VegetationRule {
  kind: VegetationKind;
  min: number;
  max: number;
  maxSlopeDeg: number;
  /** Instances per km² at the centre of the range. */
  density: number;
  color: string;
  scale: [number, number];
}

export type WeatherKind = 'clear' | 'cloudy' | 'fog' | 'snow' | 'blizzard' | 'wind' | 'storm';

export interface EnvironmentProfile {
  id: string;
  mood: string;
  bands: BiomeBand[];
  vegetation: VegetationRule[];
  /** Altitude above which slopes keep a snow cover in fair weather (m). */
  snowline: number;
  /** Altitude above which flat terrain is rendered as glacier ice (m), null = none. */
  glacierLine: number | null;
  rock: [string, string];
  snowTint: string;
  /** 0 = humid, 1 = arid (dust, warm mineral light). */
  aridity: number;
  /** Strength of volcanic ash / dark cinder colouring. */
  volcanic: number;
  light: {
    lowWarm: string; // sun tint at the lowest altitude
    highCold: string; // sun tint near the summit
    skyLow: string;
    skyHigh: string;
    exposure: number;
  };
  /** Mist layer altitude (m): valley fog sits around here. */
  valleyMist: number;
  /** Simulated climate model, used only in WEATHER SIMULATION mode. */
  climate: {
    refAltitude: number;
    refTempC: number; // simulated mean daytime temperature at refAltitude in season
    lapseRate: number; // °C per 1000 m
    baseWindKmh: number;
    windGainPerKm: number; // extra km/h per km above refAltitude
  };
  weather: WeatherKind[];
  defaultWeather: WeatherKind;
  /** Large cloud deck altitude (m) used in cloudy presets. */
  cloudDeck: number;
  /** Summit wind plume (e.g. Everest jet-stream banner). */
  summitPlume: number;
}
