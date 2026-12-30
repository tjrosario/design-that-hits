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

`src/lib/plate-composite.test.ts` holds the check that matters: every pixel the key matches
has to be repainted. A plate whose surfaces are too dark, too desaturated, or a teal rather
than a cyan will leave key color in the frame and fail it.

The `seasonal-set-*` plates are dressed for the nearest holiday and need redressing as the
year moves.
