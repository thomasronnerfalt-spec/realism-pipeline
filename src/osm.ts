// OSM buildings for a bounding box via Overpass (pilot scale; whole-country runs would read a Geofabrik extract
// instead – see DECISIONS.md). Ids match the game's mapgen: ways "w<id>", single-outer relations "r<id>".
import { getJson } from "./http";

export interface OsmBuilding { id: string; tags: Record<string, string>; ring: [number, number][] /* [lat, lon] */ }
export interface BBox { south: number; west: number; north: number; east: number }

const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

type El = { type: "way" | "relation"; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[]; members?: { role: string; geometry?: { lat: number; lon: number }[] }[] };

export async function fetchOsmBuildings(b: BBox): Promise<OsmBuilding[]> {
  const bb = `${b.south.toFixed(6)},${b.west.toFixed(6)},${b.north.toFixed(6)},${b.east.toFixed(6)}`;
  const q = `[out:json][timeout:90];(way["building"](${bb});relation["building"]["type"="multipolygon"](${bb}););out tags geom;`;
  let err: unknown;
  for (const m of MIRRORS) {
    try {
      const j = await getJson<{ elements: El[] }>(m, { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "content-type": "application/x-www-form-urlencoded" } }, { minGapMs: 1500, tries: 3 });
      return j.elements.flatMap((e): OsmBuilding[] => {
        if (e.type === "way" && e.geometry && e.geometry.length >= 4) return [{ id: `w${e.id}`, tags: e.tags ?? {}, ring: e.geometry.map((p) => [p.lat, p.lon]) }];
        if (e.type === "relation") {
          const outers = (e.members ?? []).filter((m2) => m2.role === "outer" && m2.geometry && m2.geometry.length >= 4);
          if (outers.length === 1) return [{ id: `r${e.id}`, tags: e.tags ?? {}, ring: outers[0]!.geometry!.map((p) => [p.lat, p.lon]) }];
        }
        return [];
      });
    } catch (e) { err = e; }
  }
  throw new Error(`Overpass unavailable: ${(err as Error)?.message}`);
}

/** BAG pand id from OSM ref:bag ("363100012164992", sometimes with leading zeros or prefixes) → bare digits. */
export const normBagId = (s: string | undefined) => {
  const d = s?.match(/\d{6,}/)?.[0];
  return d ? d.replace(/^0+/, "") : undefined;
};
