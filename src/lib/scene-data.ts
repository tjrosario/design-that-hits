/**
 * lib/scene-data.ts
 *
 * The measured look of every catalog photograph, loaded once.
 *
 * Kept apart from `scene.ts` so the rules stay testable without the data: every test in
 * `scene.test.ts` runs on signatures written into the test, and none of them break when
 * the catalog resyncs and this file changes under them.
 *
 * Written by `scripts/scene-signatures.mjs`, on the schedule that syncs the catalog.
 */

import signatures from "@/data/scene-signatures.json";
import { etsyImageId } from "@/lib/images";
import type { SceneSignature } from "@/lib/scene";

const MEASURED = signatures as Record<string, SceneSignature>;

/**
 * What a photograph looks like, or null where it has not been measured.
 *
 * Null is normal rather than exceptional. A listing can arrive in a catalog sync and be
 * posted before the next signature pass reaches it, so the caller falls back to catalog
 * order instead of treating a missing measure as a failure.
 */
export function signatureOf(url: string): SceneSignature | null {
  const id = etsyImageId(url);
  return id ? MEASURED[id] ?? null : null;
}

/** How many frames have been measured, for the studio to report coverage. */
export const MEASURED_FRAMES = Object.keys(MEASURED).length;
