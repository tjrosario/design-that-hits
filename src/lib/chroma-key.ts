/**
 * lib/chroma-key.ts
 *
 * The cyan key the scene plates are shot against.
 *
 * One definition, imported by the compositor and by the tests that prove no key color
 * survives a composite. When the compositor and its check each carried their own copy of
 * this, the check passed on a key the compositor no longer used.
 *
 * Cyan rather than green or magenta. A styled room is warm: wood, kraft paper, lamplight
 * and skin all lead on red, and a magenta plate rendered as hot pink sat on that same
 * axis, keying 1.3% of a frame. Nothing in such a room is a saturated cyan, so props,
 * hands and foliage fall outside the key and occlude the pattern without being cut out.
 */

/**
 * Whether a plate pixel is key, and so gets repainted with the product's artwork.
 *
 * Absolute for lit paper, a ratio for paper in shadow: a dark cyan box face clears no
 * fixed gap from red but still leads it by a wide share of its own brightness. Blue must
 * also hold with green, which is what separates the key from a teal backdrop or dark
 * foliage: the paper runs b/g around 1.14 and those run around 0.82.
 */
export const keyed = (r: number, g: number, b: number): boolean => {
  const lead = Math.min(g - r, b - r);
  const max = Math.max(r, g, b);
  return max >= 25 && b >= g * 0.93 && (lead >= 40 || lead / max >= 0.22);
};

/**
 * Whether a pixel is cyan-tinted without being key, which is what an antialiased edge is.
 *
 * An edge pixel is part key and part background, so it clears no full key test and would
 * otherwise stay as a blue rim around every surface in the frame.
 */
export const tinted = (r: number, g: number, b: number): boolean => Math.min(g - r, b - r) >= 8;
