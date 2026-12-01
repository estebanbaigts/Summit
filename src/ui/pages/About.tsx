/**
 * About page: methodology, data provenance legend, sources, photo credits and limits.
 */
import gsap from 'gsap';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MOUNTAINS } from '../../data/mountains/catalog';
import { everestSouthCol } from '../../data/routes/everest';
import { Tag, PROV_HELP } from '../MountainHUD';
import { loadCredits } from './Catalog';
import { useSmoothScroll } from './useSmoothScroll';
import type { Provenance } from '../../data/types';

export default function About() {
  const wrap = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useSmoothScroll(wrap, content);
  const [credits, setCredits] = useState<Record<string, { file: string; author: string; licence: string; source: string }>>({});
  useEffect(() => {
    loadCredits().then(setCredits).catch(() => {});
  }, []);
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.page__head .split-line > span', { yPercent: 110, duration: 1.3, ease: 'power4.out', stagger: 0.08 });
      gsap.from('.prose > *', { opacity: 0, y: 20, duration: 0.9, stagger: 0.04, delay: 0.3, ease: 'power3.out' });
    }, wrap);
    return () => ctx.revert();
  }, []);

  return (
    <div className="page" ref={wrap}>
      <div className="page__inner" ref={content}>
        <div className="page__head">
          <div>
            <div className="eyebrow">About · method · sources</div>
            <h2>
              <span className="split-line"><span>Real ground,</span></span>
              <span className="split-line"><span><em className="serif" style={{ color: 'var(--glacier-2)' }}>honest maps.</em></span></span>
            </h2>
          </div>
          <p>SUMMIT is an experience of discovery and visualisation. It is not a navigation or safety tool for mountaineers, and its route lines are not instructions for a real ascent.</p>
        </div>

        <div className="prose">
          <h3>What you are looking at</h3>
          <div className="legend">
            {(['documented', 'approximate', 'computed', 'simulated', 'live'] as Provenance[]).map((p) => (
              <div key={p}><Tag p={p} /><p style={{ margin: '8px 0 0' }}>{PROV_HELP[p]}.</p></div>
            ))}
          </div>

          <h3>Terrain</h3>
          <p>
            Each mountain is rebuilt from the <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">AWS Open Data Terrain Tiles</a> (Terrarium encoding, a
            composite of SRTM, GMTED2010, ETOPO1, USGS NED and other public elevation models). A build script stitches the tiles and resamples them onto a 1024 × 1024 metric grid
            centred on the massif (15 to 43 m per cell depending on the mountain), plus a 256 × 256 preview grid loaded first. Heights are drawn at true scale, with no vertical exaggeration.
          </p>
          <p>
            At this resolution sharp summits are smoothed: the model peaks at 8,749 m for Everest (8,849 m documented). Altitudes shown along routes are therefore calibrated on documented
            points. In Antarctica the source data are coarse: the Vinson Massif preview reaches only ~3,370 m in the model (4,892 m documented) and its relief is not representative.
          </p>
          <p>
            Rock, snow, glacier ice, crevasses, vegetation zones and valley mist are procedural (GPU shaders driven by altitude, slope and noise, tuned per mountain). Glaciers and snow cover are
            artistic approximations, not mapped extents. Vegetation and the tents at camps are illustrative.
          </p>

          <h3>Routes</h3>
          <p>
            The Southeast Ridge of Everest uses documented coordinates for Base Camp, the Khumbu Icefall, the Western Cwm, the South Col, the Hillary Step and the summit, and documented
            altitudes for every stage. Camps I to III, the Balcony and the South Summit have no published coordinates in these sources: SUMMIT places them on the computed line where the
            calibrated model reaches their documented altitude, and labels them <Tag p="approximate">approximate</Tag>. Between anchors the line is a least-cost path on the elevation
            model (A*, penalising steep slopes): a plausible visual approximation of the real line, which in reality shifts every season with the ice.
          </p>
          <ul>
            {everestSouthCol.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>)}
          </ul>

          <h3>Weather</h3>
          <p>
            <Tag p="simulated">Simulation</Tag> is a fictional, controllable state (clear, overcast, fog, snow, high wind, blizzard, thunderstorm) with temperatures from a simple
            lapse-rate model tuned to each mountain's climbing season. <Tag p="live">Live</Tag> uses the <a href="https://open-meteo.com" target="_blank" rel="noreferrer">Open-Meteo</a> forecast
            API for the coordinates of each stage, corrected to its altitude, with the model timestamp shown. These are numerical-model values, not on-site observations, and the scene's sun then
            follows local solar time.
          </p>

          <h3>Summit facts</h3>
          <ul>
            {MOUNTAINS.map((m) => (
              <li key={m.id}>{m.name}: {m.sources.map((s, i) => <span key={s.url}>{i ? ' · ' : ''}<a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></span>)}</li>
            ))}
          </ul>
          <p>The difficulty scale (1 to 4) and the morphology classes are SUMMIT's editorial reading aids, not official grades.</p>

          <h3>Photographs</h3>
          <table className="credits">
            <tbody>
              {MOUNTAINS.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{credits[m.id]?.author ?? '…'}</td>
                  <td>{credits[m.id]?.licence ?? ''}</td>
                  <td>{credits[m.id] && <a href={credits[m.id].source} target="_blank" rel="noreferrer">Wikimedia Commons</a>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">Globe: NASA Blue Marble, topography, water mask and night lights (public domain), via the three-globe example assets. Relief thumbnails are rendered from the elevation model.</p>

          <h3>Built with</h3>
          <p>React, TypeScript, Vite, Three.js, React Three Fiber, Drei, custom GLSL, GSAP + ScrollTrigger, Lenis and Zustand. Chunked terrain with 4 LOD levels, instanced vegetation,
            GPU particles, progressive loading per mountain, and a WebGL-free fallback.</p>
          <p className="note">Keyboard in exploration: Space: play or pause the ascent · ← →: previous or next stage · H: hide the interface · Esc: back to the mountain overview.</p>
        </div>
      </div>
    </div>
  );
}
