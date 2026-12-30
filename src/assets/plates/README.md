# Scene plates

Thirty-six photographs of styled scenes, three for each of the twelve scene types in
`src/lib/scene.ts`, named for the type they belong to so the directory listing is the
registry.

Every product surface in a plate was shot as flat, saturated cyan. Nothing here shows a
design: the artwork is painted onto those surfaces at render time by
`src/lib/plate-composite.ts`, from the swatch in `src/assets/patterns/`. The image model
that generated these never saw a design, which is what keeps hard rule one, and no plate
contains lettering of any kind, which is what keeps hard rule two.

## Why cyan

A styled room is warm. Wood, kraft paper, lamplight and skin all lead on red, so a magenta
key sat on the same axis as the props and matched 1.3% of a frame. Nothing in such a room
is a saturated cyan. Props, hands, ribbon and foliage therefore fall outside the key and
occlude the pattern without any cutout work.

## Replacing or adding one

A plate is a 1080x1920 JPEG. Quality 85 with mozjpeg is deliberate: the keyed area is
entirely repainted, so its encoding only has to survive the key test, and the quality
budget buys fidelity in the props, which are the pixels that actually ship. Measured over
all thirty-six, that encoding moves the keyed share of a frame by at most 0.23 points.

`src/lib/scene-plate.test.ts` runs all thirty-six through the real compositor and is where
a bad plate gets caught. It checks three different things, because each misses the others:

- **The keyed share is at least 2%.** A plate whose surfaces came back too dark, too
  desaturated, or teal rather than cyan keys almost nothing. Nothing else notices, because
  such a surface is not key, so it is simply never painted and the frame renders as an
  empty room. The real floor across the current set is 3.9%.
- **No region is left dead.** A surface whose corners collapse onto each other has no
  invertible homography. That used to write the whole surface black, which is how
  `shelfie-3` shipped a solid bar down its window edge.
- **No key color survives.** The original check, and the weakest of the three on its own.

**Replacing a plate in place does not invalidate anything.** The version hash carries the
plate's id, not its bytes, so re-dressing `seasonal-set-1.jpg` and redeploying keeps
serving the old dressing for a year. Bump `STORY_DESIGN` in `src/lib/story.ts` whenever a
plate file, a swatch file, or a constant in `plate-composite.ts` changes. The same applies
to the swatches in `src/assets/patterns`.

The `seasonal-set-*` plates are dressed for the nearest holiday and need redressing as the
year moves.
