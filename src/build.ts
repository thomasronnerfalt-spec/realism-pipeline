// One world tile: fetch (cached) → match → classify → enrichment records keyed by the game's OSM building id.
import { greenOfTile, lmSampler, pdokSampler } from "./green";
import { castOf, correctedColour, roofColour, type RoofColour } from "./aerial";
import { fetchBag, type BagBuilding } from "./bag3d";
import { cached } from "./cache";
import { matchBuildings } from "./match";
import { fetchOsmBuildings, type OsmBuilding } from "./osm";
import { gridConvergence, wgsToRd } from "./rd";
import { classifyRoof, type RoofShape } from "./roof";
import type { WorldTile } from "./worldTiles";

export interface BuildingEnrichment {
  roofShape: RoofShape;
  /** Ridge direction, true bearing in degrees 0–180 (0 = north–south ridge, 90 = east–west). */
  ridgeDir?: number;
  /** Eave and ridge height above ground, metres. */
  eaveHeightM?: number;
  ridgeHeightM?: number;
  yearBuilt?: number;
  /** Roof colour from aerial photos, snapped to the game's roof palette (P3). */
  roofColor?: string;
  roofColorConfidence?: number;
  /** 0–1 for the roof shape. The game only uses shapes ≥ 0.5. */
  confidence: number;
}
export interface TileStats { tile: string; osm: number; matchedRef: number; matchedOverlap: number; shapes: Record<string, number>; withShape: number; withColour: number; avgConfidence: number; green?: number; ms: number }

const MARGIN_DEG = 0.0004; // ~30–45 m: buildings straddling the tile edge are still fetched whole
const r1 = (v: number) => Math.round(v * 10) / 10;

export interface TileResult { buildings: Record<string, BuildingEnrichment>; green?: number; stats: TileStats }

/** Netherlands: 3DBAG roofs + PDOK roof colours + greenery. */
export async function buildTile(t: WorldTile, log: (s: string) => void = () => {}): Promise<TileResult> {
  const t0 = Date.now();
  const box = { south: t.south - MARGIN_DEG, north: t.north + MARGIN_DEG, west: t.west - MARGIN_DEG * 1.6, east: t.east + MARGIN_DEG * 1.6 };
  const osmAll = await cached<OsmBuilding[]>(`osm/v1/${t.id}`, () => fetchOsmBuildings(box));
  const corners = [wgsToRd(box.south, box.west), wgsToRd(box.south, box.east), wgsToRd(box.north, box.west), wgsToRd(box.north, box.east)];
  const rd = { minX: Math.min(...corners.map((c) => c.x)), maxX: Math.max(...corners.map((c) => c.x)), minY: Math.min(...corners.map((c) => c.y)), maxY: Math.max(...corners.map((c) => c.y)) };
  const bag = await cached<BagBuilding[]>(`3dbag/v1/${t.id}`, () => fetchBag(rd, (n) => log(`  3dbag ${t.id} page ${n}`)));
  // a building belongs to the tile its centroid falls in (the game loads every tile its level overlaps)
  const inTile = (o: OsmBuilding) => {
    const lat = o.ring.reduce((s, p) => s + p[0], 0) / o.ring.length, lon = o.ring.reduce((s, p) => s + p[1], 0) / o.ring.length;
    return lat >= t.south && lat < t.north && lon >= t.west && lon < t.east;
  };
  const osm = osmAll.filter(inTile);
  const { matches } = matchBuildings(osm, bag);
  const buildings: Record<string, BuildingEnrichment> = {};
  const shapes: Record<string, number> = {};
  let confSum = 0, withShape = 0, withColour = 0;
  const cols: { rec: BuildingEnrichment; col: RoofColour; flat: boolean }[] = [];
  for (const m of matches) {
    const b = m.bag;
    const roof = classifyRoof(b.faces, b.ground);
    let conf = roof.clarity * (b.quality ? 1 : 0.6) * (b.rmse !== undefined && b.rmse > 1.5 ? 0.8 : 1) * (m.how === "ref" ? 1 : 0.85);
    conf = Math.round(Math.max(0, Math.min(1, conf)) * 100) / 100;
    const c = b.footprint[0] ? gridConvergence(b.footprint[0][0], b.footprint[0][1]) : 0;
    const rec: BuildingEnrichment = { roofShape: roof.shape, confidence: conf };
    if (roof.ridgeGrid !== undefined) rec.ridgeDir = r1((((roof.ridgeGrid + c) % 180) + 180) % 180);
    if (roof.eaveM !== undefined && roof.eaveM > 0) rec.eaveHeightM = r1(roof.eaveM);
    if (roof.ridgeM !== undefined && roof.ridgeM > 0) rec.ridgeHeightM = r1(roof.ridgeM);
    if (b.year && b.year > 1000 && b.year < 2100) rec.yearBuilt = b.year;
    if (process.env.RP_AERIAL !== "0") {
      const col = await roofColour(b.footprint);
      if (col && col.confidence >= 0.4) cols.push({ rec, col, flat: roof.shape === "flat" });
    }
    buildings[m.osm.id] = rec;
    shapes[roof.shape] = (shapes[roof.shape] ?? 0) + 1;
    if (roof.shape !== "complex") withShape++;
    confSum += conf;
  }
  // white balance per tile from its flat roofs, then snap (see aerial.ts)
  const cast = castOf(cols.filter((c) => c.flat).map((c) => c.col.lab));
  for (const { rec, col } of cols) { rec.roofColor = correctedColour(col.lab, cast); rec.roofColorConfidence = col.confidence; withColour++; }
  const green = process.env.RP_AERIAL !== "0" ? (await greenOfTile(t, osmAll, pdokSampler, "pdok"))?.green : undefined;
  const stats: TileStats = {
    green, tile: t.id, osm: osm.length, matchedRef: matches.filter((m) => m.how === "ref").length, matchedOverlap: matches.filter((m) => m.how === "overlap").length,
    shapes, withShape, withColour, avgConfidence: matches.length ? Math.round((confSum / matches.length) * 100) / 100 : 0, ms: Date.now() - t0,
  };
  return { buildings, green, stats };
}

/** Sweden (P4): no open per-building 3D data or sharp orthophotos without a login, so only the tile's greenery
 *  from Lantmäteriet's public orthophoto overviews. OSM building ids are still fetched to mask out roofs. */
export async function buildTileSe(t: WorldTile): Promise<TileResult & { photoYear?: number }> {
  const t0 = Date.now();
  const box = { south: t.south - MARGIN_DEG, north: t.north + MARGIN_DEG, west: t.west - MARGIN_DEG * 1.6, east: t.east + MARGIN_DEG * 1.6 };
  const osmAll = await cached<OsmBuilding[]>(`osm/v1/${t.id}`, () => fetchOsmBuildings(box));
  const lm = await lmSampler(t);
  const green = lm ? (await greenOfTile(t, osmAll, lm.sample, "lm"))?.green : undefined;
  const stats: TileStats = { tile: t.id, osm: osmAll.length, matchedRef: 0, matchedOverlap: 0, shapes: {}, withShape: 0, withColour: 0, avgConfidence: 0, green, ms: Date.now() - t0 };
  return { buildings: {}, green, stats, photoYear: lm?.year };
}
