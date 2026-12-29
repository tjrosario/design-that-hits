#!/usr/bin/env node
/**
 * scripts/scene-signatures.mjs
 *
 * Measures what each catalog photograph looks like, so the Story rotation can avoid
 * posting two frames that look alike back to back.
 *
 * Written out as data rather than computed when a card is built, because a card is built
 * on a request and this reads pixels: measuring ten 2048px photographs per card inside a
 * render would cost more than the render. It runs where `sync-catalog.mjs` runs, on the
 * same schedule and against the catalog that job has just written.
 *
 * Incremental by default. A frame's signature never changes once measured, because the
 * Etsy image id names immutable bytes, so only ids missing from the output are fetched.
 * A full catalog pass is ~6,000 frames; a sync that adds four listings fetches forty.
 *
 *   node scripts/scene-signatures.mjs [--limit N] [--all] [--concurrency N]
 */

import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const CATALOG = path.join(ROOT, "src/data/catalog.json");
const OUT = path.join(ROOT, "src/data/scene-signatures.json");

/**
 * The Etsy variant measured, which is not the one rendered.
 *
 * Square and at least as wide as the 96px working size. The three square variants agree
 * to within 0.005 on every measure, so the smallest usable one is the right one: 300x300
 * is 34 KB against full size's 540 KB and sits 0.0085 away from it, which is 7% of the
 * tightest seam the rotation has to resolve.
 *
 * The cropped variants are not interchangeable. `340x270` and `180x135` are 4:3 rather
 * than square, which moved `light` by 0.044 on the same frame, half the gap the rotation
 * exists to open.
 */
const VARIANT = "il_300x300";

/** The working size every frame is reduced to before measuring. */
const N = 96;

const ETSY_VARIANT = /\/il_[^./]+\./;
/** The Etsy image id, which names immutable bytes and so is a stable key. */
const idOf = (url) => url.match(/\/il_[^./]+\.(\d+)_/)?.[1] ?? null;

async function measure(buffer) {
  /* Forced to three channels: a grayscale JPEG read as RGB would index past the buffer
     and write NaN, which JSON stores as null and `sceneDistance` then returns NaN for. */
  const { data, info } = await sharp(buffer)
    .resize(N, N, { fit: "cover" })
    .toColorspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error(`expected 3 channels, got ${info.channels}`);

  const lum = new Float64Array(N * N);
  let red = 0;
  let blue = 0;
  let saturation = 0;
  for (let i = 0; i < N * N; i++) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    red += r;
    blue += b;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    saturation += max === 0 ? 0 : (max - min) / max;
    lum[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }
  const pixels = N * N;

  // Gradient magnitude per pixel, then how much of it sits in the middle half of the frame.
  let center = 0;
  let all = 0;
  for (let y = 1; y < N - 1; y++) {
    for (let x = 1; x < N - 1; x++) {
      const i = y * N + x;
      const edge = Math.hypot(lum[i + 1] - lum[i - 1], lum[i + N] - lum[i - N]);
      if (x > N * 0.25 && x < N * 0.75 && y > N * 0.25 && y < N * 0.75) center += edge;
      all += edge;
    }
  }

  const round = (v) => Math.round(v * 1000) / 1000;
  let light = 0;
  for (let i = 0; i < pixels; i++) light += lum[i];
  return {
    light: round(light / pixels),
    chroma: round(saturation / pixels),
    warm: round((red - blue) / pixels / 255),
    focus: round(all ? center / all : 0.25),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name, fallback) => {
    const i = args.indexOf(name);
    return i === -1 ? fallback : Number(args[i + 1]);
  };
  const limit = flag("--limit", Infinity);
  const concurrency = Math.max(1, flag("--concurrency", 8));
  const all = args.includes("--all");

  /* `--all` replaces the file rather than adding to it, so capping the same run would
     write only the cap and drop every frame it did not reach. */
  if (all && Number.isFinite(limit)) {
    console.error("--all re-measures the whole catalog and cannot be combined with --limit");
    process.exit(2);
  }

  const catalog = JSON.parse(await readFile(CATALOG, "utf8"));
  const listings = Array.isArray(catalog) ? catalog : (catalog.listings ?? []);

  const urls = new Map();
  for (const listing of listings) {
    const shots = [listing.image?.url, ...(listing.images ?? []).map((i) => (typeof i === "string" ? i : i?.url))];
    for (const url of shots) {
      const id = url && idOf(url);
      if (id && !urls.has(id)) urls.set(id, url.replace(ETSY_VARIANT, `/${VARIANT}.`));
    }
  }

  const existing = all || !existsSync(OUT) ? {} : JSON.parse(await readFile(OUT, "utf8"));
  const todo = [...urls.entries()].filter(([id]) => !existing[id]).slice(0, limit);
  console.log(`${urls.size} frames in the catalog, ${Object.keys(existing).length} already measured, ${todo.length} to do`);
  if (todo.length === 0) return;

  const out = { ...existing };
  let done = 0;
  let failed = 0;
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const [id, url] = job;
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          out[id] = await measure(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          // A frame that cannot be measured is left out, and the rotation falls back for it.
          failed++;
          console.warn(`  ${id}: ${error.message}`);
        }
        if (++done % 100 === 0) console.log(`  ${done}/${todo.length}`);
      }
    }),
  );

  /* Sorted and one frame per line, so a re-run's diff is the frames it added rather than
     the whole file. Written as a single line it was 390 KB of unreadable churn on every
     sync that landed a listing. */
  const lines = Object.keys(out)
    .sort()
    .map((key) => `  ${JSON.stringify(key)}: ${JSON.stringify(out[key])}`);
  await writeFile(OUT, `{\n${lines.join(",\n")}\n}\n`);
  console.log(`measured ${done - failed}, failed ${failed}, ${Object.keys(sorted).length} total -> ${path.relative(ROOT, OUT)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
