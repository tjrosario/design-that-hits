/**
 * lib/scene.ts
 *
 * Which of a design's photographs to post, so a run of Stories does not read as one shot.
 *
 * Every listing carries up to ten photographs and the card always led with the first of
 * them. That is why the feed looked like a template: the seller's first shot is a stack of
 * wrapped boxes on every listing, so six different papers opened on the same composition.
 * The variety was already in the catalog, sitting at indices the card never reached.
 *
 * Scenes are chosen here, never drawn. The printed artwork is the product, so the one
 * guarantee worth more than any scene is that nothing ever redraws it, and picking among
 * photographs that exist keeps that absolutely.
 *
 * What this cannot do is invent coverage. A listing holds the scenes it was shot in, which
 * is usually two or three distinct ones and not twelve, so `sceneCoverage` reports the gap
 * rather than hiding it behind a rotation that quietly repeats.
 *
 * `scene-plate.ts` fills that gap for designs that can afford it, and it is worth being
 * exact about the line between them. This file's objection was to compositing, on the
 * grounds that it keeps the artwork guarantee only approximately. That holds when the art
 * is cropped out of a mockup photograph, which carries that photograph's props and
 * lighting into every repeat. It does not hold when the art is the file the paper was
 * printed from: the backdrop is staged, the print on it is not redrawn, and the model that
 * made the backdrop never saw the design. So a plated scene needs a supplied swatch and a
 * design without one still posts only photographs that exist.
 */

import { rotate, type RotationKeys } from "@/lib/rotation";

/**
 * The scene types a Story can be set in, in the order they were specified.
 *
 * A named list rather than free text so the rotation log reads as something a person can
 * check, and so a gap in a design's coverage can be named.
 */
export const SCENE_TYPES = [
  "gift-stack",
  "flat-lay-workshop",
  "roll-lineup",
  "room-reveal",
  "texture-macro",
  "party-table",
  "shelfie",
  "wrapping-in-progress",
  "seasonal-set",
  "before-and-after",
  "window-light",
  "color-pop-studio",
] as const;

export type SceneType = (typeof SCENE_TYPES)[number];

/** What each type is, for the studio's own labels. */
export const SCENE_LABELS: Record<SceneType, string> = {
  "gift-stack": "Gift stack",
  "flat-lay-workshop": "Flat lay workshop",
  "roll-lineup": "Roll lineup",
  "room-reveal": "Room reveal",
  "texture-macro": "Texture macro",
  "party-table": "Party table",
  shelfie: "Shelfie",
  "wrapping-in-progress": "Wrapping in progress",
  "seasonal-set": "Seasonal set",
  "before-and-after": "Before and after",
  "window-light": "Window light",
  "color-pop-studio": "Color pop studio",
};

/**
 * What a frame looks like, in the four measures that actually vary between these shots.
 *
 * A probe over one listing's ten frames measured the spread of seven candidate measures.
 * Tone and color carried it: `chroma` ranged 0.391 across the set and `light` 0.300.
 * Composition did not: edge density ranged 0.057, the vertical center of mass 0.057 and
 * horizontal spread 0.029, because every frame is the same kind of staged product shot.
 * The three flat ones are left out rather than carried as decoration, since averaging a
 * measure that does not vary only dilutes the ones that do.
 *
 * Every value is 0..1 except `warm`, which is -1..1.
 */
export interface SceneSignature {
  /** Mean luminance. A snowy exterior reads near 0.51, a candlelit table near 0.21. */
  light: number;
  /** Mean saturation. Separates a desaturated winter exterior from a saturated interior. */
  chroma: number;
  /** Red against blue. Warm firelight is positive, cool daylight negative. */
  warm: number;
  /** Share of edge energy in the middle half of the frame, so a close subject scores high. */
  focus: number;
}

/**
 * How much each measure counts toward two frames being unalike.
 *
 * Weighted by the spread each one showed, so a measure that separates frames moves the
 * distance more than one that barely moves. `warm` and `focus` are held below the other
 * two because their spread was roughly half and a fifth of `chroma`'s.
 */
const WEIGHTS: Record<keyof SceneSignature, number> = {
  light: 1,
  chroma: 1,
  warm: 0.6,
  focus: 0.5,
};

/** How unalike two frames are. Zero is identical; the practical range here is 0 to about 0.6. */
export function sceneDistance(a: SceneSignature, b: SceneSignature): number {
  let total = 0;
  for (const key of Object.keys(WEIGHTS) as (keyof SceneSignature)[]) {
    total += WEIGHTS[key] * (a[key] - b[key]) ** 2;
  }
  return Math.sqrt(total);
}

/** A photograph, with whatever is known about the scene it was taken in. */
export interface Shot {
  /** The image URL, which is also its identity within a design. */
  url: string;
  signature: SceneSignature;
  /** Set where a frame has been named by a labeling pass. Nothing sets it yet. */
  type?: SceneType | null;
}

/**
 * The tonal band a frame falls in, used where no scene type is known.
 *
 * Classifying these frames into the twelve types needs a labeling pass this does not
 * have, and guessing one from four numbers would put a name on the log that the pixels do
 * not support. A band is the honest unit the signature can carry: it says two frames are
 * tonally unalike, which is exactly what the no-repeat rule needs, and it says nothing
 * about props or camera, which the signature cannot see.
 */
export function tonalBand(signature: SceneSignature): string {
  const light = signature.light < 0.3 ? "dim" : signature.light < 0.45 ? "mid" : "bright";
  const chroma = signature.chroma < 0.3 ? "muted" : signature.chroma < 0.47 ? "even" : "rich";
  return `${light}-${chroma}`;
}

/**
 * What a shot is grouped as for the no-repeat rule: its scene type, or its tonal band.
 *
 * Named types win where they exist, so a log reads in the specified vocabulary wherever it
 * can. A band stands in elsewhere rather than leaving the group undefined, which would
 * make every unlabeled frame one group and defeat the rule on exactly the frames that
 * need it most.
 */
export function sceneGroup(shot: Shot): string {
  return shot.type ?? tonalBand(shot.signature);
}

const SHOT_KEYS: RotationKeys<Shot> = {
  groupOf: sceneGroup,
  // Remembered by URL, so two frames in one band still both get a turn before either repeats.
  keyOf: (shot) => shot.url,
  /* A different band is not yet a different-looking frame: two frames either side of a
     band edge measured 0.072 apart, which is the seam that made the feed look templated.
     Scored against the recent picks rather than the last one, so a run cannot settle into
     alternating between the two frames furthest apart. */
  prefer: (shot, recent) =>
    Math.min(...recent.map((seen) => sceneDistance(shot.signature, seen.signature))),
};

/**
 * A design's shots ordered for posting, so neighbors are unalike and all get a turn.
 *
 * The first shot is left where it is. It is the seller's chosen hero and the one most
 * likely to read as the product within the first second, which is the one thing a Story
 * cannot afford to lose; the rotation applies from the second post onward.
 */
export function sceneRotation(shots: readonly Shot[], count: number): Shot[] {
  if (shots.length === 0) return [];
  if (shots.length === 1) return Array.from({ length: count }, () => shots[0]);
  const [hero, ...rest] = shots;
  // Seeded with the hero, so the second post is held away from the one it follows.
  const tail = rotate(rest, Math.max(0, count - 1), SHOT_KEYS, hero);
  return [hero, ...tail].slice(0, count);
}

/** One post's photograph, and the scene group it is logged under. */
export interface ScenePick {
  photo: string;
  /** The named type where one is known, else the tonal band. Never empty. */
  scene: string;
}

/**
 * Which photograph each of a design's versions posts, and what to log it as.
 *
 * The one entry point the card builder needs, so the fallbacks live here under test
 * rather than being spelled out again at the call site.
 *
 * Falls back to catalog order whenever the rotation cannot be trusted: a design whose
 * frames have not been measured yet, or one with a single measured frame, has nothing to
 * order by. That happens for real, because a listing can arrive between a catalog sync
 * and the next signature pass, and posting it in catalog order is right where guessing
 * would not be.
 */
export function scenePlan(
  photos: readonly string[],
  count: number,
  signatureOf: (photo: string) => SceneSignature | null,
): ScenePick[] {
  if (photos.length === 0 || count <= 0) return [];

  const measured: Shot[] = [];
  for (const photo of photos) {
    const signature = signatureOf(photo);
    if (signature) measured.push({ url: photo, signature });
  }

  /* The hero has to stay first whatever happens, because it is the frame most likely to
     read as the product inside the first second. Where it is unmeasured the rotation runs
     over the rest and the hero is put back on the front. */
  const heroMeasured = measured[0]?.url === photos[0];
  const pool = heroMeasured ? measured : measured.filter((shot) => shot.url !== photos[0]);

  /* Enough measured frames to fill the run without repeating, or catalog order instead.
     Two measured frames and three versions used to print the second one twice while
     unmeasured frames sat unused, which a capped or partly failed measuring pass makes a
     normal outcome rather than an exotic one. */
  if (pool.length < Math.min(count, photos.length)) {
    return Array.from({ length: count }, (_, i) => {
      const photo = photos[i % photos.length];
      const signature = signatureOf(photo);
      return { photo, scene: signature ? tonalBand(signature) : "unmeasured" };
    });
  }

  const toPick = (shot: Shot): ScenePick => ({ photo: shot.url, scene: sceneGroup(shot) });
  if (heroMeasured) return sceneRotation(pool, count).map(toPick);

  // The unmeasured hero keeps the front; the measured frames rotate behind it.
  const hero: ScenePick = { photo: photos[0], scene: "unmeasured" };
  return [hero, ...rotate(pool, count - 1, SHOT_KEYS).map(toPick)].slice(0, count);
}

/** What a design's shots cover, and what they do not. */
export interface SceneCoverage {
  /** Distinct groups the design's shots fall into, named types and tonal bands alike. */
  groups: string[];
  /** Named scene types the design actually has a frame for. */
  types: SceneType[];
  /** Named scene types it has none for, which is what a generation pass would fill. */
  missing: SceneType[];
  /**
   * The closest two consecutive frames get in the posting order.
   *
   * The number worth watching. A run's worst seam is what makes a feed look repetitive,
   * not its average, so this reports the minimum rather than the mean.
   */
  tightestSeam: number;
}

export function sceneCoverage(shots: readonly Shot[]): SceneCoverage {
  const ordered = sceneRotation(shots, shots.length);
  const types = SCENE_TYPES.filter((type) => shots.some((shot) => shot.type === type));
  const seams = ordered
    .slice(1)
    .map((shot, i) => sceneDistance(ordered[i].signature, shot.signature));
  return {
    groups: [...new Set(shots.map(sceneGroup))],
    types,
    missing: SCENE_TYPES.filter((type) => !types.includes(type)),
    tightestSeam: seams.length > 0 ? Math.min(...seams) : 0,
  };
}
