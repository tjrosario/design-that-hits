import { describe, expect, it } from "vitest";
import sharp from "sharp";

import { keyed, tinted } from "@/lib/chroma-key";
import { compositePlate } from "@/lib/plate-composite";
import { plateFile } from "@/lib/plate-assets";
import { SCENE_PLATES, platePlan, scenePlate } from "@/lib/scene-plate";
import { SCENE_TYPES } from "@/lib/scene";
import { storyImage } from "@/lib/story-image";

/** A plate-shaped test image: a cyan rectangle on a warm wooden background. */
async function fakePlate(width: number, height: number, box: { x: number; y: number; w: number; h: number }) {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      const inside = x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;
      // Warm wood outside, saturated cyan inside.
      [data[i], data[i + 1], data[i + 2]] = inside ? [20, 180, 205] : [150, 110, 70];
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

/** Flat art with no color a key test could mistake for the key. */
async function fakeArt(size: number) {
  const data = Buffer.alloc(size * size * 3);
  for (let p = 0, i = 0; p < size * size; p++, i += 3) {
    const band = (p % size) < size / 2;
    [data[i], data[i + 1], data[i + 2]] = band ? [220, 60, 50] : [240, 225, 190];
  }
  return sharp(data, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
}

describe("the chroma key", () => {
  it("keys saturated cyan and leaves a warm room alone", () => {
    expect(keyed(20, 180, 205)).toBe(true);
    // Wood, kraft, lamplight and skin all lead on red.
    expect(keyed(150, 110, 70)).toBe(false);
    expect(keyed(232, 200, 170)).toBe(false);
  });

  it("keys a box face in shadow, which clears no fixed gap from red", () => {
    // A dark cyan face: only 30 clear of red, but a wide share of its own brightness.
    expect(keyed(28, 54, 58)).toBe(true);
  });

  it("does not key a teal-green backdrop, whose blue trails its green", () => {
    // Measured off the plate that leaked: b/g 0.82, where cyan paper runs about 1.14.
    expect(keyed(44, 80, 66)).toBe(false);
  });

  it("treats a part-keyed edge pixel as tinted so the rim gets painted", () => {
    expect(keyed(120, 140, 150)).toBe(false);
    expect(tinted(120, 140, 150)).toBe(true);
    expect(tinted(150, 110, 70)).toBe(false);
  });
});

describe("compositing art onto a plate", () => {
  it("repaints every keyed pixel and leaves every other pixel untouched", async () => {
    const plate = await fakePlate(200, 300, { x: 40, y: 60, w: 120, h: 150 });
    const art = await fakeArt(64);
    const before = await sharp(plate).removeAlpha().raw().toBuffer();
    const after = await compositePlate(plate, art);

    let repainted = 0;
    let keptKey = 0;
    let propsChanged = 0;
    for (let i = 0; i < before.length; i += 3) {
      const wasKey = keyed(before[i], before[i + 1], before[i + 2]);
      const same =
        before[i] === after.data[i] &&
        before[i + 1] === after.data[i + 1] &&
        before[i + 2] === after.data[i + 2];
      if (wasKey && same) keptKey++;
      if (wasKey && !same) repainted++;
      if (!wasKey && !same) propsChanged++;
    }

    expect(repainted).toBeGreaterThan(0);
    // The whole point: no key color survives into the frame.
    expect(keptKey).toBe(0);
    expect(propsChanged).toBe(0);
  });

  it("finds one surface per separate keyed run, not one for the frame", async () => {
    const two = Buffer.alloc(200 * 200 * 3);
    for (let y = 0; y < 200; y++) {
      for (let x = 0; x < 200; x++) {
        const i = (y * 200 + x) * 3;
        const left = x > 20 && x < 70 && y > 40 && y < 160;
        const right = x > 130 && x < 180 && y > 40 && y < 160;
        [two[i], two[i + 1], two[i + 2]] = left || right ? [20, 180, 205] : [150, 110, 70];
      }
    }
    const plate = await sharp(two, { raw: { width: 200, height: 200, channels: 3 } }).png().toBuffer();
    const out = await compositePlate(plate, await fakeArt(64));
    expect(out.surfaces).toBe(2);
  });

  it("paints the antialiased rim, which clears no key test on its own", async () => {
    /*
      A real plate's box edge ramps from cyan to wood over a pixel or two, and those blend
      pixels pass `tinted` without passing `keyed`. Left alone they stay as a blue rim
      around every surface in the frame.
    */
    const W = 200;
    const H = 200;
    const raw = Buffer.alloc(W * H * 3);
    const WOOD: [number, number, number] = [150, 110, 70];
    const CYAN: [number, number, number] = [20, 180, 205];
    // 40% of the way to cyan: tinted, but short of the key on both of its arms.
    const RAMP: [number, number, number] = [98, 138, 124];
    expect(keyed(...RAMP)).toBe(false);
    expect(tinted(...RAMP)).toBe(true);

    const ramped: number[] = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3;
        const inBox = x >= 60 && x < 140 && y >= 60 && y < 140;
        // One pixel, which is about what a rendered or JPEG-encoded edge actually carries.
        const inRim = !inBox && x >= 59 && x < 141 && y >= 59 && y < 141;
        const c = inBox ? CYAN : inRim ? RAMP : WOOD;
        [raw[i], raw[i + 1], raw[i + 2]] = c;
        if (inRim) ramped.push(i);
      }
    }
    const plate = await sharp(raw, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
    const out = await compositePlate(plate, await fakeArt(64));

    const unpainted = ramped.filter(
      (i) => out.data[i] === RAMP[0] && out.data[i + 1] === RAMP[1] && out.data[i + 2] === RAMP[2]
    );
    expect(unpainted).toEqual([]);

    // The growth reaches the rim and stops: wood beyond it is untouched.
    const far = (0 * W + 0) * 3;
    expect([out.data[far], out.data[far + 1], out.data[far + 2]]).toEqual(WOOD);
  });

  it("paints a speck of key too small to carry a quad", async () => {
    /*
      Regions under the fringe share get the art's mean color rather than a homography,
      because four pixels cannot be fitted a readable quad. Skipping them instead leaves
      raw key color in the frame, which is how cyan ribbon knots reached the composites.
    */
    const W = 200;
    const H = 300;
    const raw = Buffer.alloc(W * H * 3);
    const speck: number[] = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3;
        const inBox = x >= 40 && x < 160 && y >= 60 && y < 210;
        // 16 pixels, well under the 30 that 0.05% of this frame comes to.
        const inSpeck = x >= 10 && x < 14 && y >= 270 && y < 274;
        [raw[i], raw[i + 1], raw[i + 2]] = inBox || inSpeck ? [20, 180, 205] : [150, 110, 70];
        if (inSpeck) speck.push(i);
      }
    }
    const plate = await sharp(raw, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
    const out = await compositePlate(plate, await fakeArt(64));

    expect(speck).toHaveLength(16);
    const leftKeyed = speck.filter((i) => keyed(out.data[i], out.data[i + 1], out.data[i + 2]));
    expect(leftKeyed).toEqual([]);
    // The speck is painted but never counted as a surface, so it cannot skew the scene.
    expect(out.surfaces).toBe(1);
  });

  it("rejects a plate with no keyed surface rather than returning it unchanged", async () => {
    const blank = await sharp({
      create: { width: 50, height: 50, channels: 3, background: { r: 150, g: 110, b: 70 } },
    })
      .png()
      .toBuffer();
    await expect(compositePlate(blank, await fakeArt(32))).rejects.toThrow(/no keyed surface/);
  });

  it("keeps the pattern at one scale whether the surface is wide or narrow", async () => {
    /*
      The streaking bug: a fixed repeat count squeezed as many repeats into a narrow roll
      as into a wide sheet. Repeats now follow the measured edge, so a surface nine times
      as wide carries about nine times the repeats rather than the same number stretched.
    */
    const art = await fakeArt(64);
    const tile = 40;
    const wide = await compositePlate(await fakePlate(400, 400, { x: 20, y: 180, w: 360, h: 40 }), art, { tile });
    const narrow = await compositePlate(await fakePlate(400, 400, { x: 180, y: 180, w: 40, h: 40 }), art, { tile });

    /* Counts the art's one red-to-cream edge per repeat, read on the green channel where
       the two bands are 165 apart rather than the 20 they differ by on red. */
    const repeatsAcross = (c: Awaited<ReturnType<typeof compositePlate>>, y: number, x0: number, x1: number) => {
      let changes = 0;
      for (let x = x0 + 1; x < x1; x++) {
        const a = (y * c.width + x - 1) * 3 + 1;
        const b = (y * c.width + x) * 3 + 1;
        if (Math.abs(c.data[a] - c.data[b]) > 80) changes++;
      }
      return changes;
    };

    const wideRepeats = repeatsAcross(wide, 200, 22, 378);
    const narrowRepeats = repeatsAcross(narrow, 200, 182, 218);
    expect(narrowRepeats).toBeGreaterThan(0);
    // 360px of surface at 40px a repeat, against 40px of it: nine times as many edges.
    expect(wideRepeats).toBeGreaterThan(narrowRepeats * 4);
  });

  it("carries the plate's own shading onto the art", async () => {
    const shaded = Buffer.alloc(100 * 100 * 3);
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 100; x++) {
        const i = (y * 100 + x) * 3;
        if (x > 10 && x < 90 && y > 10 && y < 90) {
          // The same cyan, dimmed down the frame, as a lit face fading into shadow.
          const f = 1 - (y / 100) * 0.6;
          [shaded[i], shaded[i + 1], shaded[i + 2]] = [20 * f, 180 * f, 205 * f];
        } else {
          [shaded[i], shaded[i + 1], shaded[i + 2]] = [150, 110, 70];
        }
      }
    }
    const plate = await sharp(shaded, { raw: { width: 100, height: 100, channels: 3 } }).png().toBuffer();
    const out = await compositePlate(plate, await fakeArt(32));

    const rowMean = (y: number) => {
      let sum = 0;
      for (let x = 20; x < 80; x++) sum += out.data[(y * 100 + x) * 3 + 1];
      return sum / 60;
    };
    // Top of the surface is lit, bottom is in shadow, and the art has to follow.
    expect(rowMean(20)).toBeGreaterThan(rowMean(80) * 1.2);
  });
});

describe("the plate library", () => {
  it("covers all twelve scene types", () => {
    const types = new Set(SCENE_PLATES.map((p) => p.type));
    expect([...types].sort()).toEqual([...SCENE_TYPES].sort());
  });

  it("has a readable file on disk for every plate", async () => {
    for (const plate of SCENE_PLATES) {
      const bytes = await plateFile(plate);
      const meta = await sharp(bytes).metadata();
      expect(`${plate.id} ${meta.width}x${meta.height}`).toBe(`${plate.id} 1080x1920`);
    }
  });

  it("resolves a plate by id and refuses an unknown one", () => {
    expect(scenePlate("roll-lineup-1")?.type).toBe("roll-lineup");
    expect(scenePlate("roll-lineup-9")).toBeNull();
    expect(scenePlate("../../etc/passwd")).toBeNull();
  });

  it("never deals the same scene type twice running", () => {
    const plan = platePlan(SCENE_PLATES.length);
    for (let i = 1; i < plan.length; i++) {
      expect(`${i}:${plan[i].type}`).not.toBe(`${i}:${plan[i - 1].type}`);
    }
  });

  it("uses all twelve types before repeating any", () => {
    const plan = platePlan(12);
    expect(new Set(plan.map((p) => p.type)).size).toBe(12);
  });

  it("is deterministic, so a cached image's hash stays valid", () => {
    expect(platePlan(8).map((p) => p.id)).toEqual(platePlan(8).map((p) => p.id));
  });
});

/*
  The seam the route depends on: `compositePlate` returns raw RGB, and satori needs a data
  URL with dimensions. A mismatch here renders a story card with an empty hole in it and
  still answers 200, which the immutable cache would then serve for a year.
*/
describe("a composite as a story photo", () => {
  it("renders through storyImage at story size", async () => {
    const plate = await plateFile(scenePlate("roll-lineup-1")!);
    const art = await sharp({
      create: { width: 512, height: 512, channels: 3, background: { r: 200, g: 70, b: 60 } },
    })
      .jpeg()
      .toBuffer();

    const composite = await compositePlate(plate, art);
    expect(`${composite.width}x${composite.height}`).toBe("1080x1920");

    const jpeg = await sharp(composite.data, {
      raw: { width: composite.width, height: composite.height, channels: 3 },
    })
      .jpeg({ quality: 90 })
      .toBuffer();

    const response = await storyImage(
      {
        eyebrow: "Christmas",
        title: "A plated design",
        lines: ["One line of detail."],
        photo: {
          dataUrl: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
          width: composite.width,
          height: composite.height,
        },
      },
      { width: 1080, height: 1920, palette: "christmas", layout: "banner", headers: {} }
    );

    const png = Buffer.from(await response.arrayBuffer());
    const meta = await sharp(png).metadata();
    expect(`${meta.width}x${meta.height}`).toBe("1080x1920");
  }, 60000);
});
