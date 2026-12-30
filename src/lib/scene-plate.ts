/**
 * lib/scene-plate.ts
 *
 * The scene plates on disk, and the rotation that deals them out.
 *
 * `scene.ts` picks among photographs the seller already took, which is the better source
 * when it has one: a real shot of the paper beats a composite of it. What it cannot do is
 * invent coverage, and `sceneCoverage` has been reporting that gap rather than hiding it.
 * A listing is shot in two or three settings, so eight of the twelve scene types have
 * never existed for any design in this catalog.
 *
 * A plate fills one of those gaps without redrawing anything. Each is a photograph of a
 * styled scene whose every product surface was shot as flat cyan, so the artwork is
 * composited from the listing's own photograph at render time and the printed pattern is
 * never generated. That is the distinction `scene.ts` draws: the plate's backdrop is
 * staged, the print on it is not.
 *
 * Plates are named for the type they belong to, so this list is the directory and a
 * mislabeled scene is visible in `ls` rather than buried in a map.
 */

import { rotate, type RotationKeys } from "@/lib/rotation";
import { SCENE_TYPES, type SceneType } from "@/lib/scene";

/** How many plates exist per scene type. Every type carries the same number. */
const PER_TYPE = 3;

export interface ScenePlate {
  /** Doubles as the file's basename: `src/assets/plates/<id>.jpg`. */
  id: string;
  type: SceneType;
}

/**
 * Every plate, grouped by type in the order the types were specified.
 *
 * Three variants a type, so a type recurring across a long run of Stories is not the same
 * photograph twice. A plate's bytes are read on demand rather than imported, so a missing
 * file rejects the render instead of serving a frame with a hole in it.
 */
export const SCENE_PLATES: ScenePlate[] = SCENE_TYPES.flatMap((type) =>
  Array.from({ length: PER_TYPE }, (_, i) => ({ id: `${type}-${i + 1}`, type }))
);

const BY_ID = new Map(SCENE_PLATES.map((p) => [p.id, p]));

export const scenePlate = (id: string): ScenePlate | null => BY_ID.get(id) ?? null;

/**
 * Rotation keys for plates: never the same type twice running, and all twelve before any
 * repeats.
 *
 * `cycleGroups` is what the brief asked for in the words "cycle all before repeating any",
 * and `rotation.ts` already implements exactly that, so there is no second rotation here.
 * The group is the scene type rather than a measured tonal band because a plate's type is
 * known by construction: nothing has to look at the pixels to label it.
 */
const PLATE_KEYS: RotationKeys<ScenePlate> = {
  groupOf: (plate) => plate.type,
  keyOf: (plate) => plate.id,
  cycleGroups: true,
};

/**
 * `count` plates in rotation order, starting after `from`.
 *
 * Deterministic for a given start, so a card's plate assignment is stable across rebuilds
 * and the version hash it feeds stays valid for the year the image is cached.
 */
export function platePlan(count: number, from: ScenePlate | null = null): ScenePlate[] {
  return rotate(SCENE_PLATES, count, PLATE_KEYS, from);
}
