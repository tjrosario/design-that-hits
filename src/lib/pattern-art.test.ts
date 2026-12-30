import { describe, expect, it } from "vitest";
import { readdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

import { PATTERNED } from "@/lib/pattern-data";

const DIR = path.join(process.cwd(), "src/assets/patterns");

const onDisk = async () =>
  (await readdir(DIR)).filter((f) => f.endsWith(".jpg")).map((f) => f.slice(0, -4));

describe("the pattern swatches on disk", () => {
  /*
    The manifest cannot be a directory read, because `story.ts` reaches the browser. This
    is what keeps the two honest: add a swatch without listing it and the design silently
    never plates; list one without adding it and the route 502s on that card.
  */
  it("are exactly the designs the committed manifest claims", async () => {
    expect([...PATTERNED].sort()).toEqual((await onDisk()).sort());
  });

  it("are square and large enough to tile", async () => {
    for (const slug of await onDisk()) {
      const { width = 0, height = 0 } = await sharp(path.join(DIR, `${slug}.jpg`)).metadata();
      // Square because the compositor wraps each axis independently; 512 because it is
      // downsampled onto a surface, never upscaled.
      expect(`${slug} ${width}x${height}`).toBe(`${slug} ${width}x${width}`);
      expect(width).toBeGreaterThanOrEqual(512);
    }
  });
});
