/**
 * lib/plate-composite.ts
 *
 * Painting a design's real artwork onto a scene plate's keyed surfaces.
 *
 * A plate is a photograph of a styled scene in which every product surface was shot as
 * flat cyan. Nothing here draws the pattern: it samples the listing's own photograph and
 * maps it onto each surface, so the print that reaches the frame is the printed artwork
 * and not a model's idea of it. The image model that made the plate never saw the design.
 *
 * Each connected run of key pixels is fitted its own quad and its own homography, so a row
 * of rolls gets a mapping each rather than one sheet stretched across the frame. Props
 * that are not cyan (ribbon, pine, hands, scissors, kraft boxes) fall outside the key and
 * therefore occlude the pattern without any cutout work.
 */

import sharp from "sharp";
import { keyed, tinted } from "@/lib/chroma-key";

/**
 * How many plate pixels one repeat of the pattern covers.
 *
 * A size rather than a repeat count. A fixed count squeezed the same number of repeats
 * into a 100px-wide roll and a 900px-wide sheet, which read as vertical streaking on
 * everything narrow; measuring the surface keeps the print at one physical scale.
 */
const TILE = 340;

/** How far the rim is chased outward, in pixels, to cover the plates' antialiasing. */
const RIM = 2;

/** Below this share of the frame a surface is edge fringe, too small to carry a quad. */
const FRINGE = 0.0005;

/** A quad covering less than this share of its own area is overshooting a bent surface. */
const FIT = 0.62;

/** Shading is clamped here so a blown highlight on the plate cannot wash the art out. */
const MAX_SHADE = 1.35;

type Point = [number, number];
type Quad = [Point, Point, Point, Point];

const span = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A surface's own width and height in plate pixels, averaged over its opposite edges. */
const sides = (q: Quad): [number, number] => [
  (span(q[0], q[1]) + span(q[3], q[2])) / 2,
  (span(q[0], q[3]) + span(q[1], q[2])) / 2,
];

const area = (q: Quad) =>
  Math.abs(
    q[0][0] * (q[1][1] - q[3][1]) +
      q[1][0] * (q[2][1] - q[0][1]) +
      q[2][0] * (q[3][1] - q[1][1]) +
      q[3][0] * (q[0][1] - q[2][1])
  ) / 2;

/**
 * The box along a surface's own axes, from the covariance of its pixels.
 *
 * The fallback for a surface the diagonal corners fit badly: an L-shaped or many-sided
 * one, or an elongated runner or roll, which the diagonals turn into a diamond lying
 * across the length instead of a box along it.
 */
function orientedBox(xs: number[], ys: number[]): Quad {
  const n = xs.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  sxx /= n;
  sxy /= n;
  syy /= n;

  // The principal axis is the eigenvector of the larger eigenvalue of the 2x2 covariance.
  const mid = (sxx + syy) / 2;
  const half = Math.sqrt(Math.max(0, ((sxx - syy) / 2) ** 2 + sxy * sxy));
  let ex = sxy;
  let ey = mid + half - sxx;
  if (Math.abs(ex) < 1e-9 && Math.abs(ey) < 1e-9) {
    ex = 1;
    ey = 0;
  }
  const len = Math.hypot(ex, ey);
  ex /= len;
  ey /= len;

  let aMin = Infinity;
  let aMax = -Infinity;
  let bMin = Infinity;
  let bMax = -Infinity;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    const a = dx * ex + dy * ey;
    const b = -dx * ey + dy * ex;
    if (a < aMin) aMin = a;
    if (a > aMax) aMax = a;
    if (b < bMin) bMin = b;
    if (b > bMax) bMax = b;
  }
  const at = (a: number, b: number): Point => [mx + a * ex - b * ey, my + a * ey + b * ex];
  return [at(aMin, bMin), at(aMax, bMin), at(aMax, bMax), at(aMin, bMax)];
}

/**
 * The projective map from plate pixel to unit square, as an 8-vector.
 *
 * Solved in this direction so the paint loop can walk destination pixels and sample the
 * art, which needs no matrix inverse. Gaussian elimination with partial pivoting.
 */
function solve(dst: Quad, src: Quad): number[] {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = dst[i];
    const [x, y] = src[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }
  for (let c = 0; c < 8; c++) {
    let piv = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    [b[c], b[piv]] = [b[piv], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  return b.map((v, i) => v / A[i][i]);
}

const UNIT: Quad = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/** Real wrapping paper repeats by translation, so repeats wrap rather than mirror. */
const wrap = (t: number) => ((t % 1) + 1) % 1;

export class PlateCompositeError extends Error {}

export interface PlateComposite {
  /** Raw RGB, ready for sharp or for a direct pixel assertion. */
  data: Buffer;
  width: number;
  height: number;
  /** How many keyed surfaces were fitted a quad, which is the scene's product count. */
  surfaces: number;
}

/**
 * Paints `art` onto every keyed surface of `plate`.
 *
 * `art` should be a flat crop of the pattern with no props in it; it is tiled, so a crop
 * carrying a scissor handle repeats that handle across the whole surface.
 */
export async function compositePlate(
  plate: Buffer,
  art: Buffer,
  options: { tile?: number } = {}
): Promise<PlateComposite> {
  const tile = options.tile ?? TILE;

  const { data: px, info } = await sharp(plate)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const N = W * H;

  const mask = new Uint8Array(N);
  const lum = new Float32Array(N);
  for (let p = 0, i = 0; p < N; p++, i += 3) {
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    lum[p] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (keyed(r, g, b)) mask[p] = 1;
  }

  // Grow into tinted neighbors only, so the rim is covered without reaching onto a prop.
  for (let pass = 0; pass < RIM; pass++) {
    const grown: number[] = [];
    for (let p = 0; p < N; p++) {
      if (mask[p]) continue;
      const i = p * 3;
      if (!tinted(px[i], px[i + 1], px[i + 2])) continue;
      const x = p % W;
      const y = (p / W) | 0;
      if (
        (x > 0 && mask[p - 1]) ||
        (x < W - 1 && mask[p + 1]) ||
        (y > 0 && mask[p - W]) ||
        (y < H - 1 && mask[p + W])
      )
        grown.push(p);
    }
    for (const p of grown) mask[p] = 1;
  }

  // Each connected run of key pixels is one surface and gets its own mapping.
  const label = new Int32Array(N).fill(-1);
  const stack = new Int32Array(N);
  const regions: { count: number; quad: Quad; ref: number }[] = [];
  for (let seed = 0; seed < N; seed++) {
    if (!mask[seed] || label[seed] !== -1) continue;
    const id = regions.length;
    let top = 0;
    stack[top++] = seed;
    label[seed] = id;
    const corners = [
      { score: (x: number, y: number) => x + y, best: Infinity, at: 0 },
      { score: (x: number, y: number) => -x + y, best: Infinity, at: 0 },
      { score: (x: number, y: number) => -x - y, best: Infinity, at: 0 },
      { score: (x: number, y: number) => x - y, best: Infinity, at: 0 },
    ];
    const xs: number[] = [];
    const ys: number[] = [];
    const lums: number[] = [];
    while (top > 0) {
      const p = stack[--top];
      const x = p % W;
      const y = (p / W) | 0;
      xs.push(x);
      ys.push(y);
      lums.push(lum[p]);
      for (const c of corners) {
        const v = c.score(x, y);
        if (v < c.best) {
          c.best = v;
          c.at = p;
        }
      }
      if (x > 0 && mask[p - 1] && label[p - 1] === -1) {
        label[p - 1] = id;
        stack[top++] = p - 1;
      }
      if (x < W - 1 && mask[p + 1] && label[p + 1] === -1) {
        label[p + 1] = id;
        stack[top++] = p + 1;
      }
      if (y > 0 && mask[p - W] && label[p - W] === -1) {
        label[p - W] = id;
        stack[top++] = p - W;
      }
      if (y < H - 1 && mask[p + W] && label[p + W] === -1) {
        label[p + W] = id;
        stack[top++] = p + W;
      }
    }
    lums.sort((a, b) => a - b);
    const diag = corners.map((c) => [c.at % W, (c.at / W) | 0] as Point) as Quad;
    const diagArea = area(diag);
    const quad = diagArea > 0 && xs.length / diagArea >= FIT ? diag : orientedBox(xs, ys);
    regions.push({
      count: xs.length,
      quad,
      /*
        The surface's bright end, so lit paper lands near 1 and shadowed paper darkens the
        art by the ratio the plate's own paper was darkened. Per surface, so a roll in
        shadow is not flattened by a brighter roll standing beside it.
      */
      ref: lums[Math.floor(0.85 * (lums.length - 1))],
    });
  }
  if (regions.length === 0) throw new PlateCompositeError("no keyed surface in this plate");

  const { data: ap, info: artInfo } = await sharp(art)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const AW = artInfo.width;
  const AH = artInfo.height;
  let mr = 0;
  let mg = 0;
  let mb = 0;
  for (let i = 0; i < AW * AH * 3; i += 3) {
    mr += ap[i];
    mg += ap[i + 1];
    mb += ap[i + 2];
  }
  const mean: [number, number, number] = [
    mr / (AW * AH),
    mg / (AW * AH),
    mb / (AW * AH),
  ];

  /*
    Every surface is painted, large or small. A region left out shows the raw key color,
    which is how cyan ribbon knots and cyan frame edges reached the first composites.
  */
  const plan = regions.map((r) =>
    r.count >= FRINGE * N
      ? {
          h: solve(r.quad, UNIT),
          ref: r.ref,
          rep: sides(r.quad).map((d) => Math.max(1, d / tile)),
        }
      : { h: null, ref: r.ref, rep: [] as number[] }
  );

  const out = Buffer.from(px);
  for (let p = 0, i = 0; p < N; p++, i += 3) {
    const id = label[p];
    if (id === -1) continue;
    const slot = plan[id];
    const shade = Math.min(MAX_SHADE, lum[p] / slot.ref);
    let cr = mean[0];
    let cg = mean[1];
    let cb = mean[2];
    if (slot.h) {
      const x = p % W;
      const y = (p / W) | 0;
      const h = slot.h;
      const d = h[6] * x + h[7] * y + 1;
      const u = (h[0] * x + h[1] * y + h[2]) / d;
      const v = (h[3] * x + h[4] * y + h[5]) / d;
      const su = Math.min(AW - 1, Math.max(0, Math.round(wrap(u * slot.rep[0]) * (AW - 1))));
      const sv = Math.min(AH - 1, Math.max(0, Math.round(wrap(v * slot.rep[1]) * (AH - 1))));
      const s = (sv * AW + su) * 3;
      cr = ap[s];
      cg = ap[s + 1];
      cb = ap[s + 2];
    }
    out[i] = Math.min(255, cr * shade);
    out[i + 1] = Math.min(255, cg * shade);
    out[i + 2] = Math.min(255, cb * shade);
  }

  return {
    data: out,
    width: W,
    height: H,
    surfaces: plan.filter((s) => s.h).length,
  };
}
