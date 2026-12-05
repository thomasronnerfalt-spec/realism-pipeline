// Visual check of the vegetation classifier: per place, the sampled image (left) and the vegetation mask (right).
// Usage: tsx scripts/green-check.ts out.png
import { writeFileSync } from "node:fs";
import { PNG } from "pngjs";

import { isVegetation, lmSampler, pdokSampler, type Rgb } from "../src/green";
import { tileAt } from "../src/worldTiles";
const N = 80, Z = 3;
(async () => {
  const list = [["danderyd", 59.4029, 18.0267, 1], ["tensta", 59.394, 17.902, 1], ["gamla-stan", 59.3251, 18.0706, 1], ["jordaan", 52.374, 4.882, 0], ["utrecht", 52.091, 5.12, 0], ["vondelpark", 52.358, 4.868, 0]] as const;
  const png = new PNG({ width: N * Z * 2, height: N * Z * list.length });
  for (let k = 0; k < list.length; k++) {
    const [name, lat, lon, se] = list[k]!;
    const t = tileAt(lat, lon), s = se ? (await lmSampler(t))!.sample : pdokSampler;
    let v = 0, n = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c = (await s(t.north - (t.north - t.south) * (i + 0.5) / N, t.west + (t.east - t.west) * (j + 0.5) / N)) as Rgb | null ?? [0, 0, 0];

      const veg = isVegetation(c, se ? "lm" : "pdok");
      n++; if (veg) v++;
      for (let y = 0; y < Z; y++) for (let x = 0; x < Z; x++) {
        const put = (ox: number, col: number[]) => { const o = (((k * N + i) * Z + y) * png.width + ox + j * Z + x) * 4; png.data[o] = col[0]!; png.data[o + 1] = col[1]!; png.data[o + 2] = col[2]!; png.data[o + 3] = 255; };
        put(0, c); put(N * Z, veg ? [40, 200, 60] : [Math.round(c[0] * 0.5 + 60), Math.round(c[1] * 0.5 + 60), Math.round(c[2] * 0.5 + 60)]);
      }
    }
    console.log(name, (v / n).toFixed(2));
  }
  writeFileSync(process.argv[2]!, PNG.sync.write(png));
})();
