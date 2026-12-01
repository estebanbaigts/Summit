# SUMMIT, The World Above

**🌐 Voir le site en ligne : [https://estebanbaigts.github.io/Summit/](https://estebanbaigts.github.io/Summit/)**

Expérience WebGL immersive d'exploration des grands sommets, construite sur des **données d'élévation réelles**.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build && npm run preview
```

Liens directs : `#/` (globe), `#/mountains`, `#/expeditions`, `#/about`, `#/mountain/everest`.

## État actuel (phase 1)

| Élément | Statut |
|---|---|
| Globe 3D (Blue Marble, relief, lumières nocturnes, atmosphère, 12 marqueurs, survol avec photo, plongée cinématique) | ✅ |
| Catalogue des 12 sommets + filtres (continent, altitude, difficulté, type), photos Wikimedia Commons créditées | ✅ |
| **Everest, expérience complète** : terrain réel, voie du col Sud (11 étapes), mode ascension, curseur d'altitude, profil, fiches, météo simulée + live | ✅ |
| 11 autres sommets : terrain réel + profil environnemental propre, **aperçu sans itinéraire** (signalé dans l'UI) | ✅ aperçu |
| Itinéraires des 11 autres sommets | ⏳ phase 2 (données à sourcer) |

## Architecture

```
scripts/
  build-terrain.mjs     MNT : tuiles AWS Terrain Tiles → grilles 1024² et 256² (Uint16) + relief PNG
  bin-to-png.mjs        encode les grilles en PNG sans perte (R = octet haut, G = octet bas)
  fetch-photos.mjs      photo principale Wikipédia/Commons + auteur + licence (credits.json)
src/
  data/                 DONNÉES (aucun code de rendu)
    types.ts            modèle + provenance (documented / approximate / computed / simulated / live)
    regions.json        cadrage MNT par sommet (source unique pour le script et l'app)
    mountains/catalog.ts  faits sourcés des 12 sommets (chargés avec le globe)
    environments/profiles.ts  identité environnementale par sommet (chargée à la demande)
    routes/everest.ts   itinéraire documenté (chargé à la demande)
    registry.ts         chargeurs paresseux
  terrain/              Heightfield (géo ↔ monde), TerrainMesh (chunks + LOD), terrainMaterial (GLSL)
  route/                pathfinding (A* sur MNT), buildRoute (calibration, placement), RouteVisual
  environment/          envState, EnvironmentController (altitude × météo × heure), Sky, Vegetation
  weather/              presets, liveWeather (Open-Meteo), Clouds + panache, Precipitation
  scenes/               globe/GlobeScene, mountain/MountainScene + CameraRig
  ui/                   Nav, GlobeHUD, Transition, MountainHUD, pages (Catalog, Expeditions, About), NoWebGL, WindAudio
  store/useStore.ts     Zustand + routage par hash
```

### Rendu du relief
- Grille 1024² (15-43 m/cellule), échelle verticale réelle (1 unité = 100 m).
- 8×8 chunks, chacun en `THREE.LOD` à 4 niveaux (pas 1/2/4/8), jupes anti-fissures sans ombre portée.
- Normales pleine résolution en texture ; masques matière sur une mip floutée (normale « macro »).
- Shader : bandes écologiques fondues par bruit → roche (pente + strates) → glacier + crevasses → neige (altitude, pente, neige fraîche météo) → brume de vallée + brouillard + fondu de bord.
- Chargement progressif : 256² d'abord, puis 1024² (PNG sans perte, décodés sans conversion de couleur).

### Itinéraires
1. Points d'ancrage aux **coordonnées documentées** (sources citées dans les données).
2. Chemin à moindre coût (A*, pénalité de pente) entre ancrages → suit glaciers, vallées, arêtes.
3. Altitude **calibrée** : MNT + correction interpolée pour coïncider avec les altitudes documentées.
4. Étapes sans coordonnées publiées (Camps I-III, Balcon, Sommet Sud) : placées là où l'altitude calibrée atteint l'altitude documentée → marquées *approximate*.

### Environnement & météo
Chaque image : altitude de l'explorateur (curseur d'itinéraire, ou caméra en aperçu) × état météo (interpolé) × soleil (latitude, date de saison, heure solaire) × profil du sommet → lumière, ciel, brouillard, brume, vent, neige au sol, nuages, panache sommital, éclairs.
- **WEATHER SIMULATION** : fictive, étiquetée *simulated*.
- **LIVE WEATHER** : Open-Meteo pour chaque étape (coordonnées + altitude), horodatage du modèle affiché, étiquetée *live*.

### Ajouter un sommet
1. `src/data/regions.json` puis `npm run data:terrain -- <id>` et `node scripts/fetch-photos.mjs`
2. faits dans `catalog.ts`, profil dans `profiles.ts`
3. itinéraire sourcé dans `src/data/routes/<id>.ts` + une ligne dans `registry.ts` → l'expérience complète s'active.

## Performance (objectif 60 fps, plancher 40 fps)
- `src/perf/FrameGovernor.tsx` mesure le fps réel chaque seconde et ajuste la résolution de rendu (0,7× à 2×) : sous 50 fps un cran de moins, sous 40 fps deux crans, au-dessus de 57 fps pendant 3 s un cran de plus. Si la résolution minimale ne suffit pas, la scène passe en qualité basse.
- Qualité basse : LOD du terrain plus grossier, moins de végétation, carte d'ombre 1024, moins de nuages et de particules.
- Carte d'ombre recalculée seulement quand le soleil ou la zone visée bougent (scène statique).
- Shader du terrain allégé (bruits à 1 à 3 octaves), aucune allocation d'objet dans les boucles par image, instancing pour la végétation, nuages et neige animés sur GPU.

## Limites connues (affichées dans About)
- Le MNT lisse les sommets aigus (Everest : 8 749 m dans le modèle contre 8 849 m documentés) ; des zones de vides SRTM comblées créent des facettes près du sommet.
- **Vinson** : données antarctiques grossières (≈3 370 m dans le modèle) ; le relief n'est pas représentatif.
- Glaciers, neige, végétation et tentes sont procéduraux/illustratifs, pas cartographiés.
- Ce n'est pas un outil de navigation ou de sécurité.

## Prochaines étapes proposées
Phase 2 : itinéraires sourcés (Kilimandjaro/Machame, Mont Blanc/Goûter, Denali/West Buttress, Aconcagua/Normale…), imagerie satellite optionnelle, post-traitement (bloom, SSAO), ombres de nuages, MNT plus fin (z14) près des itinéraires.
