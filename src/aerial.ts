// Roof colours from the Dutch national aerial photos (PDOK "Luchtfoto Actueel Ortho 25cm RGB", Beeldmateriaal
// Nederland, CC BY 4.0 – credit "Beeldmateriaal.nl"). WMTS tiles in the RD grid (EPSG:28992), level 13 = 0.42 m/px.
// Per building: sample pixels inside the footprint shrunk by 1 m, drop shadows and vegetation, take a per-channel
// median in Lab, then snap to the game's roof palette so the toy look stays intact.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import jpeg from "jpeg-js";
import { CACHE_DIR } from "./cache";
import { sleep, USER_AGENT } from "./http";
import { pointInRing, type Ring } from "./match";

export const AERIAL = { layer: "Actueel_ortho25", level: 13, res: 1500 * 0.00028, x0: -285401.92, y0: 903401.92, size: 256 };
type Img = { width: number; height: number; data: Uint8Array };
const mem = new Map<string, Img | null>();
let last = 0;

async function tile(col: number, row: number): Promise<Img | null> {
  const key = `${col}_${row}`;
  if (mem.has(key)) return mem.get(key)!;
  const file = join(CACHE_DIR, "pdok", AERIAL.layer, String(AERIAL.level), `${key}.jpeg`);
  let buf: Buffer | null = null;
  if (existsSync(file)) buf = readFileSync(file);
  else {
    const url = `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/${AERIAL.layer}/EPSG:28992/${AERIAL.level}/${col}/${row}.jpeg`;
    for (let k = 0; k < 4 && !buf; k++) {
      const wait = last + 120 - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      try {
        const r = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(60_000) });
        if (r.status === 404) break;
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        buf = Buffer.from(await r.arrayBuffer());
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, buf);
      } catch { await sleep(1500 * 2 ** k); }
    }
  }
  let img: Img | null = null;
  try { img = buf ? (jpeg.decode(buf, { useTArray: true, formatAsRGBA: true }) as Img) : null; } catch { img = null; }
  if (mem.size > 400) mem.delete(mem.keys().next().value!);
  mem.set(key, img);
  return img;
}

/** RGB at an RD point (null outside coverage). */
export async function rgbAt(x: number, y: number): Promise<[number, number, number] | null> {
  const span = AERIAL.size * AERIAL.res;
  const fx = (x - AERIAL.x0) / span, fy = (AERIAL.y0 - y) / span;
  const col = Math.floor(fx), row = Math.floor(fy);
  const img = await tile(col, row);
  if (!img) return null;
  const px = Math.min(img.width - 1, Math.floor((fx - col) * img.width)), py = Math.min(img.height - 1, Math.floor((fy - row) * img.height));
  const o = (py * img.width + px) * 4;
  return [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!];
}

// ---- colour maths (sRGB D65 ↔ CIE Lab) ----
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const gam = (c: number) => Math.round(255 * Math.max(0, Math.min(1, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));
export function toLab([r, g, b]: [number, number, number]): [number, number, number] {
  const R = lin(r), G = lin(g), B = lin(b);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function fromLab([L, a, bb]: [number, number, number]): [number, number, number] {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - bb / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  return [gam(3.2406 * X - 1.5372 * Y - 0.4986 * Z), gam(-0.9689 * X + 1.8758 * Y + 0.0415 * Z), gam(0.0557 * X - 0.204 * Y + 1.057 * Z)];
}
export const hex = (c: [number, number, number]) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** The game's roof palette (soft toy colours). Aerial medians are snapped to the nearest of these in Lab. */
export const ROOF_PALETTE = [
  "#b5603f", "#c97350", "#9a4a34", "#7a3b2e", "#6e5446", "#8a7060", // tiles: terracotta, orange, red-brown, dark red, brown, faded brown
  "#3e4148", "#45494f", "#55585e", "#666c74", "#80858b", // anthracite, charcoal, slate, grey slate, zinc
  "#a3a5a3", "#bdb8ae", "#dcdad4", // bitumen/gravel grey, pale gravel, white
  "#7fb5a0", "#7d9466", // copper green, sedum roof
];
const PAL_LAB = ROOF_PALETTE.map((h) => toLab(fromHex(h)));
export function snapToPalette(c: [number, number, number]): string {
  const l = toLab(c);
  let best = 0, bd = Infinity;
  PAL_LAB.forEach((p, i) => { const d = (p[0] - l[0]) ** 2 * 0.6 + (p[1] - l[1]) ** 2 + (p[2] - l[2]) ** 2; if (d < bd) { bd = d; best = i; } });
  return ROOF_PALETTE[best]!;
}

const distToEdges = (x: number, y: number, r: Ring) => {
  let d = Infinity;
  for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i]!, [bx, by] = r[(i + 1) % r.length]!;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
    d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return d;
};

export interface RoofColour { raw: string; lab: [number, number, number]; color: string; confidence: number; samples: number }

/** Aerial photos are dull and carry a colour cast. Remove the cast (a/b offset measured on flat roofs, which are
 *  mostly neutral bitumen/gravel), boost chroma, then snap to the palette. */
export const CHROMA_BOOST = 2;
export function correctedColour(lab: [number, number, number], cast: [number, number] = [0, 0]): string {
  return snapToPalette(fromLab([lab[0], (lab[1] - cast[0]) * CHROMA_BOOST, (lab[2] - cast[1]) * CHROMA_BOOST]));
}
/** Colour cast of a set of flat-roof Lab medians (median a, b), or [0,0] when there are too few. */
export function castOf(flatLabs: [number, number, number][]): [number, number] {
  if (flatLabs.length < 15) return [0, 0];
  const med = (k: 1 | 2) => { const v = flatLabs.map((l) => l[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]!; };
  const c: [number, number] = [med(1), med(2)];
  return Math.hypot(c[0], c[1]) > 12 ? [0, 0] : c; // implausible → the flats are not grey here; don't correct
}

/** Robust roof colour for an RD footprint, or null when too little clean roof is visible. */
export async function roofColour(fp: Ring): Promise<RoofColour | null> {
  if (fp.length < 3) return null;
  const xs = fp.map((p) => p[0]), ys = fp.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const step = AERIAL.res;
  const pts: [number, number][] = [];
  for (const inset of [1.0, 0.5]) {
    for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) if (pointInRing(x, y, fp) && distToEdges(x, y, fp) >= inset) pts.push([x, y]);
    if (pts.length >= 12) break;
    pts.length = 0;
  }
  if (pts.length < 6) return null;
  const every = Math.max(1, Math.floor(pts.length / 400)); // big roofs: ≤ ~400 samples
  const labs: [number, number, number][] = [];
  let total = 0;
  for (let i = 0; i < pts.length; i += every) {
    const c = await rgbAt(pts[i]![0], pts[i]![1]);
    if (!c) continue;
    total++;
    const [r, g, b] = c, luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (luma < 38) continue; // deep shadow
    if (g > r * 1.06 && g > b * 1.08 && g - Math.min(r, b) > 14) continue; // trees overhanging, moss
    labs.push(toLab(c));
  }
  if (labs.length < 6 || total === 0) return null;
  const med = (k: 0 | 1 | 2) => { const v = labs.map((l) => l[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]!; };
  const m: [number, number, number] = [med(0), med(1), med(2)];
  const spread = labs.map((l) => Math.abs(l[0] - m[0])).sort((a, b) => a - b)[Math.floor(labs.length / 2)]!;
  const rgb = fromLab(m);
  const confidence = Math.round(Math.min(1, labs.length / 30) * (spread < 12 ? 1 : spread < 20 ? 0.8 : 0.6) * (labs.length / total >= 0.4 ? 1 : 0.5) * 100) / 100;
  return { raw: hex(rgb), lab: m, color: correctedColour(m), confidence, samples: labs.length };
}
