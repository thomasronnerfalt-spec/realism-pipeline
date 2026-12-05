// Visual check of roofs classified "flat": aerial crops (PDOK, CC BY 4.0) with the footprint outlined, in a mosaic.
// Usage: tsx scripts/flat-check.ts <tileId,...> [out.png]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { rgbAt } from "../src/aerial";
import type { BagBuilding } from "../src/bag3d";
import { CACHE_DIR } from "../src/cache";
import { classifyRoof } from "../src/roof";

const tiles = (process.argv[2] ?? "").split(",").filter(Boolean);
const out = process.argv[3] ?? "flat-check.png";
const all: { b: BagBuilding; share: number }[] = [];
const hist = [0, 0, 0, 0, 0, 0];
for (const id of tiles) {
  const bag = JSON.parse(readFileSync(join(CACHE_DIR, "3dbag", "v1", `${id}.json`), "utf8")) as BagBuilding[];
  for (const b of bag) {
    const r = classifyRoof(b.faces, b.ground);
    if (r.shape !== "flat") continue;
    const tot = b.faces.reduce((s, f) => s + f.area, 0);
    const share = b.faces.filter((f) => f.slope >= 12 && f.area > 0.5).reduce((s, f) => s + f.area, 0) / tot;
    hist[Math.min(5, Math.floor(share / 0.05))]!++;
    all.push({ b, share });
  }
}
console.log("flat buildings", all.length, "sloped-share histogram (0–5,5–10,…,25–30 %):", hist.join(" "));
// sample: 8 nearly-pure flats + 16 with 10–30 % sloped faces (the doubtful ones), biggest first
const SMALL = process.env.SMALL === "1";
if (SMALL) for (let i = all.length - 1; i >= 0; i--) if (area(all[i]!.b) > 250) all.splice(i, 1);
const pick = [...all.filter((x) => x.share < 0.05).sort((a, b) => area(b.b) - area(a.b)).filter((_, i) => i % 7 === 0).slice(0, 8),
  ...all.filter((x) => x.share >= 0.1).sort((a, b) => area(b.b) - area(a.b)).filter((_, i) => i % 3 === 0).slice(0, 16)];
function area(b: BagBuilding) { let s = 0; const r = b.footprint; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i]!, [x2, y2] = r[(i + 1) % r.length]!; s += x1 * y2 - x2 * y1; } return Math.abs(s / 2); }
const C = 160, COLS = 6, M = 0.25; // cell px, metres per px
const png = new PNG({ width: C * COLS, height: C * Math.ceil(pick.length / COLS) });
for (let k = 0; k < pick.length; k++) {
  const { b, share } = pick[k]!;
  const xs = b.footprint.map((p) => p[0]), ys = b.footprint.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 20) * 1.3;
  const m = span / C;
  const ox = (k % COLS) * C, oy = Math.floor(k / COLS) * C;
  for (let py = 0; py < C; py++) for (let px = 0; px < C; px++) {
    const c = (await rgbAt(cx + (px - C / 2) * m, cy - (py - C / 2) * m)) ?? [0, 0, 0];
    const o = ((oy + py) * png.width + ox + px) * 4;
    png.data[o] = c[0]; png.data[o + 1] = c[1]; png.data[o + 2] = c[2]; png.data[o + 3] = 255;
  }
  // outline
  for (let i = 0; i < b.footprint.length; i++) {
    const [x1, y1] = b.footprint[i]!, [x2, y2] = b.footprint[(i + 1) % b.footprint.length]!;
    const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / m);
    for (let j = 0; j <= n; j++) {
      const px = Math.round((x1 + (x2 - x1) * j / n - cx) / m + C / 2), py = Math.round(-(y1 + (y2 - y1) * j / n - cy) / m + C / 2);
      if (px < 0 || py < 0 || px >= C || py >= C) continue;
      const o = ((oy + py) * png.width + ox + px) * 4;
      png.data[o] = 0; png.data[o + 1] = 255; png.data[o + 2] = 255;
    }
  }
  // share bar (width = sloped share × cell, yellow) in the top-left
  for (let py = 0; py < 5; py++) for (let px = 0; px < Math.round(share * 2 * C); px++) { const o = ((oy + py) * png.width + ox + px) * 4; png.data[o] = 255; png.data[o + 1] = 220; png.data[o + 2] = 0; }
  console.log(k, b.id, `sloped ${Math.round(share * 100)} %`, `area ${Math.round(area(b))} m²`, `faces ${b.faces.length}`);
}
writeFileSync(out, PNG.sync.write(png));
console.log("wrote", out, void M);
