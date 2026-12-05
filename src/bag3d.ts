// 3DBAG (CC BY 4.0, © 3DBAG by tudelft3d and 3DGI) via its OGC API: CityJSON features per RD bbox, paged by ~50.
// We keep only what the game can use: footprint, ground height, roof faces (azimuth, slope, plan area, height
// range), ridge height, build year and quality flags.
import { getJson } from "./http";
import { normBagId } from "./osm";

export interface RoofFace { az: number; slope: number; area: number; zmin: number; zmax: number }
export interface BagBuilding {
  id: string; // bare digits, leading zeros stripped (matches normBagId)
  year?: number;
  quality: boolean;
  rmse?: number;
  ground: number; // b3_h_maaiveld (NAP m)
  nok?: number; // b3_h_nok – ridge height (NAP m)
  max?: number; // b3_h_dak_max
  footprint: [number, number][]; // RD x/y
  faces: RoofFace[];
}

const API = "https://api.3dbag.nl/collections/pand/items";

type Geom = { lod: string; type: string; boundaries: unknown; semantics?: { surfaces: Record<string, unknown>[]; values: unknown } };
type CityObject = { type: string; attributes?: Record<string, unknown>; geometry?: Geom[]; children?: string[] };
type Page = { features: { id: string; CityObjects: Record<string, CityObject>; vertices: [number, number, number][] }[]; links: { rel: string; href: string }[]; metadata: { transform: { scale: number[]; translate: number[] } } };

export async function fetchBag(rd: { minX: number; minY: number; maxX: number; maxY: number }, onPage?: (n: number) => void): Promise<BagBuilding[]> {
  let url: string | undefined = `${API}?bbox=${rd.minX.toFixed(1)},${rd.minY.toFixed(1)},${rd.maxX.toFixed(1)},${rd.maxY.toFixed(1)}&limit=100`;
  const out = new Map<string, BagBuilding>();
  let n = 0;
  while (url) {
    const page: Page = await getJson<Page>(url, {}, { minGapMs: 250 });
    for (const f of page.features) { const b = parseFeature(f, page.metadata.transform); if (b) out.set(b.id, b); }
    url = page.links.find((l) => l.rel === "next")?.href;
    onPage?.(++n);
  }
  return [...out.values()];
}

export function parseFeature(f: Page["features"][number], T: Page["metadata"]["transform"]): BagBuilding | null {
  const V = f.vertices.map((v) => [v[0] * T.scale[0]! + T.translate[0]!, v[1] * T.scale[1]! + T.translate[1]!, v[2] * T.scale[2]! + T.translate[2]!] as [number, number, number]);
  const objs = Object.values(f.CityObjects);
  const bld = objs.find((o) => o.type === "Building");
  const a = bld?.attributes ?? {};
  const id = normBagId(String(a.identificatie ?? f.id));
  if (!bld || !id) return null;
  // footprint: LoD0 MultiSurface on the Building – first surface, outer ring
  const lod0 = bld.geometry?.find((g) => g.type === "MultiSurface");
  const ring0 = (lod0?.boundaries as number[][][] | undefined)?.[0]?.[0] ?? [];
  const footprint = ring0.map((k) => [V[k]![0], V[k]![1]] as [number, number]);
  const faces: RoofFace[] = [];
  for (const o of objs) {
    if (o.type !== "BuildingPart") continue;
    const g = o.geometry?.find((x) => x.lod === "2.2" && x.type === "Solid");
    if (!g?.semantics) continue;
    const shell = (g.boundaries as number[][][][])[0] ?? [];
    const vals = ((g.semantics.values as number[][])[0] ?? []);
    shell.forEach((face, i) => {
      const s = g.semantics!.surfaces[vals[i] ?? -1];
      if (!s || s.type !== "RoofSurface") return;
      const ring = (face[0] ?? []).map((k) => V[k]!);
      if (ring.length < 3) return;
      let area = 0, zmin = Infinity, zmax = -Infinity;
      ring.forEach((p, j) => { const q = ring[(j + 1) % ring.length]!; area += p[0] * q[1] - q[0] * p[1]; zmin = Math.min(zmin, p[2]); zmax = Math.max(zmax, p[2]); });
      faces.push({ az: Number(s.b3_azimut ?? 0), slope: Number(s.b3_hellingshoek ?? 0), area: Math.abs(area) / 2, zmin, zmax });
    });
  }
  const num = (k: string) => (typeof a[k] === "number" ? (a[k] as number) : undefined);
  return {
    id, footprint, faces,
    ...(num("oorspronkelijkbouwjaar") ? { year: num("oorspronkelijkbouwjaar") } : {}),
    quality: a.b3_kwaliteitsindicator === true,
    ...(num("b3_rmse_lod22") !== undefined ? { rmse: num("b3_rmse_lod22") } : {}),
    ground: num("b3_h_maaiveld") ?? 0,
    ...(num("b3_h_nok") !== undefined ? { nok: num("b3_h_nok") } : {}),
    ...(num("b3_h_dak_max") !== undefined ? { max: num("b3_h_dak_max") } : {}),
  };
}
