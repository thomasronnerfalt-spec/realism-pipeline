// WGS84 ↔ SWEREF 99 TM (EPSG:3006), Gauss–Krüger formulas as published by Lantmäteriet (GRS80, central meridian
// 15°, scale 0.9996, false easting 500 000). Accuracy ≈ 1 mm in Sweden – far more than we need.
const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, lon0 = 15, FE = 500000;
const e2 = f * (2 - f), n = f / (2 - f), ah = (a / (1 + n)) * (1 + n * n / 4 + n ** 4 / 64);
const A = e2, B = (5 * e2 ** 2 - e2 ** 3) / 6, C = (104 * e2 ** 3 - 45 * e2 ** 4) / 120, D = (1237 * e2 ** 4) / 1260;
const b1 = n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16 + (41 * n ** 4) / 180;
const b2 = (13 * n ** 2) / 48 - (3 * n ** 3) / 5 + (557 * n ** 4) / 1440;
const b3 = (61 * n ** 3) / 240 - (103 * n ** 4) / 140;
const b4 = (49561 * n ** 4) / 161280;
const d1 = n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96 - n ** 4 / 360;
const d2 = n ** 2 / 48 + n ** 3 / 15 - (437 * n ** 4) / 1440;
const d3 = (17 * n ** 3) / 480 - (37 * n ** 4) / 840;
const d4 = (4397 * n ** 4) / 161280;
const rad = Math.PI / 180;

export function wgsToSweref(lat: number, lon: number): { x: number; y: number } {
  const phi = lat * rad, dl = (lon - lon0) * rad, s = Math.sin(phi);
  const phiS = phi - s * Math.cos(phi) * (A + B * s ** 2 + C * s ** 4 + D * s ** 6);
  const xi = Math.atan(Math.tan(phiS) / Math.cos(dl)), eta = Math.atanh(Math.cos(phiS) * Math.sin(dl));
  const N = k0 * ah * (xi + b1 * Math.sin(2 * xi) * Math.cosh(2 * eta) + b2 * Math.sin(4 * xi) * Math.cosh(4 * eta) + b3 * Math.sin(6 * xi) * Math.cosh(6 * eta) + b4 * Math.sin(8 * xi) * Math.cosh(8 * eta));
  const E = FE + k0 * ah * (eta + b1 * Math.cos(2 * xi) * Math.sinh(2 * eta) + b2 * Math.cos(4 * xi) * Math.sinh(4 * eta) + b3 * Math.cos(6 * xi) * Math.sinh(6 * eta) + b4 * Math.cos(8 * xi) * Math.sinh(8 * eta));
  return { x: E, y: N };
}

export function swerefToWgs(x: number, y: number): { lat: number; lon: number } {
  const xi = y / (k0 * ah), eta = (x - FE) / (k0 * ah);
  const xp = xi - d1 * Math.sin(2 * xi) * Math.cosh(2 * eta) - d2 * Math.sin(4 * xi) * Math.cosh(4 * eta) - d3 * Math.sin(6 * xi) * Math.cosh(6 * eta) - d4 * Math.sin(8 * xi) * Math.cosh(8 * eta);
  const ep = eta - d1 * Math.cos(2 * xi) * Math.sinh(2 * eta) - d2 * Math.cos(4 * xi) * Math.sinh(4 * eta) - d3 * Math.cos(6 * xi) * Math.sinh(6 * eta) - d4 * Math.cos(8 * xi) * Math.sinh(8 * eta);
  const phiS = Math.asin(Math.sin(xp) / Math.cosh(ep)), dl = Math.atan(Math.sinh(ep) / Math.cos(xp));
  const As = e2 + e2 ** 2 + e2 ** 3 + e2 ** 4, Bs = -(7 * e2 ** 2 + 17 * e2 ** 3 + 30 * e2 ** 4) / 6, Cs = (224 * e2 ** 3 + 889 * e2 ** 4) / 120, Ds = -(4279 * e2 ** 4) / 1260;
  const s = Math.sin(phiS);
  const phi = phiS + s * Math.cos(phiS) * (As + Bs * s ** 2 + Cs * s ** 4 + Ds * s ** 6);
  return { lat: phi / rad, lon: lon0 + dl / rad };
}
