/**
 * lib/plate-assets.ts
 *
 * Reading the bytes a composited scene is made of.
 *
 * Kept apart from `scene-plate.ts` and `pattern-data.ts` because those two are reached
 * from the studio's client components through `story.ts`, and a `node:fs` import in that
 * graph fails the build. Only the story image route imports this.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import type { ScenePlate } from "@/lib/scene-plate";

/**
 * A plate's bytes.
 *
 * Read rather than imported, like the fonts beside them, so both need the same
 * `outputFileTracingIncludes` entry or the route 500s on its first production request.
 */
export const plateFile = (plate: ScenePlate): Promise<Buffer> =>
  readFile(path.join(process.cwd(), "src/assets/plates", `${plate.id}.jpg`));

/** A design's flat pattern swatch. Only call this for a slug in `PATTERNED`. */
export const patternArt = (slug: string): Promise<Buffer> =>
  readFile(path.join(process.cwd(), "src/assets/patterns", `${slug}.jpg`));
