/**
 * Everest, Southeast Ridge (South Col) route data, with a cited source for every
 * documented coordinate and altitude.
 */
import type { RouteDef, Source } from '../types';

const W = (page: string, label: string): Source => ({ label, url: `https://en.wikipedia.org/wiki/${page}` });
const EVEREST = W('Mount_Everest#Southeast_Ridge', 'Wikipedia: Mount Everest, Southeast Ridge');
const EBC = W('Everest_base_camps', 'Wikipedia: Everest base camps');
const ICEFALL = W('Khumbu_Icefall', 'Wikipedia: Khumbu Icefall');
const CWM = W('Western_Cwm', 'Wikipedia: Western Cwm');
const COL = W('South_Col', 'Wikipedia: South Col');
const STEP = W('Hillary_Step', 'Wikipedia: Hillary Step');

/**
 * Southeast Ridge (South Col) route.
 *
 * Documented anchors (coordinates + altitudes) come from the cited pages.
 * Camps I to III, the Balcony and the South Summit have documented altitudes but no
 * published coordinates in those sources: SUMMIT places them on the computed path where the
 * calibrated DEM altitude reaches the documented value ("approximate position").
 * The line between anchors is a least-cost path on the elevation model: a visual
 * approximation of the real line, NOT a navigation track.
 */
export const everestSouthCol: RouteDef = {
  id: 'everest-south-col',
  name: 'Southeast Ridge',
  side: 'Nepal · South side',
  summary:
    'The route of the first ascent in 1953: from the Khumbu Glacier through the Icefall, up the Western Cwm and the Lhotse Face to the South Col, then along the Southeast Ridge to the summit.',
  sources: [EVEREST, EBC, ICEFALL, CWM, COL, STEP],
  waypoints: [
    {
      id: 'ebc',
      name: 'Everest Base Camp (South)',
      kind: 'basecamp',
      elevation: 5364,
      elevationSource: EBC,
      position: { kind: 'documented', lat: 28.00722, lon: 86.85944, source: EBC },
      description:
        'Tent city on the rubble-covered Khumbu Glacier, reached after a six-to-eight-day trek from Lukla. Climbers spend weeks here acclimatising while the route through the Icefall is fixed with ropes and ladders.',
      conditions: 'Moving glacier under rock debris; roughly half the oxygen available at sea level; cold nights, intense sun by day.',
      hazards: ['Altitude sickness', 'Avalanche run-out from surrounding faces'],
      tents: 46,
    },
    {
      id: 'icefall',
      name: 'Khumbu Icefall',
      kind: 'glacier',
      elevation: 5486,
      elevationSource: ICEFALL,
      position: { kind: 'documented', lat: 27.99583, lon: 86.87278, source: ICEFALL },
      description:
        'The Khumbu Glacier spills from the Western Cwm in a chaos of seracs, crevasses and shifting blocks of ice. Climbers cross it before dawn, when the cold glues the ice in place.',
      conditions: 'Constantly moving ice; collapse risk rises as the day warms.',
      hazards: ['Serac collapse', 'Crevasses', 'Avalanches'],
    },
    {
      id: 'c1',
      name: 'Camp I',
      kind: 'camp',
      elevation: 6065,
      elevationSource: EVEREST,
      position: { kind: 'altitude-match', between: ['icefall', 'cwm'] },
      description: 'Pitched above the Icefall at the mouth of the Western Cwm, among huge lateral crevasses.',
      conditions: 'Glacier camp exposed to radiant heat by day and deep cold at night.',
      hazards: ['Crevasses'],
      tents: 18,
    },
    {
      id: 'cwm',
      name: 'Western Cwm',
      kind: 'glacier',
      elevation: null,
      elevationSource: CWM,
      position: { kind: 'documented', lat: 27.98083, lon: 86.89806, source: CWM },
      description:
        'A flat, gently rising glacial valley, the "Valley of Silence". Central crevasses force climbers to the far right, close to the base of Nuptse (the "Nuptse corner").',
      conditions: 'Sheltered from the wind by the surrounding walls; on clear, windless days it can become unbearably hot.',
      hazards: ['Crevasses', 'Heat exhaustion', 'Avalanches from Nuptse'],
    },
    {
      id: 'c2',
      name: 'Camp II · Advanced Base Camp',
      kind: 'camp',
      elevation: 6500,
      elevationSource: EVEREST,
      position: { kind: 'altitude-match', between: ['cwm', 'c4'] },
      description: 'Advanced Base Camp at the head of the Western Cwm, at the foot of the Lhotse Face.',
      conditions: 'Glacier camp below the 1,100 m ice wall of the Lhotse Face.',
      tents: 24,
    },
    {
      id: 'c3',
      name: 'Camp III · Lhotse Face',
      kind: 'camp',
      elevation: 7470,
      elevationSource: EVEREST,
      position: { kind: 'altitude-match', between: ['c2', 'c4'] },
      description:
        'A small ledge cut into the Lhotse Face, reached on fixed ropes. Above it, the Yellow Band (marble, phyllite and semischist) and the anvil-shaped Geneva Spur lead to the South Col.',
      conditions: 'Steep blue ice, exposed to wind and falling ice; most climbers begin using supplementary oxygen around here.',
      hazards: ['Falls on steep ice', 'Rockfall / icefall'],
      tents: 10,
    },
    {
      id: 'c4',
      name: 'Camp IV · South Col',
      kind: 'camp',
      elevation: 7920,
      elevationSource: EVEREST,
      position: { kind: 'documented', lat: 27.975, lon: 86.932083, source: COL },
      description:
        'The wind-scoured saddle between Everest and Lhotse, the entry to the "death zone". Summit pushes usually leave around midnight.',
      conditions: 'Above ~8,000 m the body can no longer acclimatise; violent winds sweep the col.',
      hazards: ['Hypoxia', 'Frostbite', 'Extreme wind'],
      tents: 12,
    },
    {
      id: 'balcony',
      name: 'The Balcony',
      kind: 'passage',
      elevation: 8400,
      elevationSource: EVEREST,
      position: { kind: 'altitude-match', between: ['c4', 'step'] },
      description:
        'A small platform on the Southeast Ridge where climbers rest at dawn. An automatic weather station (Balcony Station, ~8,430 m) operates nearby.',
      conditions: 'Death zone; first light, deep cold, view over the peaks to the south and east.',
      hazards: ['Hypoxia', 'Cold'],
    },
    {
      id: 'southsummit',
      name: 'South Summit',
      kind: 'passage',
      elevation: 8750,
      elevationSource: EVEREST,
      position: { kind: 'altitude-match', between: ['balcony', 'step'] },
      description: 'A small table-sized dome of ice and snow. Beyond it starts the knife-edge "Cornice traverse".',
      conditions: 'Extreme exposure: the Southwest Face drops ~2,400 m on one side, the Kangshung Face ~3,050 m on the other.',
      hazards: ['Cornices', 'Exposure'],
    },
    {
      id: 'step',
      name: 'Hillary Step',
      kind: 'passage',
      elevation: 8790,
      elevationSource: STEP,
      position: { kind: 'documented', lat: 27.9871066, lon: 86.9256306, source: STEP },
      description:
        'A 12 m vertical rock step, the last real technical challenge of the route, first climbed by Hillary and Tenzing. The rock face was destroyed by the April 2015 Nepal earthquake; the spot remains a bottleneck on the fixed ropes.',
      conditions: 'Mixed rock and snow on an extremely exposed ridge.',
      hazards: ['Queues on fixed ropes', 'Exposure'],
    },
    {
      id: 'summit',
      name: 'Summit',
      kind: 'summit',
      elevation: 8849,
      elevationSource: W('Mount_Everest', 'Wikipedia: Mount Everest'),
      position: { kind: 'documented', lat: 27.98833, lon: 86.92528, source: W('Mount_Everest', 'Wikipedia: Mount Everest') },
      description: 'The highest point on Earth, reached from the Hillary Step on moderately angled, heavily corniced snow slopes.',
      conditions: 'About one third of sea-level atmospheric pressure; the summit pyramid is often in the jet stream.',
      hazards: ['Hypoxia', 'Descent exhaustion', 'Weather'],
    },
  ],
};

export default [everestSouthCol];
