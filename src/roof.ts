// Roof faces (LoD2.2) → one of the game's roof primitives + ridge direction + eave/ridge heights.
// Works on azimuth/slope/plan-area per face, so it is cheap and robust to small dormers and chimneys.
import type { RoofFace } from "./bag3d";

export type RoofShape = "flat" | "gabled" | "hipped" | "mansard" | "skillion" | "complex";
export interface RoofResult {
  shape: RoofShape;
  /** Ridge direction as a grid bearing in degrees, 0–180 (gabled/hipped/mansard). */
  ridgeGrid?: number;
  /** Heights above ground, metres. */
  eaveM?: number;
  ridgeM?: number;
  /** 0–1: how clearly the faces fit the shape. */
  clarity: number;
}

const SLOPED = 12; // degrees
const norm = (a: number) => ((a % 360) + 360) % 360;

export function classifyRoof(faces: RoofFace[], ground: number): RoofResult {
  const total = faces.reduce((s, f) => s + f.area, 0);
  if (total <= 0) return { shape: "complex", clarity: 0 };
  const sloped = faces.filter((f) => f.slope >= SLOPED && f.area > 0.5);
  const sArea = sloped.reduce((s, f) => s + f.area, 0);
  const roofTop = Math.max(...faces.map((f) => f.zmax)) - ground;
  if (sArea / total < 0.3) return { shape: "flat", ridgeM: roofTop, eaveM: roofTop, clarity: 1 - sArea / total };

  // dominant axis: area-weighted circular mean of 4·azimuth (so N/E/S/W faces all agree)
  let cx = 0, cy = 0;
  for (const f of sloped) { const t = (4 * f.az * Math.PI) / 180; cx += Math.cos(t) * f.area; cy += Math.sin(t) * f.area; }
  const axis = norm((Math.atan2(cy, cx) * 180) / Math.PI / 4);
  const bins = [0, 0, 0, 0];
  const binOf = (az: number) => Math.round(norm(az - axis) / 90) % 4;
  for (const f of sloped) bins[binOf(f.az)]! += f.area;
  const fr = bins.map((b) => b / sArea) as [number, number, number, number];
  const pairA = fr[0] + fr[2], pairB = fr[1] + fr[3];
  const mixed = sArea / total; // < 1 when there are flat parts too

  const heights = (pick: (f: RoofFace) => boolean) => {
    const fs = sloped.filter(pick).sort((a, b) => b.area - a.area);
    if (!fs.length) return {};
    const eave = Math.min(...fs.slice(0, 4).map((f) => f.zmin)) - ground;
    const ridge = Math.max(...fs.map((f) => f.zmax)) - ground;
    return { eaveM: eave, ridgeM: ridge };
  };
  // two-pitch faces (steep lower + shallow upper) on the main slopes → mansard/gambrel
  const steep = sloped.filter((f) => f.slope >= 55).reduce((s, f) => s + f.area, 0) / sArea;
  const shallow = sloped.filter((f) => f.slope < 38).reduce((s, f) => s + f.area, 0) / sArea;
  const twoPitch = steep >= 0.2 && shallow >= 0.2;

  if (Math.max(...fr) > 0.8) return { shape: "skillion", ridgeGrid: norm(axis + 90 * fr.indexOf(Math.max(...fr)) + 90) % 180, ...heights(() => true), clarity: Math.max(...fr) * mixed };
  for (const [pair, a, b, ridge] of [[pairA, fr[0], fr[2], axis + 90], [pairB, fr[1], fr[3], axis]] as const) {
    if (pair >= 0.85 && Math.min(a, b) >= 0.25 * pair) {
      return { shape: twoPitch ? "mansard" : "gabled", ridgeGrid: norm(ridge) % 180, ...heights(() => true), clarity: pair * mixed };
    }
  }
  if (fr.every((f) => f >= 0.06) && pairA >= 0.2 && pairB >= 0.2) {
    const ridge = pairA >= pairB ? axis + 90 : axis; // the long sides carry more roof
    return { shape: twoPitch ? "mansard" : "hipped", ridgeGrid: norm(ridge) % 180, ...heights(() => true), clarity: (1 - Math.abs(pairA - pairB) * 0.5) * mixed };
  }
  return { shape: "complex", ...heights(() => true), clarity: 0.3 * mixed };
}
