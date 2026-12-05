// OSM ↔ 3DBAG: first by BAG id (OSM ref:bag), else by footprint overlap in RD metres (≥ 70 % of the OSM footprint
// covered by the BAG footprint and ≥ 50 % the other way), measured by point sampling.
import type { BagBuilding } from "./bag3d";
import { normBagId, type OsmBuilding } from "./osm";
import { wgsToRd } from "./rd";

export type Ring = [number, number][];
export interface Match { osm: OsmBuilding; bag: BagBuilding; how: "ref" | "overlap"; overlap?: number }

export function pointInRing(x: number, y: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i]!, [xj, yj] = r[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
type Box = [number, number, number, number];
const bounds = (r: Ring): Box => r.reduce<Box>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);

/** Share of ring a's area that lies inside ring b (grid sampling, ~0.5 m). */
export function coveredShare(a: Ring, b: Ring): number {
  const [x0, y0, x1, y1] = bounds(a);
  const step = Math.max(0.35, Math.min(1, Math.sqrt(((x1 - x0) * (y1 - y0)) / 400)));
  let n = 0, hit = 0;
  for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) {
    if (!pointInRing(x, y, a)) continue;
    n++;
    if (pointInRing(x, y, b)) hit++;
  }
  return n ? hit / n : 0;
}

export const osmRingRd = (o: OsmBuilding): Ring => o.ring.map(([lat, lon]) => { const p = wgsToRd(lat, lon); return [p.x, p.y]; });

export function matchBuildings(osm: OsmBuilding[], bag: BagBuilding[]): { matches: Match[]; unmatched: OsmBuilding[] } {
  const byId = new Map(bag.map((b) => [b.id, b]));
  const boxes = bag.map((b) => ({ b, box: bounds(b.footprint) }));
  const used = new Set<string>();
  const matches: Match[] = [], unmatched: OsmBuilding[] = [];
  const later: OsmBuilding[] = [];
  for (const o of osm) {
    const b = byId.get(normBagId(o.tags["ref:bag"]) ?? "");
    if (b && b.faces.length) { matches.push({ osm: o, bag: b, how: "ref" }); used.add(b.id); } else later.push(o);
  }
  for (const o of later) {
    const r = osmRingRd(o);
    const [x0, y0, x1, y1] = bounds(r);
    let best: { b: BagBuilding; s: number } | null = null;
    for (const { b, box } of boxes) {
      if (used.has(b.id) || !b.faces.length || box[0] > x1 || box[2] < x0 || box[1] > y1 || box[3] < y0) continue;
      const s = coveredShare(r, b.footprint);
      if (s >= 0.7 && (!best || s > best.s)) best = { b, s };
    }
    if (best && coveredShare(best.b.footprint, r) >= 0.5) { matches.push({ osm: o, bag: best.b, how: "overlap", overlap: best.s }); used.add(best.b.id); }
    else unmatched.push(o);
  }
  return { matches, unmatched };
}
