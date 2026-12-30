import { describe, expect, it } from "vitest";
import sharp from "sharp";

import { keyed } from "@/lib/chroma-key";
import { plateFile } from "@/lib/plate-assets";
import { compositePlate } from "@/lib/plate-composite";
import { SCENE_PLATES } from "@/lib/scene-plate";

/** Flat art, so anything that is not the art's own color came from the compositor. */
const flatArt = () =>
  sharp({ create: { width: 512, height: 512, channels: 3, background: { r: 200, g: 70, b: 60 } } })
    .jpeg()
    .toBuffer();

/*
  The committed plates, run through the real compositor.

  The unit tests use synthetic plates with clean rectangles, and that is exactly the shape
  real plates are not: `shelfie-3` holds a window edge whose diagonal extremes land on one
  pixel, which collapsed its quad and painted 6037 pixels solid black. Nothing caught it,
  because no test had ever put a real plate through the compositor.
*/
describe("every committed plate, through the compositor", () => {
  it("keys a believable share of its frame", async () => {
    const thin: string[] = [];
    for (const plate of SCENE_PLATES) {
      const d = await sharp(await plateFile(plate)).removeAlpha().raw().toBuffer();
      let k = 0;
      for (let i = 0; i < d.length; i += 3) if (keyed(d[i], d[i + 1], d[i + 2])) k++;
      const pct = (100 * k) / (d.length / 3);
      /*
        A plate whose surfaces came back too dark, too desaturated, or teal rather than
        cyan keys almost nothing, and would otherwise render as an untouched empty room.
        The real floor is 3.9%; this catches a collapse, not a close call.
      */
      if (pct < 2) thin.push(`${plate.id}: ${pct.toFixed(1)}%`);
    }
    expect(thin).toEqual([]);
  }, 300000);

  it("leaves no dead region where a quad failed to solve", async () => {
    const art = await flatArt();
    const dead: string[] = [];
    for (const plate of SCENE_PLATES) {
      const bytes = await plateFile(plate);
      const before = await sharp(bytes).removeAlpha().raw().toBuffer();
      const after = await compositePlate(bytes, art);
      let black = 0;
      for (let i = 0; i < before.length; i += 3) {
        if (!keyed(before[i], before[i + 1], before[i + 2])) continue;
        // A NaN homography makes every sample `undefined`, which writes 0 to all three.
        if (after.data[i] === 0 && after.data[i + 1] === 0 && after.data[i + 2] === 0) black++;
      }
      if (black) dead.push(`${plate.id}: ${black} black`);
    }
    expect(dead).toEqual([]);
  }, 600000);

  it("repaints every keyed pixel of every plate", async () => {
    const art = await flatArt();
    const left: string[] = [];
    for (const plate of SCENE_PLATES) {
      const bytes = await plateFile(plate);
      const before = await sharp(bytes).removeAlpha().raw().toBuffer();
      const after = await compositePlate(bytes, art);
      let kept = 0;
      for (let i = 0; i < before.length; i += 3) {
        if (!keyed(before[i], before[i + 1], before[i + 2])) continue;
        if (keyed(after.data[i], after.data[i + 1], after.data[i + 2])) kept++;
      }
      if (kept) left.push(`${plate.id}: ${kept} still key-colored`);
    }
    expect(left).toEqual([]);
  }, 600000);
});
