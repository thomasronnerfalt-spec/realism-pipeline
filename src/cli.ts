// realism-pipeline CLI.
//   tsx src/cli.ts all [area…]    fetch + build + export every tile of the named pilot areas (default: all NL areas)
//   tsx src/cli.ts fetch [area…]  only fill the cache (OSM + 3DBAG)
// Output: docs/v1/tiles/<tileId>.json + docs/v1/index.json (served by GitHub Pages), docs/v1/metrics.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import areas from "../areas.json";
import { buildTile, buildTileSe, type TileStats } from "./build";
import { tileAt, tileByIndex, type WorldTile } from "./worldTiles";

export const FORMAT = 1;
const OUT = process.env.RP_OUT ?? "docs/v1";
const OSM_CREDIT = "Map data © OpenStreetMap contributors (ODbL)";
export const ATTRIBUTION_BY_REGION: Record<string, string[]> = {
  nl: [OSM_CREDIT, "3D building data © 3DBAG by tudelft3d and 3DGI (CC BY 4.0)", "Aerial photos © Beeldmateriaal.nl (CC BY 4.0)"],
  se: [OSM_CREDIT, "Aerial photos © Lantmäteriet (CC BY 4.0)"],
};
export const ATTRIBUTION = [...new Set(Object.values(ATTRIBUTION_BY_REGION).flat())];

interface Area { name: string; region: string; lat: number; lon: number; radiusM: number }

/** Every world tile touched by a circle-ish square around the area centre. */
export function tilesForArea(a: Area): WorldTile[] {
  const dLat = a.radiusM / 111_320, dLon = a.radiusM / (111_320 * Math.cos((a.lat * Math.PI) / 180));
  const sw = tileAt(a.lat - dLat, a.lon - dLon), ne = tileAt(a.lat + dLat, a.lon + dLon);
  const out = new Map<string, WorldTile>();
  for (let row = sw.row; row <= ne.row; row++) {
    const w = tileAt(tileByIndex(row, 0).lat, a.lon - dLon), e = tileAt(tileByIndex(row, 0).lat, a.lon + dLon);
    for (let col = w.col; col <= e.col; col++) { const t = tileByIndex(row, col); out.set(t.id, t); }
  }
  return [...out.values()];
}

async function main() {
  const [cmd = "all", ...names] = process.argv.slice(2);
  const pick = (areas as Area[]).filter((a) => (names.length ? names.includes(a.name) : a.region === "nl" || a.region === "se"));
  if (!pick.length) throw new Error(`no such area: ${names.join(", ")} (see areas.json)`);
  mkdirSync(`${OUT}/tiles`, { recursive: true });
  const indexFile = `${OUT}/index.json`, metricsFile = `${OUT}/metrics.json`;
  const index = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) as { tiles: string[] } : { tiles: [] as string[] };
  const metrics = existsSync(metricsFile) ? JSON.parse(readFileSync(metricsFile, "utf8")) as Record<string, unknown> : {};
  for (const a of pick) {
    const tiles = tilesForArea(a);
    console.log(`${a.name}: ${tiles.length} tiles`);
    const stats: TileStats[] = [];
    for (const t of tiles) {
      const se = a.region === "se";
      const { buildings, green, stats: s } = se ? await buildTileSe(t) : await buildTile(t, (m) => process.stdout.write(m + "\r"));
      stats.push(s);
      if (cmd === "fetch") continue;
      writeFileSync(`${OUT}/tiles/${t.id}.json`, JSON.stringify({ format: FORMAT, tile: t.id, attribution: ATTRIBUTION_BY_REGION[se ? "se" : "nl"], ...(green !== undefined ? { green } : {}), buildings }));
      if (!index.tiles.includes(t.id)) index.tiles.push(t.id);
      console.log(`  ${t.id}: ${s.osm} OSM, matched ${s.matchedRef}+${s.matchedOverlap}, shapes ${JSON.stringify(s.shapes)}, colours ${s.withColour}, green ${s.green ?? "–"}, conf ${s.avgConfidence}, ${s.ms} ms`);
    }
    const sum = (k: "osm" | "matchedRef" | "matchedOverlap" | "withShape" | "withColour" | "ms") => stats.reduce((x, s) => x + s[k], 0);
    const matched = sum("matchedRef") + sum("matchedOverlap");
    metrics[a.name] = {
      tiles: tiles.length, buildings: sum("osm"), matchedPct: pct(matched, sum("osm")), matchedByRefPct: pct(sum("matchedRef"), sum("osm")),
      realRoofShapePct: pct(sum("withShape"), sum("osm")), roofColourPct: pct(sum("withColour"), sum("osm")), avgConfidence: Math.round((stats.reduce((x, s) => x + s.avgConfidence * (s.matchedRef + s.matchedOverlap), 0) / Math.max(1, matched)) * 100) / 100,
      shapes: stats.reduce((acc, s) => { for (const [k, v] of Object.entries(s.shapes)) acc[k] = (acc[k] ?? 0) + v; return acc; }, {} as Record<string, number>),
      greenAvg: avg(stats.map((s) => s.green)),
      processingS: Math.round(sum("ms") / 100) / 10,
    };
    console.log(`${a.name}:`, JSON.stringify(metrics[a.name]));
  }
  if (cmd !== "fetch") {
    index.tiles.sort();
    writeFileSync(indexFile, JSON.stringify({ format: FORMAT, generated: new Date().toISOString().slice(0, 10), attribution: ATTRIBUTION, tiles: index.tiles }, null, 1));
    writeFileSync(metricsFile, JSON.stringify(metrics, null, 2));
  }
}
const avg = (v: (number | undefined)[]) => { const w = v.filter((x): x is number => x !== undefined); return w.length ? Math.round((w.reduce((a, b) => a + b, 0) / w.length) * 100) / 100 : null; };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

if (process.argv[1]?.endsWith("cli.ts")) main().catch((e) => { console.error(e); process.exit(1); });
