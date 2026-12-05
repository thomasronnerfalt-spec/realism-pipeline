// Visual check of roof colours: aerial crop (PDOK, CC BY 4.0) with the footprint outlined + the snapped palette
// colour as a band at the bottom. Usage: tsx scripts/colour-check.ts <tileId> [out.png] [count]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { castOf, correctedColour, rgbAt, roofColour, type RoofColour } from "../src/aerial";
import type { BagBuilding } from "../src/bag3d";
import { CACHE_DIR } from "../src/cache";
import { classifyRoof } from "../src/roof";

(async () => {
  const id = process.argv[2]!, out = process.argv[3] ?? "colour-check.png", N = Number(process.argv[4] ?? 24);
  const bag = JSON.parse(readFileSync(join(CACHE_DIR, "3dbag", "v1", `${id}.json`), "utf8")) as BagBuilding[];
  const got: { b: BagBuilding; c: RoofColour; flat: boolean }[] = [];
  for (const b of bag) { const c = await roofColour(b.footprint); if (c && c.confidence >= 0.5) got.push({ b, c, flat: classifyRoof(b.faces, b.ground).shape === "flat" }); }
  const cast = castOf(got.filter((g) => g.flat).map((g) => g.c.lab));
  console.log("cast a/b", cast.map((v) => v.toFixed(1)).join(" "));
  const counts: Record<string, number> = {};
  for (const g of got) { const k = correctedColour(g.c.lab, cast); counts[k] = (counts[k] ?? 0) + 1; }
  console.log(counts);
  const pick = got.filter((_, i) => i % Math.max(1, Math.floor(got.length / N)) === 0).slice(0, N);
  const C = 140, COLS = 6, BAND = 22;
  const png = new PNG({ width: C * COLS, height: (C + BAND) * Math.ceil(pick.length / COLS) });
  const put = (x: number, y: number, c: number[]) => { const o = (y * png.width + x) * 4; png.data[o] = c[0]!; png.data[o + 1] = c[1]!; png.data[o + 2] = c[2]!; png.data[o + 3] = 255; };
  for (let k = 0; k < pick.length; k++) {
    const { b, c } = pick[k]!;
    const xs = b.footprint.map((p) => p[0]), ys = b.footprint.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const m = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 14) * 1.4 / C;
    const ox = (k % COLS) * C, oy = Math.floor(k / COLS) * (C + BAND);
    for (let py = 0; py < C; py++) for (let px = 0; px < C; px++) put(ox + px, oy + py, (await rgbAt(cx + (px - C / 2) * m, cy - (py - C / 2) * m)) ?? [0, 0, 0]);
    for (let i = 0; i < b.footprint.length; i++) {
      const [x1, y1] = b.footprint[i]!, [x2, y2] = b.footprint[(i + 1) % b.footprint.length]!;
      const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / m);
      for (let j = 0; j <= n; j++) {
        const px = Math.round((x1 + (x2 - x1) * j / n - cx) / m + C / 2), py = Math.round(-(y1 + (y2 - y1) * j / n - cy) / m + C / 2);
        if (px >= 0 && py >= 0 && px < C && py < C) put(ox + px, oy + py, [0, 255, 255]);
      }
    }
    const snap = correctedColour(c.lab, cast), hexs = [c.raw, snap];
    for (let py = 0; py < BAND; py++) for (let px = 0; px < C; px++) { const h = hexs[px < C / 3 ? 0 : 1]!; put(ox + px, oy + C + py, [1, 3, 5].map((q) => parseInt(h.slice(q, q + 2), 16))); }
  }
  writeFileSync(out, PNG.sync.write(png));
  console.log("wrote", out);
})();
