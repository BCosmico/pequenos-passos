// ETRS89 / PT-TM06 (EPSG:3763) to longitude/latitude: inverse Transverse Mercator on GRS80 (Snyder 1987, eq. 8-17 to 8-25).
const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
const rad = Math.PI / 180, lat0 = 39.66825833333333 * rad, lon0 = -8.133108333333334 * rad;
const arc = (p) => a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p
  - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
  + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));

export function fromTm06([x, y]) {
  const mu = (arc(lat0) + y) / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const C = ep2 * Math.cos(p1) ** 2, T = Math.tan(p1) ** 2, s = 1 - e2 * Math.sin(p1) ** 2;
  const N = a / Math.sqrt(s), R = a * (1 - e2) / s ** 1.5, D = x / N;
  const lat = p1 - (N * Math.tan(p1) / R) * (D ** 2 / 2 - (5 + 3 * T + 10 * C - 4 * C ** 2 - 9 * ep2) * D ** 4 / 24
    + (61 + 90 * T + 298 * C + 45 * T ** 2 - 252 * ep2 - 3 * C ** 2) * D ** 6 / 720);
  const lon = lon0 + (D - (1 + 2 * T + C) * D ** 3 / 6
    + (5 - 2 * C + 28 * T - 3 * C ** 2 + 8 * ep2 + 24 * T ** 2) * D ** 5 / 120) / Math.cos(p1);
  return [lon / rad, lat / rad];
}
