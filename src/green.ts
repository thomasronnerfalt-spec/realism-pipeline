// Greenery per world tile: share of open (non-building) ground that is vegetation, from aerial imagery.
// NL: PDOK aerial photos (same tiles as the roof colours). SE: Lantmäteriet orthophoto overview images (the public
// ~10 m/px thumbnails of the CC BY 4.0 orthophoto sheets; the full-resolution files need a Geotorget login, which
// the pipeline does not use – see DECISIONS.md). 10 m/px is far too coarse for roofs but fine for a green share.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import jpeg from "jpeg-js";
import { rgbAt, toLab } from "./aerial";
import { cached, CACHE_DIR } from "./cache";
import { getJson, sleep, USER_AGENT } from "./http";
import type { OsmBuilding } from "./osm";
import { wgsToRd } from "./rd";
import { wgsToSweref } from "./sweref";
import type { WorldTile } from "./worldTiles";

export type Rgb = [number, number, number];
export type Sampler = (lat: number, lon: number) => Promise<Rgb | null>;

export type ImageSource = "pdok" | "lm";
/** Vegetation test: excess green (2G−R−B) and green in Lab (a*), with thresholds per image source because the two
 *  have different colour balance – PDOK has a green/cyan cast (grey roofs read ExG ≈ 15, a* ≈ −5), the 10 m
 *  Lantmäteriet overviews are dull. Calibrated against masks in docs/report/img/green-check.png. */
export function isVegetation(c: Rgb, src: ImageSource): boolean {
  const exg = 2 * c[1] - c[0] - c[2], a = toLab(c)[1];
  return src === "pdok" ? exg >= 24 && a <= -9 : exg >= 9 && a <= -3;
}

const inRing = (lat: number, lon: number, ring: [number, number][]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ai, bi] = ring[i]!, [aj, bj] = ring[j]!;
    if (bi > lon !== bj > lon && lat < ((aj - ai) * (lon - bi)) / (bj - bi) + ai) inside = !inside;
  }
  return inside;
};

/** Green share (0–1, 2 decimals) of the open ground of a tile, sampled on a ~10 m grid. */
export async function greenOfTile(t: WorldTile, osm: OsmBuilding[], sample: Sampler, src: ImageSource, stepM = 10): Promise<{ green: number; samples: number } | null> {
  const dLat = stepM / 111_320, dLon = stepM / (111_320 * Math.cos(((t.south + t.north) / 2) * Math.PI / 180));
  // building bounding boxes for a quick reject before the ring test
  const bx = osm.map((o) => { const la = o.ring.map((p) => p[0]), lo = o.ring.map((p) => p[1]); return { o, s: Math.min(...la), n: Math.max(...la), w: Math.min(...lo), e: Math.max(...lo) }; });
  let veg = 0, n = 0;
  for (let lat = t.south + dLat / 2; lat < t.north; lat += dLat) {
    for (let lon = t.west + dLon / 2; lon < t.east; lon += dLon) {
      if (bx.some((b) => lat >= b.s && lat <= b.n && lon >= b.w && lon <= b.e && inRing(lat, lon, b.o.ring))) continue;
      const c = await sample(lat, lon);
      if (!c) continue;
      n++;
      if (isVegetation(c, src)) veg++;
    }
  }
  return n >= 100 ? { green: Math.round((veg / n) * 100) / 100, samples: n } : null;
}

export const pdokSampler: Sampler = async (lat, lon) => { const p = wgsToRd(lat, lon); return rgbAt(p.x, p.y); };

// ---- Lantmäteriet orthophoto overview images (STAC "stac-bild", public thumbnails) ----
interface Sheet { id: string; year: number; bbox: [number, number, number, number]; thumb: string }
type Img = { width: number; height: number; data: Uint8Array };
const STAC = "https://api.lantmateriet.se/stac-bild/v1/search";
const imgs = new Map<string, Img | null>();

async function sheetsFor(t: WorldTile): Promise<Sheet[]> {
  return cached<Sheet[]>(`lm-stac/v1/${t.id}`, async () => {
    const out: Sheet[] = [];
    let url: string | null = `${STAC}?bbox=${t.west},${t.south},${t.east},${t.north}&limit=100`;
    for (let page = 0; url && page < 10; page++) {
      type F = { id: string; collection: string; properties: { flygar?: number }; assets: Record<string, { href: string; "proj:bbox"?: number[] }> };
      const j: { features: F[]; links: { rel: string; href: string }[] } = await getJson(url, {}, { minGapMs: 500, tries: 3, timeoutMs: 60_000 });
      for (const f of j.features) {
        // newest regular orthophoto sheets only (not historical RT90 mosaics or the true-ortho/DSM product)
        if (!/^orto-[a-z0-9]+-\d{4}$/.test(f.collection) || /historiska|dsm/.test(f.collection)) continue;
        const pb = f.assets.data?.["proj:bbox"], th = f.assets.thumbnail?.href;
        if (pb?.length === 4 && th) out.push({ id: f.id, year: f.properties.flygar ?? 0, bbox: pb as Sheet["bbox"], thumb: th });
      }
      url = j.links.find((l) => l.rel === "next")?.href ?? null;
    }
    return out.sort((a, b) => b.year - a.year);
  });
}

async function thumb(url: string): Promise<Img | null> {
  if (imgs.has(url)) return imgs.get(url)!;
  const file = join(CACHE_DIR, "lm-thumbs", url.replace(/^https?:\/\//, "").replace(/[^a-zA-Z0-9._-]/g, "_"));
  let buf: Buffer | null = existsSync(file) ? readFileSync(file) : null;
  for (let k = 0; !buf && k < 3; k++) {
    try {
      await sleep(300);
      const r = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      buf = Buffer.from(await r.arrayBuffer());
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, buf);
    } catch { await sleep(2000 * 2 ** k); }
  }
  let img: Img | null = null;
  try { img = buf ? (jpeg.decode(buf, { useTArray: true, formatAsRGBA: true }) as Img) : null; } catch { img = null; }
  imgs.set(url, img);
  return img;
}

/** Sampler over the newest Lantmäteriet orthophoto sheets covering a tile; also returns the year used. */
export async function lmSampler(t: WorldTile): Promise<{ sample: Sampler; year: number } | null> {
  const sheets = await sheetsFor(t);
  if (!sheets.length) return null;
  const newest = sheets[0]!.year;
  const use = sheets; // newest first: each point takes the newest sheet that covers it
  return {
    year: newest,
    sample: async (lat, lon) => {
      const p = wgsToSweref(lat, lon);
      const s = use.find((q) => p.x >= q.bbox[0] && p.x < q.bbox[2] && p.y >= q.bbox[1] && p.y < q.bbox[3]);
      if (!s) return null;
      const img = await thumb(s.thumb);
      if (!img) return null;
      const px = Math.min(img.width - 1, Math.floor(((p.x - s.bbox[0]) / (s.bbox[2] - s.bbox[0])) * img.width));
      const py = Math.min(img.height - 1, Math.floor(((s.bbox[3] - p.y) / (s.bbox[3] - s.bbox[1])) * img.height));
      const o = (py * img.width + px) * 4;
      return [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!];
    },
  };
}
