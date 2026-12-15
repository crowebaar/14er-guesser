#!/usr/bin/env node
/**
 * Builds src/data/facts.json: the post-round "about this peak" card for every 14er.
 * Source: English Wikipedia (text CC BY-SA 4.0) and Wikimedia Commons (photos, each under
 * its own licence, recorded with author and licence for on-page credit).
 *
 *   npm run build:facts
 *
 * Per peak: the article's lead section (the story), selected infobox fields (elevation,
 * prominence, isolation, first ascent, easiest route), and the infobox photo.
 * Every article is checked against peaks.json: its coordinates must lie within
 * MAX_OFFSET_KM of ours, so a same-named mountain elsewhere can never slip in.
 *
 * Requests are few (batched, ≤50 titles) and spaced out; HTTP 429 honours Retry-After.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PEAKS = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/peaks.json'), 'utf8'));
const OUT = path.join(ROOT, 'src/data/facts.json');
const UA = '14er-guesser-build/1.0 (static site data build; batched, rate-limited)';
const WP = 'https://en.wikipedia.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const MAX_OFFSET_KM = 1.5;
const THUMB_WIDTH = 960;
const STORY_CHARS = 900;

/**
 * Article titles that differ from the peak's name (disambiguated names). Everything else
 * is looked up by name and must still pass the coordinate check.
 */
const TITLE = {
  'mount-lincoln': 'Mount Lincoln (Colorado)',
  'castle-peak': 'Castle Peak (Colorado)',
  'mount-wilson': 'Mount Wilson (Colorado)',
  'mount-cameron': 'Mount Cameron (Colorado)',
  'mount-oxford': 'Mount Oxford (Colorado)',
  'mount-columbia': 'Mount Columbia (Colorado)',
  'capitol-peak': 'Capitol Peak (Colorado)',
  'humboldt-peak': 'Humboldt Peak (Colorado)',
  'pyramid-peak': 'Pyramid Peak (Colorado)',
};

/**
 * Articles whose own coordinates are wrong while the article is the right one, checked by
 * hand. Mount of the Holy Cross: as of 2026-12 its infobox gives 38.4410 N 105.2424 W
 * (near Cañon City, ~156 km away) although its NGS reference is station MT HOLY CROSS ET.
 */
const COORD_EXEMPT = new Set(['mount-of-the-holy-cross']);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
/** Raw responses are cached so the parsing can be re-run without new requests (--refresh to refetch). */
const CACHE = path.join(ROOT, 'node_modules/.cache/build-facts');
const REFRESH = process.argv.includes('--refresh');

async function api(base, params) {
  const url = `${base}?${new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params })}`;
  const key = path.join(CACHE, createHash('sha1').update(url).digest('hex') + '.json');
  if (!REFRESH && fs.existsSync(key)) return JSON.parse(fs.readFileSync(key, 'utf8'));
  const j = await fetchApi(url);
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(key, JSON.stringify(j));
  return j;
}

async function fetchApi(url) {
  for (let attempt = 1; attempt <= 12; attempt++) {
    const wait = last + 3000 - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
    if (res.status === 429 || res.status >= 500) {
      const ra = Number(res.headers.get('retry-after')) || 30;
      console.warn(`  ${res.status}; retrying in ${ra + 5}s (attempt ${attempt})`);
      await sleep((ra + 5) * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    const j = await res.json();
    if (j.error) {
      if (j.error.code === 'maxlag') { await sleep(10000); continue; }
      throw new Error(`${j.error.code}: ${j.error.info}`);
    }
    return j;
  }
  throw new Error(`gave up: ${url}`);
}

function km(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

// ---------- wikitext → plain text (infobox values only) ----------

/** Split "{{name|a|b}}" arguments at top-level pipes. */
function splitTop(s) {
  const out = [];
  let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if (two === '}}' || two === ']]') { depth--; cur += two; i++; continue; }
    if (s[i] === '|' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += s[i];
  }
  out.push(cur);
  return out;
}

function template(inner) {
  const [rawName, ...args] = splitTop(inner);
  const name = rawName.trim().toLowerCase();
  const pos = args.filter((a) => !/^\s*[\w-]+\s*=/.test(a)).map((a) => a.trim());
  if (name === 'cvt' || name === 'convert') return `${pos[0]} ${pos[1]}`;
  if (name === 'yds') return `class ${pos[0]}`;
  if (name === 'ubl' || name === 'unbulleted list' || name === 'plainlist' || name === 'flatlist') return pos.join('; ');
  if (name === 'nowrap' || name === 'nobr') return pos.join(' ');
  if (name === 'circa' || name === 'c.') return `c. ${pos[0]}`;
  if (name === 'abbr') return pos[0] ?? '';
  return ''; // citations, maps, coords, etc.
}

function clean(s) {
  if (!s) return '';
  let t = s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/<br\s*\/?>/gi, '; ');
  // Innermost templates first, repeatedly.
  for (let i = 0; i < 10 && t.includes('{{'); i++) t = t.replace(/\{\{([^{}]*)\}\}/g, (_, x) => template(x));
  t = t
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1')
    .replace(/'''?/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*;\s*(;\s*)*/g, '; ')
    .replace(/:\s*;\s*/g, ': ')
    .replace(/^[;,\s]+|[;,\s]+$/g, '');
  return t;
}

/** Raw value of one infobox parameter (up to the next top-level "| key =" line). */
function infoboxField(wikitext, key) {
  const start = wikitext.search(/\{\{\s*Infobox mountain/i);
  if (start < 0) return '';
  let depth = 0, end = start;
  for (let i = start; i < wikitext.length; i++) {
    const two = wikitext.slice(i, i + 2);
    if (two === '{{') { depth++; i++; } else if (two === '}}') { depth--; i++; if (depth === 0) { end = i + 1; break; } }
  }
  const box = wikitext.slice(start + 2, end - 2);
  const parts = splitTop(box);
  for (const p of parts) {
    const m = p.match(/^\s*([\w ]+?)\s*=([\s\S]*)$/);
    if (m && m[1].toLowerCase() === key) return m[2].trim();
  }
  return '';
}

/** First value of a quantity given as `key`, `key_ft` or `key_m` (likewise `_mi` / `_km`). */
function quantity(wt, key, [big, small], parse) {
  const plain = clean(infoboxField(wt, key));
  if (plain) return parse(plain);
  const a = clean(infoboxField(wt, `${key}_${big}`));
  if (a) return parse(`${a} ${big}`);
  const b = clean(infoboxField(wt, `${key}_${small}`));
  return b ? parse(`${b} ${small}`) : null;
}

/** Infobox {{coord|…}} (decimal or DMS) → {lat, lon}; fallback when the API has none. */
function infoboxCoord(wt) {
  const m = infoboxField(wt, 'coordinates').match(/\{\{\s*coord\s*\|([^}]*)\}\}/i);
  if (!m) return null;
  const parts = m[1].split('|').map((x) => x.trim());
  const iNS = parts.findIndex((x) => x === 'N' || x === 'S');
  const iEW = parts.findIndex((x) => x === 'E' || x === 'W');
  const dms = (xs) => xs.reduce((acc, x, i) => acc + Number(x) / 60 ** i, 0);
  if (iNS < 0 || iEW < 0) return null;
  const lat = dms(parts.slice(0, iNS)) * (parts[iNS] === 'S' ? -1 : 1);
  const lon = dms(parts.slice(iNS + 1, iEW)) * (parts[iEW] === 'W' ? -1 : 1);
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}

/** Commons "Artist" field → a short, readable credit. */
function credit(artist) {
  const a = stripHtml(artist)
    .replace(/\(talk\s*·\s*contribs\)/gi, '')
    .replace(/\(talk\)/gi, '')
    .replace(/\s+\d{1,2}:\d{2}, \d{1,2} \w+ \d{4}\s*\(UTC\)/g, '')
    .replace(/^Original uploader was\s+/i, '')
    .replace(/(Unknown author)\1+/i, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return !a || /^No machine-readable author/i.test(a) ? null : a;
}

/** "14,259.9 ft" / "2940 ft (896 m)" → feet. */
function feet(text) {
  const m = text.replace(/,/g, '').match(/([\d.]+)\s*(ft|feet|foot|m|metres|meters)\b/i);
  if (!m) return null;
  const v = Number(m[1]);
  return /^m/i.test(m[2]) ? v / 0.3048 : v;
}

/** "43.6 mi (70.2 km)" → miles. */
function miles(text) {
  const m = text.replace(/,/g, '').match(/([\d.]+)\s*(mi|miles|km|kilometres|kilometers)\b/i);
  if (!m) return null;
  const v = Number(m[1]);
  return /^k/i.test(m[2]) ? v / 1.609344 : v;
}

function fourteenerRank(listing) {
  const m = clean(listing).match(/Colorado fourteeners?\s*(\d+)(?:st|nd|rd|th)/i);
  return m ? Number(m[1]) : null;
}

/** Lead section, cut at a paragraph (else sentence) boundary near STORY_CHARS. */
function story(extract) {
  const paras = extract.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  let out = '';
  for (const p of paras) {
    if (out && out.length + p.length > STORY_CHARS) break;
    out += (out ? '\n\n' : '') + p;
  }
  if (out.length > STORY_CHARS * 1.4) {
    const cut = out.slice(0, STORY_CHARS);
    out = cut.slice(0, cut.lastIndexOf('. ') + 1) || cut;
  }
  return out;
}

const stripHtml = (s) => (s ?? '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();

async function main() {
  const wanted = PEAKS.map((p) => ({ peak: p, title: TITLE[p.id] ?? p.name }));
  const byTitle = new Map();
  const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

  // 1. Resolve titles (redirects), coordinates, wikitext, lead image — 50 titles per request.
  for (const group of chunks(wanted, 50)) {
    console.log(`pages: ${group.length}`);
    const j = await api(WP, {
      action: 'query', redirects: '1', titles: group.map((w) => w.title).join('|'),
      prop: 'coordinates|revisions|pageimages|info', rvprop: 'content', rvslots: 'main',
      piprop: 'name', inprop: 'url', colimit: 'max',
    });
    const alias = new Map();
    for (const n of j.query.normalized ?? []) alias.set(n.from, n.to);
    for (const r of j.query.redirects ?? []) alias.set(r.from, r.to);
    const resolve = (t) => { let x = t; for (let i = 0; i < 3 && alias.has(x); i++) x = alias.get(x); return x; };
    const pages = new Map(j.query.pages.map((p) => [p.title, p]));
    for (const w of group) {
      const final = resolve(w.title);
      const pg = pages.get(final);
      if (!pg || pg.missing) throw new Error(`${w.peak.id}: no article "${w.title}"`);
      byTitle.set(w.peak.id, { ...w, final, page: pg });
    }
  }

  // 2. Lead extracts, 20 per request (API limit for exintro).
  const extracts = new Map();
  const finals = [...new Set([...byTitle.values()].map((x) => x.final))];
  for (const group of chunks(finals, 20)) {
    console.log(`extracts: ${group.length}`);
    let cont = {};
    do {
      const j = await api(WP, { action: 'query', titles: group.join('|'), prop: 'extracts', exintro: '1', explaintext: '1', exlimit: 'max', ...cont });
      for (const p of j.query.pages) if (p.extract) extracts.set(p.title, p.extract);
      cont = j.continue ?? null;
    } while (cont);
  }

  // 3. Build per-peak facts and collect the photos to credit.
  const facts = {};
  const files = new Set();
  const problems = [];
  for (const { peak, final, page } of byTitle.values()) {
    const wt = page.revisions?.[0]?.slots?.main?.content ?? '';
    const co = page.coordinates?.[0] ?? infoboxCoord(wt);
    const off = co ? km(peak.coordinates, { lat: co.lat, lon: co.lon }) : Infinity;
    // Unranked sub-peaks that redirect to the article of a ranked 14er (North Maroon →
    // Maroon Bells, Conundrum → Castle Peak, North Eolus → Mount Eolus) get the parent's
    // story and photo, but not its stats.
    const sharers = [...byTitle.values()].filter((o) => o.final === final && o.peak.id !== peak.id);
    const aboutOther = sharers.length > 0 && !peak.ranked && sharers.some((o) => o.peak.ranked);
    const limit = aboutOther ? 3 : MAX_OFFSET_KM;
    if ((!co || off > limit) && !COORD_EXEMPT.has(peak.id)) problems.push(`${peak.id}: "${final}" is ${off.toFixed(2)} km from our summit`);

    const image = infoboxField(wt, 'image').replace(/^(File|Image):/i, '').trim() || page.pageimage?.replace(/_/g, ' ') || null;
    if (image) files.add(image);
    facts[peak.id] = {
      article: final,
      url: page.fullurl,
      aboutParent: aboutOther ? final : null,
      elevationFt: aboutOther ? null : quantity(wt, 'elevation', ['ft', 'm'], feet),
      elevationDatum: aboutOther ? null : clean(infoboxField(wt, 'elevation_system')) || null,
      prominenceFt: aboutOther ? null : quantity(wt, 'prominence', ['ft', 'm'], feet),
      isolationMi: aboutOther ? null : quantity(wt, 'isolation', ['mi', 'km'], miles),
      fourteenerRank: aboutOther ? null : fourteenerRank(infoboxField(wt, 'listing')),
      firstAscent: aboutOther ? null : clean(infoboxField(wt, 'first_ascent')) || null,
      easiestRoute: aboutOther ? null : clean(infoboxField(wt, 'easiest_route')) || null,
      story: story(extracts.get(final) ?? ''),
      photo: image ? { file: image, caption: clean(infoboxField(wt, 'image_caption')) || null } : null,
    };
    if (!facts[peak.id].story) problems.push(`${peak.id}: empty story`);
  }

  // 4. Photo URLs and credits from Commons.
  const info = new Map();
  for (const group of chunks([...files], 50)) {
    console.log(`photos: ${group.length}`);
    const j = await api(COMMONS, {
      action: 'query', titles: group.map((f) => `File:${f}`).join('|'), prop: 'imageinfo',
      iiprop: 'url|extmetadata|size', iiurlwidth: String(THUMB_WIDTH),
      iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|Credit',
    });
    const alias = new Map((j.query.normalized ?? []).map((n) => [n.to, n.from]));
    for (const p of j.query.pages) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const from = (alias.get(p.title) ?? p.title).replace(/^File:/, '');
      const m = ii.extmetadata ?? {};
      info.set(from.replace(/_/g, ' '), {
        src: ii.thumburl ?? ii.url,
        width: ii.thumbwidth ?? ii.width,
        height: ii.thumbheight ?? ii.height,
        page: ii.descriptionurl,
        author: credit(m.Artist?.value),
        license: stripHtml(m.LicenseShortName?.value) || null,
        licenseUrl: m.LicenseUrl?.value || null,
      });
    }
  }
  for (const [id, f] of Object.entries(facts)) {
    if (!f.photo) continue;
    const meta = info.get(f.photo.file.replace(/_/g, ' '));
    if (!meta) { problems.push(`${id}: no Commons metadata for ${f.photo.file}`); f.photo = null; continue; }
    // Loaded by the player's browser straight from Wikimedia (hotlinking is allowed there).
    // `src` is the thumbnail URL the API hands out now; `fallback` is the long-standing
    // upload.wikimedia.org form of the same thumbnail, tried if the first fails.
    const src = meta.src.split('?')[0];
    const fallback = src.replace(/^https:\/\/thumb\.wikimedia\.org\//, 'https://upload.wikimedia.org/');
    f.photo = { ...f.photo, ...meta, src, fallback: fallback !== src ? fallback : null };
  }

  fs.writeFileSync(OUT, JSON.stringify(facts, null, 1) + '\n');
  console.log(`wrote ${Object.keys(facts).length} peaks → ${path.relative(ROOT, OUT)}`);
  if (problems.length) { console.log('CHECK:\n  ' + problems.join('\n  ')); process.exitCode = 1; }
}

main().catch((e) => { console.error(e); process.exit(1); });
