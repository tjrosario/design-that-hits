import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { STORY_BOTTOM_SAFE, bandBox, hasRibbon, ribbonThickness, storyImage } from "@/lib/story-image";
import { LAYOUTS, STORY_FORMATS, type Layout, type Part } from "@/lib/story";
import { KIT_IDS, kitFor, ribbonFor } from "@/lib/story-kit";
import { STORY_PALETTES, STORY_TEXT } from "@/lib/story-palette";

function channel(pair: string): number {
  const v = parseInt(pair, 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const clean = hex.replace("#", "").trim();
  return (
    0.2126 * channel(clean.slice(0, 2)) +
    0.7152 * channel(clean.slice(2, 4)) +
    0.0722 * channel(clean.slice(4, 6))
  );
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const AA = 4.5;

describe("story kits", () => {
  it("has a kit for every seasonal palette", () => {
    for (const id of Object.keys(STORY_PALETTES)) {
      expect(KIT_IDS, id).toContain(id);
      expect(kitFor(id as never).canvas, id).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  /*
    The body copy and the wordmark are drawn straight onto the canvas in every layout, so
    this is the pair that decides whether a card can be read at all. A seasonal kit gets
    its accents from the stylesheet, which season-palette.test.ts already holds to AA, but
    the canvas is this module's own and nothing else checks it.
  */
  it("keeps body copy readable on every canvas", () => {
    for (const id of KIT_IDS) {
      const ratio = contrast(STORY_TEXT, kitFor(id).canvas);
      expect(ratio, `${id}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(AA);
    }
  });

  /* The eyebrow is a filled pill in every layout, so `ink` on `brand` is the other pair
     every card depends on. The stylesheet proves it for the fifteen; nothing proves it
     for a theme kit, whose colours are written here. */
  it("keeps the eyebrow readable on its pill", () => {
    for (const id of KIT_IDS) {
      const kit = kitFor(id);
      const ratio = contrast(kit.ink, kit.brand);
      expect(ratio, `${id}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(AA);
    }
  });

  /*
    A ribbon of two accents that sit at the same luminance reads as one muddy band. The
    stylesheet holds its own pairs apart by channel distance for the same reason, and a
    theme kit has to clear the same bar.
  */
  it("keeps the ribbon's two accents apart", () => {
    for (const id of KIT_IDS) {
      const kit = kitFor(id);
      const distance = [0, 2, 4]
        .map((i) => Math.abs(parseInt(kit.brand.slice(1 + i, 3 + i), 16) - parseInt(kit.strong.slice(1 + i, 3 + i), 16)))
        .reduce((a, b) => a + b, 0);
      expect(distance, `${id}`).toBeGreaterThan(30);
    }
  });

  /*
    Both accents are drawn as solid blocks on the canvas: the eyebrow pill, the ribbon and
    `frame`'s wash. WCAG's bar for a block rather than type is 3:1.
  */
  it("keeps both accents visible against the canvas", () => {
    for (const id of KIT_IDS) {
      const kit = kitFor(id);
      for (const [name, color] of [["brand", kit.brand], ["strong", kit.strong]]) {
        const ratio = contrast(color, kit.canvas);
        expect(ratio, `${id} ${name}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("alternates the ribbon so neither accent touches itself", () => {
    const kit = kitFor("christmas");
    expect(ribbonFor(kit)).toEqual([kit.brand, STORY_TEXT, kit.strong, STORY_TEXT]);
  });
});

describe("ribbon geometry", () => {
  /*
    The band draws the ribbon along its own top edge, so there is no longer a second copy
    of the band's geometry that could disagree with it. What is left to pin is which
    layouts carry one and how thick it is.
  */
  it("marks the seam on the two layouts that have one", () => {
    expect([...LAYOUTS].filter(hasRibbon).sort()).toEqual(["banner", "panel"]);
  });

  /* Measured, not a formula: 14px unscaled is the thickness that reads as gift ribbon
     rather than as a rule, and the story format opens it up by its own 1.12. */
  it("draws it at a known thickness in each format", () => {
    expect(ribbonThickness(1080, 1920)).toBe(16);
    expect(ribbonThickness(1080, 1080)).toBe(14);
  });
});

/*
  The band is as tall as its own words, so where it lands can only be found by drawing it.
  The copy here is the longest the catalog actually emits, because band height is driven by
  the detail line far more than by the name, and a short one leaves the guards slack.
*/
describe("the band, as drawn", () => {
  const { width, height } = STORY_FORMATS.story;
  /** Where the strip a phone's own UI covers begins. */
  const RESERVE_TOP = height - Math.round(height * STORY_BOTTOM_SAFE);
  const PARTS: Part[] = ["wash", "eyebrow", "title", "details"];
  /*
    The pair that drives the band highest, found by rendering the catalog's 30 longest
    names: it is how a name WRAPS that matters, not how long it is, and this one reaches
    four lines where longer names reach three. The detail line is the longest `designLine`
    emits, and it wraps to three.
  */
  const TITLE = "Vintage Toy Shop Christmas Wrapping Paper - Retro Holiday Gift\u2026";
  const DETAIL =
    "The ornate keys, candlelit mansions, black roses, ravens, and vintage illustration " +
    "style give this pattern a sophisticated Victorian gothic aesthetic.";

  /** A stand-in for the product shot, which the stacked layouts lay their words under. */
  async function photo(w: number, h: number) {
    const png = await sharp({ create: { width: w, height: h, channels: 3, background: "#777777" } })
      .png()
      .toBuffer();
    return { dataUrl: `data:image/png;base64,${png.toString("base64")}`, width: w, height: h };
  }

  /** The rows a part draws on, how opaque it gets there, and how light it gets. */
  async function drawn(
    layout: Layout,
    part: Part | undefined,
    opts: { title?: string; detail?: string; photo?: Awaited<ReturnType<typeof photo>> } = {}
  ) {
    const res = await storyImage(
      {
        eyebrow: "New in the shop",
        title: opts.title ?? TITLE,
        lines: [opts.detail ?? DETAIL],
        photo: opts.photo ?? null,
      },
      { width, height, palette: "christmas", layout, headers: {}, part }
    );
    const { data, info } = await sharp(Buffer.from(await res.arrayBuffer()))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const at = (y: number, c: number) => {
      let max = 0;
      for (let x = 0; x < info.width; x += 3) max = Math.max(max, data[(y * info.width + x) * 4 + c]);
      return max;
    };
    // Below 8 the pixel is invisible, so neither a crop nor a reader loses anything to it.
    const alphaAt = (y: number) => at(y, 3);
    /* The ribbon is the only thing drawn in the kit's near-white, and it is the one band
       colour a dark canvas can never be mistaken for. */
    const lightAt = (y: number) => Math.min(at(y, 0), at(y, 1), at(y, 2));
    let top = -1;
    let bot = -1;
    for (let y = 0; y < info.height; y++) {
      if (alphaAt(y) > 8) {
        if (top < 0) top = y;
        bot = y;
      }
    }
    return { top, bot, alphaAt, lightAt };
  }

  /*
    The video crops every layer to `bandBox` before compositing it, so anything drawn above
    that box is cut from the MP4 while the still keeps it, and the two outputs disagree
    about the same card. The box is a constant; the band's height is how Fredoka wraps the
    copy, so the two sides of this are independent.
  */
  for (const layout of ["banner", "edge"] as const) {
    it(`keeps every ${layout} layer inside the box the video crops to`, async () => {
      const box = bandBox(layout, width, height)!;
      for (const part of PARTS) {
        const { top } = await drawn(layout, part);
        expect(top, `${layout} ${part} drew nothing`).toBeGreaterThan(-1);
        expect(top, `${layout} ${part} draws above the crop box`).toBeGreaterThanOrEqual(box.top);
      }
    }, 60000);
  }

  /*
    The reserve is space the band sits above, not padding it paints over. Spent as padding
    it put a fifth of every story card under a band with nothing in it.
  */
  for (const layout of ["banner", "edge"] as const) {
    it(`holds every ${layout} layer out of the reserve`, async () => {
      for (const part of PARTS) {
        const { bot } = await drawn(layout, part);
        expect(bot, `${layout} ${part} drew nothing`).toBeGreaterThan(-1);
        expect(bot, `${layout} ${part} reaches into the reserve`).toBeLessThanOrEqual(RESERVE_TOP);
      }
    }, 60000);
  }

  /* Named rather than derived from the padding the band reads: 64 is the gap that keeps
     the last line off the scrim's edge, and it holds however that padding is expressed. */
  it("leaves the band its own padding under the last line", async () => {
    const scrim = await drawn("banner", "wash");
    const last = await drawn("banner", "details");
    expect(scrim.bot - last.bot, "the words sit flush against the band's edge").toBeGreaterThanOrEqual(64);
  });

  /*
    What the scrim is for: solid behind every line, gone by the frame's edge. The fade is a
    share of the band's height while the padding under the words is a fixed length, so the
    longest copy is the case that can slide its last line into the fade.
  */
  it("keeps the edge scrim solid behind the words and faded at its foot", async () => {
    const scrim = await drawn("edge", "wash");
    for (const part of ["title", "details"] as Part[]) {
      const ink = await drawn("edge", part);
      expect(scrim.alphaAt(ink.bot), `${part} sits on a scrim that has started to fade`).toBeGreaterThanOrEqual(230);
      expect(scrim.alphaAt(ink.top), `${part} sits on a scrim that has started to fade`).toBeGreaterThanOrEqual(230);
    }
    expect(scrim.alphaAt(RESERVE_TOP - 2), "the scrim runs solid to its own edge").toBeLessThan(120);
  }, 60000);

  /*
    The ribbon is the band's top edge. Nothing else here would notice it moving to the foot
    of the band or appearing on all four layers, because the band's own bounds do not change
    either way. It is the one near-white thing drawn, so a light row is the ribbon.
  */
  it("draws the ribbon along the band's top edge, on the wash layer only", async () => {
    const thickness = ribbonThickness(width, height);
    const scrim = await drawn("banner", "wash");

    expect(scrim.lightAt(scrim.top + 2), "the band's top edge is not the ribbon").toBeGreaterThan(200);
    expect(scrim.lightAt(scrim.top + thickness + 6), "the ribbon runs past its own thickness").toBeLessThan(120);
    expect(scrim.lightAt(scrim.bot - 2), "the ribbon is drawn at the foot of the band").toBeLessThan(120);

    const title = await drawn("banner", "title");
    expect(title.alphaAt(scrim.top + 2), "the ribbon is drawn on a text layer too").toBeLessThanOrEqual(8);
  }, 60000);

  /*
    `panel` and `frame` give the photo its own area and set the words below it, so theirs
    rest on the reserve rather than floating clear of it. Rendered with a photo, because
    without one the words column takes the whole frame and lands there by accident, and
    with copy short enough to fit: a column that overflows is a separate bug, not this one.
  */
  for (const layout of ["panel", "frame"] as const) {
    it(`bottom-aligns the words in ${layout}`, async () => {
      const shot = await photo(1200, 1200);
      const { bot } = await drawn(layout, "details", {
        title: "Raccoon Wrapping Paper",
        detail: "A short line.",
        photo: shot,
      });
      expect(bot, `${layout} words drift off the reserve`).toBeGreaterThan(RESERVE_TOP - 40);
      expect(bot, `${layout} words reach into the reserve`).toBeLessThanOrEqual(RESERVE_TOP);
    }, 60000);
  }
});
