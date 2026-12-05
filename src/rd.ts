// Rijksdriehoeksstelsel (RD New, EPSG:28992 – the horizontal part of 3DBAG's EPSG:7415) ↔ WGS84.
// Polynomial approximation by Schreutelkamp & Strang van Hees (≈ 1 m accuracy in the Netherlands), which is plenty
// for matching footprints and roof directions.
const X0 = 155000, Y0 = 463000, PHI0 = 52.1551744, LAM0 = 5.38720621;

// [p, q, coefficient]: p = power of dX (or dφ), q = power of dY (or dλ)
const K: [number, number, number][] = [[0, 1, 3235.65389], [2, 0, -32.58297], [0, 2, -0.2475], [2, 1, -0.84978], [0, 3, -0.0655], [2, 2, -0.01709], [1, 0, -0.00738], [4, 0, 0.0053], [2, 3, -0.00039], [4, 1, 0.00033], [1, 1, -0.00012]];
const L: [number, number, number][] = [[1, 0, 5260.52916], [1, 1, 105.94684], [1, 2, 2.45656], [3, 0, -0.81885], [1, 3, 0.05594], [3, 1, -0.05607], [0, 1, 0.01199], [3, 2, -0.00256], [1, 4, 0.00128], [0, 2, 0.00022], [2, 0, -0.00022], [5, 0, 0.00026]];
const R: [number, number, number][] = [[0, 1, 190094.945], [1, 1, -11832.228], [2, 1, -114.221], [0, 3, -32.391], [1, 0, -0.705], [3, 1, -2.34], [1, 3, -0.608], [0, 2, -0.008], [2, 3, 0.148]];
const S: [number, number, number][] = [[1, 0, 309056.544], [0, 2, 3638.893], [2, 0, 73.077], [1, 2, -157.984], [3, 0, 59.788], [0, 1, 0.433], [2, 2, -6.439], [1, 1, -0.032], [0, 4, 0.092], [1, 4, -0.054]];
const poly = (t: [number, number, number][], a: number, b: number) => t.reduce((s, [p, q, c]) => s + c * a ** p * b ** q, 0);

export function rdToWgs(x: number, y: number): { lat: number; lon: number } {
  const dx = (x - X0) * 1e-5, dy = (y - Y0) * 1e-5;
  return { lat: PHI0 + poly(K, dx, dy) / 3600, lon: LAM0 + poly(L, dx, dy) / 3600 };
}

export function wgsToRd(lat: number, lon: number): { x: number; y: number } {
  const dp = 0.36 * (lat - PHI0), dl = 0.36 * (lon - LAM0);
  return { x: X0 + poly(R, dp, dl), y: Y0 + poly(S, dp, dl) };
}

/** Angle (degrees, clockwise) from true north to RD grid north at a point: true bearing = grid bearing + this. */
export function gridConvergence(x: number, y: number): number {
  const a = rdToWgs(x, y), b = rdToWgs(x, y + 100);
  const dx = (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), dy = b.lat - a.lat;
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}
