import { describe, expect, it } from "vitest";
import { gridConvergence, rdToWgs, wgsToRd } from "../src/rd";
import { classifyRoof } from "../src/roof";
import type { RoofFace } from "../src/bag3d";
import { coveredShare, matchBuildings } from "../src/match";
import { normBagId } from "../src/osm";
import { tileAt } from "../src/worldTiles";
import { tilesForArea } from "../src/cli";

const face = (az: number, slope: number, area: number, zmin = 10, zmax = 14): RoofFace => ({ az, slope, area, zmin, zmax });

describe("RD ↔ WGS84", () => {
  it("Amersfoort origin and the Dam in Amsterdam", () => {
    const o = rdToWgs(155000, 463000);
    expect(o.lat).toBeCloseTo(52.15517, 4);
    expect(o.lon).toBeCloseTo(5.38721, 4);
    const dam = wgsToRd(52.37305, 4.89297);
    expect(Math.abs(dam.x - 121400)).toBeLessThan(60);
    expect(Math.abs(dam.y - 487400)).toBeLessThan(60);
  });
  it("round trip within a metre; grid convergence is small", () => {
    const p = wgsToRd(52.09, 5.12), q = rdToWgs(p.x, p.y);
    expect(Math.abs(q.lat - 52.09) * 111320).toBeLessThan(1);
    expect(Math.abs(q.lon - 5.12) * 68000).toBeLessThan(1);
    expect(Math.abs(gridConvergence(121000, 487000))).toBeLessThan(1);
  });
});

describe("roof classification", () => {
  it("flat, gabled (with ridge direction), hipped, mansard, skillion", () => {
    expect(classifyRoof([face(0, 1, 100)], 0).shape).toBe("flat");
    const g = classifyRoof([face(90, 40, 50, 8, 13), face(270, 40, 48, 8, 13), face(0, 2, 5)], 0);
    expect(g.shape).toBe("gabled");
    expect(g.ridgeGrid).toBeCloseTo(0, 0); // slopes face east/west → north–south ridge
    expect(g.eaveM).toBe(8);
    expect(g.ridgeM).toBe(13); // from the sloped faces only
    const g2 = classifyRoof([face(5, 35, 50), face(185, 35, 50)], 0);
    expect(g2.ridgeGrid).toBeCloseTo(95, 0);
    expect(classifyRoof([face(0, 30, 40), face(180, 30, 40), face(90, 30, 12), face(270, 30, 12)], 0).shape).toBe("hipped");
    expect(classifyRoof([face(0, 70, 30), face(180, 70, 30), face(0, 25, 30), face(180, 25, 30)], 0).shape).toBe("mansard");
    expect(classifyRoof([face(90, 20, 80)], 0).shape).toBe("skillion");
  });
  it("lots of small faces in all directions → complex, low clarity", () => {
    const r = classifyRoof([face(10, 30, 10), face(100, 30, 30), face(190, 30, 5), face(280, 30, 3), face(45, 2, 60)], 0);
    expect(["complex", "hipped"]).toContain(r.shape);
    expect(r.clarity).toBeLessThan(0.6);
  });
});

describe("matching", () => {
  it("ref:bag ids normalise; overlap sampling", () => {
    expect(normBagId("0363100012164992")).toBe("363100012164992");
    expect(normBagId("NL.IMBAG.Pand.0363100012164992")).toBe("363100012164992");
    const sq = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
    expect(coveredShare(sq(0, 0, 10), sq(0, 0, 10))).toBeCloseTo(1, 1);
    expect(coveredShare(sq(0, 0, 10), sq(5, 0, 10))).toBeCloseTo(0.5, 1);
  });
  it("matches by id first, then by footprint", () => {
    const p = wgsToRd(52.374, 4.882);
    const fp: [number, number][] = [[p.x, p.y], [p.x + 10, p.y], [p.x + 10, p.y + 10], [p.x, p.y + 10]];
    const bag = [{ id: "1", footprint: fp, faces: [face(0, 30, 10)], quality: true, ground: 0 }, { id: "2", footprint: fp.map(([x, y]) => [x + 50, y] as [number, number]), faces: [face(0, 30, 10)], quality: true, ground: 0 }];
    const ring = (dx: number): [number, number][] => fp.map(([x, y]) => { const w = rdToWgs(x + dx, y); return [w.lat, w.lon]; });
    const { matches, unmatched } = matchBuildings([{ id: "w1", tags: { "ref:bag": "0000001" }, ring: ring(500) }, { id: "w2", tags: {}, ring: ring(50) }, { id: "w3", tags: {}, ring: ring(300) }], bag);
    expect(matches.map((m) => [m.osm.id, m.bag.id, m.how])).toEqual([["w1", "1", "ref"], ["w2", "2", "overlap"]]);
    expect(unmatched.map((u) => u.id)).toEqual(["w3"]);
  });
});

describe("world tiles", () => {
  it("ids are identical to the game's (values pinned from Zip-Code-Zero/src/mapgen/worldTiles.ts)", () => {
    expect(tileAt(52.374, 4.882).id).toBe("t39622_31412");
    expect(tileAt(52.091, 5.12).id).toBe("t39543_31654");
    expect(tileAt(59.3251, 18.0706).id).toBe("t41557_28120");
    expect(tileAt(-33.86, 151.2).id).toBe("t15623_76539");
  });
  it("an area of radius 500 m covers a 3×3–4×4 block of tiles", () => {
    const n = tilesForArea({ name: "x", region: "nl", lat: 52.374, lon: 4.885, radiusM: 500 }).length;
    expect(n).toBeGreaterThanOrEqual(9);
    expect(n).toBeLessThanOrEqual(16);
  });
});

describe("roof colours", () => {
  it("Lab round trip and palette snapping", async () => {
    const { toLab, fromLab, snapToPalette } = await import("../src/aerial");
    for (const c of [[181, 96, 63], [60, 65, 72], [220, 218, 212]] as [number, number, number][]) {
      const back = fromLab(toLab(c));
      back.forEach((v, i) => expect(Math.abs(v - c[i]!)).toBeLessThanOrEqual(1));
    }
    expect(snapToPalette([175, 100, 70])).toBe("#b5603f"); // weathered terracotta
    expect(snapToPalette([70, 72, 78])).toMatch(/#(45494f|3e4148|55585e)/); // dark grey tiles/zinc
    expect(snapToPalette([165, 166, 162])).toBe("#a3a5a3"); // bitumen/gravel flat roof
  });
});

describe("aerial white balance", () => {
  it("removes the flat-roof colour cast before snapping, so dull red tiles become tile tones", async () => {
    const { castOf, correctedColour, toLab } = await import("../src/aerial");
    const flats = Array.from({ length: 20 }, (_, i) => [45 + i, -4.8, 2.4] as [number, number, number]);
    const cast = castOf(flats);
    expect(cast[0]).toBeCloseTo(-4.8); expect(cast[1]).toBeCloseTo(2.4);
    // a dull, slightly green-shifted red-brown tile roof as seen from the air
    const tile = toLab([128, 112, 98]);
    expect(["#b5603f", "#c97350", "#9a4a34", "#7a3b2e", "#6e5446", "#8a7060"]).toContain(correctedColour(tile, cast));
    // a neutral roof under the same cast stays grey
    expect(["#666c74", "#55585e", "#80858b", "#45494f"]).toContain(correctedColour([45, -4.8, 2.4], cast));
    expect(castOf(flats.slice(0, 5))).toEqual([0, 0]);
  });
});

describe("SWEREF 99 TM", () => {
  it("matches a Lantmäteriet STAC item corner (proj:bbox vs WGS84 geometry) and round-trips", async () => {
    const { wgsToSweref, swerefToWgs } = await import("../src/sweref");
    const p = wgsToSweref(59.300041817786536, 18.07348524800593);
    expect(Math.abs(p.x - 675000)).toBeLessThan(0.5);
    expect(Math.abs(p.y - 6577500)).toBeLessThan(0.5);
    const q = swerefToWgs(p.x, p.y);
    expect(q.lat).toBeCloseTo(59.300041817786536, 7);
    expect(q.lon).toBeCloseTo(18.07348524800593, 7);
  });
});

describe("greenery", () => {
  it("classifies vegetation per image source", async () => {
    const { isVegetation } = await import("../src/green");
    expect(isVegetation([70, 105, 60], "pdok")).toBe(true); // sunlit tree crown
    expect(isVegetation([92, 102, 96], "pdok")).toBe(false); // grey roof with the PDOK green cast
    expect(isVegetation([60, 72, 58], "lm")).toBe(true); // 10 m blur of gardens
    expect(isVegetation([54, 61, 65], "lm")).toBe(false); // street/roof blend
    expect(isVegetation([36, 45, 54], "lm")).toBe(false); // water
  });
});
