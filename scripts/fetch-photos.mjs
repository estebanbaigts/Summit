// Downloads each mountain's lead photograph from Wikipedia/Wikimedia Commons with its
// author + licence metadata (stored in public/photos/credits.json and shown in the UI).
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'public/photos');
fs.mkdirSync(OUT, { recursive: true });
const regions = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/regions.json'), 'utf8'));
const UA = { 'User-Agent': 'Mozilla/5.0 (SUMMIT educational visualization; build script)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (s) => s.replace(/&#58;/g, ':').replace(/&#160;/g, ' ').replace(/\(talk.*?\)/, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();
const credits = fs.existsSync(path.join(OUT, 'credits.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'credits.json'))) : {};
async function get(url) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { headers: UA });
    if (r.status === 429) { await sleep(4000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    return r;
  }
  throw new Error('rate limited ' + url);
}
for (const [id, r] of Object.entries(regions)) {
  if (credits[id] && fs.existsSync(path.join(OUT, `${id}.jpg`))) continue;
  try {
    const html = await (await get(`https://en.wikipedia.org/wiki/${r.wiki}`)).text();
    const og = html.match(/<meta property="og:image" content="([^"?]+)/)?.[1];
    const infobox = og && (og.match(/\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)\//) ?? og.match(/\/commons\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)$/))?.[1];
    if (!og || !infobox) { console.log(id, 'no image', og); continue; }
    await sleep(1500);
    const file = decodeURIComponent(infobox);
    const fp = await (await get(`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`)).text();
    const author = strip(fp.match(/>Author<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/)?.[1] ?? 'See source');
    const li = fp.indexOf('licensetpl'); const licSec = li < 0 ? '' : fp.slice(li, li + 20000);
    const lic = licSec.match(/\/\/creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)\/([\d.]+)/);
    const pdFirst = /public domain/i.test(licSec) && (!lic || licSec.search(/public domain/i) < licSec.indexOf(lic[0]));
    const licence = pdFirst ? 'Public domain' : lic ? (lic[1] === 'publicdomain' ? 'CC0 / Public domain' : `CC ${lic[2].toUpperCase()} ${lic[3]}`) : /public domain/i.test(licSec) ? 'Public domain' : 'See source';
    const thumb = og.replace(/\/\d+px-/, '/1280px-');
    await sleep(1500);
    let img;
    if (!fs.existsSync(path.join(OUT, `${id}.jpg`))) {
    try { img = await get(thumb); } catch { img = await get(og); }
    fs.writeFileSync(path.join(OUT, `${id}.jpg`), Buffer.from(await img.arrayBuffer())); }
    credits[id] = { file, author: author.slice(0, 120), licence, source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}` };
    console.log(id, '|', file, '|', credits[id].author, '|', licence);
  } catch (e) { console.log(id, 'ERR', e.message); }
  fs.writeFileSync(path.join(OUT, 'credits.json'), JSON.stringify(credits, null, 1));
  await sleep(2000);
}
