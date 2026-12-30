/**
 * lib/pattern-data.ts
 *
 * Which designs have a flat swatch of their printed artwork committed, and so can have
 * their Stories composited onto scene plates.
 *
 * A committed list rather than a directory read, for the same reason `scene-data.ts`
 * carries one: `story.ts` reaches the browser through the studio's client components, so
 * anything it imports has to bundle there, and `node:fs` does not. `pattern-art.test.ts`
 * asserts this matches `src/assets/patterns`, so the two cannot drift unnoticed.
 */

import swatches from "@/data/pattern-swatches.json";

/** Listing slugs with a swatch in `src/assets/patterns/<slug>.jpg`. */
export const PATTERNED: ReadonlySet<string> = new Set(swatches as string[]);
