import { describe, expect, it } from "vitest";
import { rotate, nextInRotation, startRotation } from "@/lib/rotation";
import {
  SCENE_TYPES,
  sceneCoverage,
  sceneDistance,
  sceneGroup,
  sceneRotation,
  tonalBand,
  type SceneSignature,
  type Shot,
} from "@/lib/scene";

/**
 * One real listing's ten frames, measured rather than invented.
 *
 * These are the signatures of the Raccoon Christmas paper's own photographs, which is the
 * set the weighting was derived from: `r2` is the snowy exterior, `r1` the candlelit
 * table, `r7` the top-down flat lay. Invented numbers would let the rotation pass on a
 * spread no catalog frame actually has.
 */
const MEASURED: Record<string, SceneSignature> = {
  r0: { light: 0.288, chroma: 0.475, warm: 0.142, focus: 0.362 },
  r1: { light: 0.212, chroma: 0.532, warm: 0.132, focus: 0.422 },
  r2: { light: 0.512, chroma: 0.172, warm: 0.036, focus: 0.339 },
  r3: { light: 0.452, chroma: 0.398, warm: 0.187, focus: 0.325 },
  r4: { light: 0.274, chroma: 0.44, warm: 0.151, focus: 0.351 },
  r5: { light: 0.299, chroma: 0.563, warm: 0.218, focus: 0.312 },
  r6: { light: 0.312, chroma: 0.505, warm: 0.167, focus: 0.326 },
  r7: { light: 0.41, chroma: 0.448, warm: 0.187, focus: 0.339 },
  r8: { light: 0.348, chroma: 0.388, warm: 0.126, focus: 0.345 },
  r9: { light: 0.482, chroma: 0.311, warm: 0.133, focus: 0.344 },
};

const shots: Shot[] = Object.entries(MEASURED).map(([url, signature]) => ({ url, signature }));

describe("rotation", () => {
  const keys = { groupOf: (s: string) => s };

  it("never gives the same group twice running", () => {
    const run = rotate(["a", "b", "c"], 30, keys);
    for (let i = 1; i < run.length; i++) {
      expect(run[i], `${run[i]} repeated at ${i}`).not.toBe(run[i - 1]);
    }
  });

  it("gives everything a turn before anything gets a second", () => {
    const pool = ["a", "b", "c", "d"];
    const run = rotate(pool, pool.length, keys);
    expect([...run].sort()).toEqual([...pool].sort());
  });

  it("cycles rather than running out when the run is longer than the pool", () => {
    const run = rotate(["a", "b", "c"], 9, keys);
    expect(run).toHaveLength(9);
    // Three full turns of a three-item pool, so each appears exactly three times.
    for (const item of ["a", "b", "c"]) {
      expect(run.filter((x) => x === item)).toHaveLength(3);
    }
  });

  /*
    A pool of one has to repeat: there is no second group to alternate with. Returning
    nothing would be worse than repeating, because the caller has a post to fill.
  */
  it("repeats a single-item pool rather than returning nothing", () => {
    expect(rotate(["only"], 3, keys)).toEqual(["only", "only", "only"]);
  });

  /*
    The guarantees, checked on skewed pools rather than one even one.

    An even pool agrees with every ordering, so a test on one cannot tell whether a rule
    holds or whether the pool was simply too kind. These are the shapes that break things:
    nine items of one group and one of another, where spending groups evenly would use the
    lone item five times and leave four of the nine untouched.
  */
  const skewed = (groups: number[], seed: number) =>
    groups.flatMap((count, g) =>
      Array.from({ length: count }, (_, i) => ({ id: `g${g}-i${i}-${seed}`, group: `g${g}` })),
    );
  const SHAPES = [[9, 1], [1, 9], [5, 1, 1], [1, 1, 1, 1], [12, 2, 1], [2, 2, 2], [20, 1]];
  const itemKeys = { groupOf: (x: { group: string }) => x.group, keyOf: (x: { id: string }) => x.id };

  it("spends every item before repeating any, on skewed pools", () => {
    for (const [s, shape] of SHAPES.entries()) {
      const pool = skewed(shape, s);
      const run = rotate(pool, pool.length, itemKeys);
      expect(new Set(run.map((x) => x.id)).size, `shape ${shape.join("/")} lost an item`).toBe(
        pool.length,
      );
    }
  });

  it("spends every group before repeating any, when asked to cycle groups", () => {
    for (const [s, shape] of SHAPES.entries()) {
      const pool = skewed(shape, s);
      const run = rotate(pool, shape.length, { ...itemKeys, cycleGroups: true });
      expect(new Set(run.map((x) => x.group)).size, `shape ${shape.join("/")} repeated a group`).toBe(
        shape.length,
      );
    }
  });

  it("never puts two of a group back to back while the pool is balanced", () => {
    for (const [s, shape] of [[3, 3, 3], [4, 4], [2, 2, 2, 2]].entries()) {
      const pool = skewed(shape, s);
      const run = rotate(pool, pool.length, itemKeys);
      for (let i = 1; i < run.length; i++) {
        expect(run[i].group, `shape ${shape.join("/")} repeated at ${i}`).not.toBe(run[i - 1].group);
      }
    }
  });

  /*
    On a skewed pool some repeats are forced, and the honest claim is that there are no
    more than forced. Spreading m copies of the commonest group through n places leaves at
    least `2m - n - 1` of them touching, so that is the floor the rule is held to: nine
    frames of one look and one of another cannot do better than seven.

    Allowed one above the floor, because the rotation chooses greedily and never looks
    ahead. Where the scarce group sits first in the pool it is spent on the opening pick
    rather than saved to break the long run behind it, which costs exactly one. Buying that
    back needs lookahead, and nothing here runs at a length where it shows: a design plans
    three posts from ten frames and the calendar takes one a day from hundreds.
  */
  it("adds no adjacent repeat beyond what a skewed pool forces", () => {
    for (const [s, shape] of SHAPES.entries()) {
      const pool = skewed(shape, s);
      const run = rotate(pool, pool.length, itemKeys);
      let touching = 0;
      for (let i = 1; i < run.length; i++) if (run[i].group === run[i - 1].group) touching++;
      const forced = Math.max(0, 2 * Math.max(...shape) - pool.length - 1);
      expect(
        touching,
        `shape ${shape.join("/")} has ${touching} touching, floor ${forced}`,
      ).toBeLessThanOrEqual(forced + 1);
    }
  });

  it("returns nothing for an empty pool", () => {
    expect(rotate([], 5, keys)).toEqual([]);
    expect(nextInRotation([], 0, startRotation(), keys)).toBeNull();
  });

  /*
    The group is what must not repeat; the key is what is remembered. The calendar needs
    them to differ, because two versions of one design are two ways of saying it and must
    not land back to back, while each still deserves its own turn.
  */
  it("separates what must not repeat from what is remembered", () => {
    const pool = [
      { card: "a", v: 0 },
      { card: "a", v: 1 },
      { card: "b", v: 0 },
      { card: "b", v: 1 },
    ];
    const run = rotate(pool, 4, {
      groupOf: (s) => s.card,
      keyOf: (s) => `${s.card}#${s.v}`,
    });
    for (let i = 1; i < run.length; i++) {
      expect(run[i].card, `card repeated at ${i}`).not.toBe(run[i - 1].card);
    }
    expect(new Set(run.map((s) => `${s.card}#${s.v}`)).size).toBe(4);
  });
});

describe("scene signatures", () => {
  it("calls a frame identical to itself zero apart", () => {
    expect(sceneDistance(MEASURED.r0, MEASURED.r0)).toBe(0);
  });

  it("measures the same distance whichever frame is named first", () => {
    expect(sceneDistance(MEASURED.r0, MEASURED.r2)).toBeCloseTo(sceneDistance(MEASURED.r2, MEASURED.r0), 12);
  });

  /*
    The snowy exterior against the candlelit table is the widest gap this listing offers,
    and the two warm interiors the narrowest. If the weighting ever stops ranking them
    that way it has stopped measuring what a reader sees.
  */
  it("puts the snowy exterior further from the dark table than two warm interiors are", () => {
    const wide = sceneDistance(MEASURED.r2, MEASURED.r1);
    const narrow = sceneDistance(MEASURED.r0, MEASURED.r4);
    expect(wide).toBeGreaterThan(narrow * 3);
  });

  it("bands a frame by tone, and groups an unlabeled shot by its band", () => {
    expect(tonalBand(MEASURED.r1)).toBe("dim-rich");
    expect(tonalBand(MEASURED.r2)).toBe("bright-muted");
    expect(sceneGroup({ url: "r2", signature: MEASURED.r2 })).toBe("bright-muted");
  });

  it("prefers a named scene type over the tonal band when one is known", () => {
    expect(sceneGroup({ url: "r7", signature: MEASURED.r7, type: "flat-lay-workshop" })).toBe(
      "flat-lay-workshop",
    );
  });
});

describe("scene rotation over a real listing", () => {
  it("keeps the seller's hero shot first, because it has to read as the product at once", () => {
    expect(sceneRotation(shots, 5)[0].url).toBe("r0");
  });

  it("never posts two frames of the same group back to back", () => {
    const run = sceneRotation(shots, shots.length);
    for (let i = 1; i < run.length; i++) {
      expect(sceneGroup(run[i]), `group repeated at ${i}`).not.toBe(sceneGroup(run[i - 1]));
    }
  });

  it("uses every frame once before using any twice", () => {
    const run = sceneRotation(shots, shots.length);
    expect(new Set(run.map((s) => s.url)).size).toBe(shots.length);
  });

  /*
    The measured gain, kept as a floor. Catalog order puts its two closest frames 0.072
    apart, which is the seam that made the feed look like one shot. The rotation opened
    that to 0.115, so anything at or below catalog order is a regression.
  */
  it("opens the tightest seam well past the catalog order it replaces", () => {
    const catalogSeam = Math.min(
      ...shots.slice(1).map((shot, i) => sceneDistance(shots[i].signature, shot.signature)),
    );
    expect(catalogSeam).toBeCloseTo(0.072, 2);
    expect(sceneCoverage(shots).tightestSeam).toBeGreaterThan(0.1);
  });

  it("asks for more posts than there are frames without running dry", () => {
    expect(sceneRotation(shots, 25)).toHaveLength(25);
  });

  it("handles a design with a single photograph", () => {
    const one = [shots[0]];
    expect(sceneRotation(one, 3).map((s) => s.url)).toEqual(["r0", "r0", "r0"]);
    expect(sceneRotation([], 3)).toEqual([]);
  });

  /*
    Coverage is reported rather than smoothed over. This listing has no named types at all
    until a labeling pass runs, so every one of the twelve is missing, and that is the
    honest answer rather than twelve bands wearing scene names.
  */
  it("reports which named scene types a design has no frame for", () => {
    const coverage = sceneCoverage(shots);
    expect(coverage.types).toEqual([]);
    expect(coverage.missing).toHaveLength(SCENE_TYPES.length);
    expect(coverage.groups.length).toBeGreaterThan(1);
  });

  it("counts a named type as covered once a frame carries it", () => {
    const labeled: Shot[] = [{ ...shots[0], type: "gift-stack" }, ...shots.slice(1)];
    const coverage = sceneCoverage(labeled);
    expect(coverage.types).toEqual(["gift-stack"]);
    expect(coverage.missing).not.toContain("gift-stack");
  });
});
