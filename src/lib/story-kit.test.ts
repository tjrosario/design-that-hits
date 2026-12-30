import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  STORY_BOTTOM_SAFE,
  bandBox,
  hasRibbon,
  ribbonThickness,
  storyImage,
} from "@/lib/story-image";
import { LAYOUTS, STORY_FORMATS, fullBleed, type Layout, type Part } from "@/lib/story";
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
    The ribbon is drawn as a row of the words themselves, above them on `panel` and below
    them on `banner`, so there is no second copy of their geometry that could disagree
    with it. What is left to pin is which layouts carry one and how thick it is.
  */
  it("marks the two layouts that carry one", () => {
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
  The copy here is the longest the catalog actually emits. On a stacked layout that is the
  name over the detail line, which drives the column height more than the name does; on a
  band it is the name alone, since `detailLines` prints no sentence there.
*/
describe("the band, as drawn", () => {
  const { width, height } = STORY_FORMATS.story;
  /** Where the strip a phone's own UI covers begins. */
  const RESERVE_TOP = height - Math.round(height * STORY_BOTTOM_SAFE);
  /* A full-bleed layout paints nothing, so its wash layer is empty in every one of them
     and has no rows for the guards below to judge. That it draws none is its own guard
     further down, where an empty wash is the thing asserted rather than the thing skipped. */
  const TEXT_PARTS: Part[] = ["eyebrow", "title", "details"];
  /*
    The pair that drives the column highest, found by rendering the catalog's 30 longest
    names: it is how a name WRAPS that matters, not how long it is, and this one reaches
    four lines where longer names reach three. The detail line is the longest `designLine`
    emits, and it wraps to three on a stacked card, which is the only place it is printed.
  */
  const TITLE = "Vintage Toy Shop Christmas Wrapping Paper - Retro Holiday Gift\u2026";
  const DETAIL =
    "The ornate keys, candlelit mansions, black roses, ravens, and vintage illustration " +
    "style give this pattern a sophisticated Victorian gothic aesthetic.";

  /**
   * A stand-in for the product shot, banded red along its top edge and blue along its
   * bottom, so a photo that got cropped rather than scaled shows up as a missing band.
   */
  async function photo(w: number, h: number) {
    const band = Math.round(h * 0.06);
    const edge = (background: string) => ({
      input: { create: { width: w, height: band, channels: 3 as const, background } },
      left: 0,
    });
    const png = await sharp({ create: { width: w, height: h, channels: 3 as const, background: "#777777" } })
      .composite([
        { ...edge("#FF0000"), top: 0 },
        { ...edge("#0000FF"), top: h - band },
      ])
      .png()
      .toBuffer();
    return { dataUrl: `data:image/png;base64,${png.toString("base64")}`, width: w, height: h };
  }

  type Shot = Awaited<ReturnType<typeof photo>>;

  /** Where the banded stand-in actually landed, read off its two edge bands. */
  async function photoBox(buf: Buffer) {
    const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const is = (i: number, want: [number, number, number]) =>
      want.every((c, k) => (c > 128 ? data[i + k] > 180 : data[i + k] < 70));
    let top = -1;
    let bot = -1;
    let left = info.width;
    let right = -1;
    let red = 0;
    let blue = 0;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const i = (y * info.width + x) * 4;
        if (is(i, [255, 0, 0])) {
          red++;
          if (top < 0) top = y;
          left = Math.min(left, x);
          right = Math.max(right, x);
        }
        if (is(i, [0, 0, 255])) {
          blue++;
          bot = y;
        }
      }
    }
    return { red, blue, height: bot - top + 1, width: right - left + 1 };
  }

  /** A stacked card, rendered with the banded stand-in behind it. */
  async function stacked(layout: "panel" | "frame", title: string, detail: string, shot: Shot) {
    const res = await storyImage(
      { eyebrow: "New in the shop", title, lines: [detail], photo: shot },
      { width, height, palette: "christmas", layout, headers: {} }
    );
    return photoBox(Buffer.from(await res.arrayBuffer()));
  }

  const ROOMY = ["Raccoon Wrapping Paper", "A short line."] as const;

  /* A card the shop really posts, rather than the outlier the guards above are drawn from:
     a name that wraps once and a sentence that wraps twice is what most of the catalog is. */
  const EVERYDAY = {
    title: "Raccoon Christmas Wrapping Paper",
    detail: "The playful design is suitable for both kids and adults.",
  };

  /** The rows a part draws on, how opaque it gets there, and how light it gets. */
  async function drawn(
    layout: Layout,
    part: Part | undefined,
    opts: {
      title?: string;
      detail?: string;
      photo?: Awaited<ReturnType<typeof photo>>;
      /** The frame to draw in. The story format, which is where every other guard looks. */
      size?: { width: number; height: number };
    } = {}
  ) {
    const frame = opts.size ?? { width, height };
    const res = await storyImage(
      {
        eyebrow: "New in the shop",
        title: opts.title ?? TITLE,
        /* Mirrors `detailLines`: a band prints no sentence, so a guard that renders one
           measures a card the shop cannot emit and leaves the real band unguarded. */
        lines: fullBleed(layout) ? [] : [opts.detail ?? DETAIL],
        photo: opts.photo ?? null,
      },
      { ...frame, palette: "christmas", layout, headers: {}, part }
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
    /** How much of a row is opaque. The ribbon spans the frame; a line of type never does. */
    const coverAt = (y: number) => {
      let on = 0;
      let seen = 0;
      for (let x = 0; x < info.width; x += 3) {
        seen++;
        if (data[(y * info.width + x) * 4 + 3] > 200) on++;
      }
      return on / seen;
    };
    /** The leftmost opaque column anywhere in the layer, which is the margin it is set to. */
    const inkLeft = () => {
      for (let x = 0; x < info.width; x++) {
        for (let y = 0; y < info.height; y++) {
          if (data[(y * info.width + x) * 4 + 3] > 200) return x;
        }
      }
      return -1;
    };
    /**
     * How far the words reach on each side, with the ribbon left out.
     *
     * The ribbon is drawn to bleed off both edges, so a layer carrying it has ink in the
     * first and last column whatever the words do. It is the one thing on a layer that
     * runs the whole frame, which is how the rows it owns are dropped here.
     */
    const wordEdges = () => {
      let lo = info.width;
      let hi = -1;
      let foot = -1;
      for (let y = 0; y < info.height; y++) {
        if (coverAt(y) > 0.9) continue;
        for (let x = 0; x < info.width; x++) {
          if (data[(y * info.width + x) * 4 + 3] > 200) {
            if (x < lo) lo = x;
            foot = y;
            break;
          }
        }
        for (let x = info.width - 1; x >= 0; x--) {
          if (data[(y * info.width + x) * 4 + 3] > 200) {
            if (x > hi) hi = x;
            break;
          }
        }
      }
      return { lo: lo === info.width ? -1 : lo, hi, foot };
    };
    /** The darkest pixel anywhere on a row, which on a white photo is the shadow or nothing. */
    const darkAt = (y: number) => {
      let min = 255;
      for (let x = 0; x < info.width; x += 3) {
        const i = (y * info.width + x) * 4;
        min = Math.min(min, Math.max(data[i], data[i + 1], data[i + 2]));
      }
      return min;
    };
    let top = -1;
    let bot = -1;
    /* The words throw a shadow tens of pixels past the letters, which is ink for a crop
       and halo for everything else. `solid` is where the letters themselves are. */
    let solidTop = -1;
    let solidBot = -1;
    for (let y = 0; y < info.height; y++) {
      const a = alphaAt(y);
      if (a > 8) {
        if (top < 0) top = y;
        bot = y;
      }
      if (a > 200) {
        if (solidTop < 0) solidTop = y;
        solidBot = y;
      }
    }
    return { top, bot, solidTop, solidBot, alphaAt, lightAt, darkAt, coverAt, inkLeft, wordEdges };
  }

  /** A stand-in in one flat color, for reading what the card draws onto the photo. */
  async function flat(w: number, h: number, background: string) {
    const png = await sharp({ create: { width: w, height: h, channels: 3 as const, background } })
      .png()
      .toBuffer();
    return { dataUrl: `data:image/png;base64,${png.toString("base64")}`, width: w, height: h };
  }

  /** The rows the letters of every text layer land on, taken together, shadow excluded. */
  async function wordRows(layout: Layout, opts: Parameters<typeof drawn>[2] = {}) {
    let top = Infinity;
    let bot = -1;
    for (const part of ["eyebrow", "title", "details"] as Part[]) {
      const ink = await drawn(layout, part, opts);
      expect(ink.solidTop, `${layout} ${part} drew nothing`).toBeGreaterThan(-1);
      top = Math.min(top, ink.solidTop);
      bot = Math.max(bot, ink.solidBot);
    }
    return { top, bot };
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
      for (const part of TEXT_PARTS) {
        const { top } = await drawn(layout, part);
        expect(top, `${layout} ${part} drew nothing`).toBeGreaterThan(-1);
        expect(top, `${layout} ${part} draws above the crop box`).toBeGreaterThanOrEqual(box.top);
      }
    }, 60000);
  }

  /*
    The strip the phone's own UI covers. A full-bleed layout sits above it and draws
    nothing in it, so a line that lands there is a line nobody reads.
  */
  for (const layout of ["banner", "edge"] as const) {
    it(`holds every ${layout} layer out of the reserve`, async () => {
      for (const part of TEXT_PARTS) {
        const { bot } = await drawn(layout, part);
        expect(bot, `${layout} ${part} drew nothing`).toBeGreaterThan(-1);
        expect(bot, `${layout} ${part} reaches into the reserve`).toBeLessThanOrEqual(RESERVE_TOP);
      }
    }, 60000);
  }

  /*
    The guard the design now rests on. A full-bleed layout paints nothing behind its words:
    three fills were tried over the product in turn, a solid block, a gradient, and a slab
    floating clear of the reserve, and every one of them read as something laid across the
    design. `wash` is the layer each of them was drawn on, so an empty one is the proof
    that none has grown back. The ribbon rides with the words now, not here.
  */
  for (const layout of ["banner", "edge"] as const) {
    it(`paints nothing behind a ${layout} layout's words`, async () => {
      const { top } = await drawn(layout, "wash");
      expect(top, `${layout} draws a wash over the product`).toBe(-1);
    }, 60000);
  }

  /*
    What the words cost the product. Nothing is painted behind them any more, so this is no
    longer a scrim's bill, but a name that wrapped to five lines would still walk up the
    design and nothing else bounds how far. The sizes in `story-image.tsx` are tuned to
    clear this, so raising any of them, or the copy limits in `design-line.ts` and
    `pinterest.ts`, lands here.

    The ceiling lives here rather than in the module it judges, because nothing reads it
    while drawing and a footprint measured against a constant it was drawn from would hold
    however wrong that constant is. The square is shorter, so it gives up more of itself to
    the same words, and `banner` runs two points over `edge` because its ribbon is one of
    the rows measured. This copy draws 32.3% and 28.5% on the square, 25.4% and 23.0% on
    the story; the everyday card below draws 15.0% and 12.6%.
  */
  const WORDS_SHARE = { square: 0.35, story: 0.28 };

  for (const format of ["square", "story"] as const) {
    for (const layout of ["banner", "edge"] as const) {
      it(`holds a ${format} ${layout} card's words inside their share of the frame`, async () => {
        const size = STORY_FORMATS[format];
        const { top, bot } = await wordRows(layout, { size });
        const share = (bot - top + 1) / size.height;
        expect(share, `the words cover ${(share * 100).toFixed(1)}% of the frame`).toBeLessThanOrEqual(
          WORDS_SHARE[format]
        );
      }, 90000);
    }
  }

  /*
    The same rule on the card the shop actually posts, which the longest copy cannot speak
    for. It is also the only guard on the words' own side margin: a wider measure wraps a
    name in fewer lines, and the copy above wraps the same at either width.

    A ceiling each, because `banner` carries the ribbon and `edge` does not. One figure for
    both would have to clear `banner`, which leaves `edge` so much room that widening the
    margin back to a stacked column's would slip under it unnoticed.

    Both rose when the story format gave its right sixth to the phone's button rail: the
    same copy wraps across a narrower measure, and `banner` went 15.0% -> 18.4% and `edge`
    12.6% -> 16.1%. That is the price of the words clearing the UI, and these hold it to
    what the narrower measure costs rather than letting it drift further.
  */
  const EVERYDAY_SHARE = { banner: 0.2, edge: 0.18 };

  for (const layout of ["banner", "edge"] as const) {
    it(`holds a story ${layout} card's words inside their share on everyday copy`, async () => {
      const { top, bot } = await wordRows(layout, EVERYDAY);
      const share = (bot - top + 1) / height;
      expect(share, `the words cover ${(share * 100).toFixed(1)}% of the frame`).toBeLessThanOrEqual(
        EVERYDAY_SHARE[layout]
      );
    }, 90000);
  }

  /*
    The two full-bleed layouts paint nothing, so alignment is the whole of what tells them
    apart: `edge` sets its words against the left margin, `banner` centers them. Measured
    on the eyebrow pill, which is one short opaque block and the only line whose left edge
    cannot be moved by how the name happens to wrap. It draws at 95px flush and 342px
    centered, so the two bounds are nowhere near each other and neither is a mirror of the
    margin: 95 is under `bandLeft` because the pill is tilted and its corner leads.
  */
  it("sets an edge card's words flush left and a banner card's centered", async () => {
    const left = (await drawn("edge", "eyebrow")).inkLeft();
    const middle = (await drawn("banner", "eyebrow")).inkLeft();

    expect(left, `edge's pill starts at ${left}px`).toBeLessThanOrEqual(120);
    expect(middle, `banner's pill starts at ${middle}px`).toBeGreaterThanOrEqual(300);
  }, 60000);

  /*
    What a phone leaves a story, measured off a real Short on a 1170x2532 screen.

    The player fills the screen's width, and a screen taller than 16:9 gets that by cropping
    the sides of a 9:16 video rather than boxing it: this one lost about 38px a side, and a
    21:9 phone loses about 75. Then the column of like, comment and share buttons covers the
    right sixth from a third of the way down to the foot, which is the band a full-bleed
    layout runs its longest lines straight across.

    Below the rail, YouTube draws the channel row and its own copy of the title from about
    1540 down, which is where the wordmark used to print under the channel avatar.

    All three are written here as the platform's own numbers rather than read from the
    module, which is the point of them. A guard that derived the foot from
    `STORY_BOTTOM_SAFE` would follow that constant wherever it went and hold nothing: this
    one fails if the reserve is ever cut back, because 1460 is a fact about a phone and not
    about this module.
  */
  const CROP = 75;
  const RAIL = 896;
  const FOOT = 1460;

  for (const layout of ["banner", "edge"] as const) {
    it(`keeps a story ${layout} card's words clear of the phone's own UI`, async () => {
      for (const part of TEXT_PARTS) {
        const { lo, hi, foot } = (await drawn(layout, part)).wordEdges();
        expect(lo, `${part} starts at ${lo}px, inside the crop a tall phone takes`)
          .toBeGreaterThanOrEqual(CROP);
        expect(hi, `${part} reaches ${hi}px, under the column of buttons`)
          .toBeLessThanOrEqual(RAIL);
        expect(foot, `${part} ends at ${foot}px, under the channel row`)
          .toBeLessThanOrEqual(FOOT);
      }
    }, 90000);
  }

  /*
    What replaced the scrim. White type on a white product is the case a fill used to cover
    for, so the card is drawn over a plain white shot and the rows the name lands on are
    read back: each one has to carry something far darker than the photo, which on this
    shot can only be the shadow. Drop `pop` and every row here reads back the photo's own
    white. Both full-bleed layouts, because neither has anything else to fall back on.
  */
  for (const layout of ["banner", "edge"] as const) {
    it(`keeps a ${layout} card's name legible on a white product`, async () => {
      const shot = await flat(1080, 1920, "#FFFFFF");
      const ink = await drawn(layout, "title");
      const card = await drawn(layout, undefined, { photo: shot });
      /* The white shot really landed. Without this the kit's near-black canvas would read
         back dark on every row and carry the whole guard on its own, which is how this
         test would go on passing after `pop` was deleted. */
      expect(card.darkAt(Math.round(height * 0.3)), "the white stand-in never rendered")
        .toBeGreaterThan(240);
      /* The letters' own rows, not the halo around them: a reader looking for the name
         looks here, and here is where white on white disappears without the shadow. */
      for (let y = ink.solidTop; y <= ink.solidBot; y++) {
        expect(card.darkAt(y), `row ${y} of the name has nothing behind it`).toBeLessThan(170);
      }
    }, 60000);
  }

  /*
    The ribbon used to be the band's top edge; with the band gone it is a rule under the
    last line, which is the one place a bar across a full-bleed card costs the design
    nothing. It rides the `details` layer so an animated story brings it in with the last
    line instead of hanging it over the photo on its own for the half second before any
    words arrive. It is the one near-white thing drawn, so a light row is the ribbon.
  */
  it("draws the ribbon under the last line, on the details layer", async () => {
    const details = await drawn("banner", "details");
    const words = await drawn("banner", "title");

    /* The ribbon is the one thing on the layer that runs the width of the frame. Its own
       near-white is no help here: the wordmark above it is drawn in the same colour. */
    let ribbonTop = -1;
    for (let y = details.top; y <= details.bot; y++) {
      if (details.coverAt(y) > 0.9) {
        ribbonTop = y;
        break;
      }
    }
    expect(ribbonTop, "no ribbon is drawn under the last line").toBeGreaterThan(-1);
    expect(ribbonTop, "the ribbon is drawn over the words").toBeGreaterThan(words.solidBot);
    expect(ribbonTop + ribbonThickness(width, height) - 1, "the ribbon reaches into the reserve")
      .toBeLessThanOrEqual(RESERVE_TOP);

    for (const part of ["wash", "title"] as Part[]) {
      const other = await drawn("banner", part);
      expect(other.coverAt(ribbonTop + 2), `the ribbon is drawn on the ${part} layer too`)
        .toBeLessThan(0.9);
    }
  }, 60000);

  /*
    `panel` and `frame` give the photo its own area and set the words below it, so theirs
    rest on the reserve rather than floating clear of it. Rendered with a photo, because
    without one the words column takes the whole frame and lands there by accident, and
    with copy short enough to fit: a column that overflows is a separate bug, not this one.
  */
  for (const layout of ["panel", "frame"] as const) {
    it(`rests ${layout}'s words on the reserve, however long the copy`, async () => {
      const shot = await photo(1200, 1200);
      for (const [name, copy] of [
        ["short", { title: "Raccoon Wrapping Paper", detail: "A short line." }],
        ["longest", {}],
      ] as const) {
        const { bot } = await drawn(layout, "details", { ...copy, photo: shot });
        expect(bot, `${layout}, ${name} copy: the words drift off the reserve`).toBeGreaterThan(
          RESERVE_TOP - 40
        );
        expect(bot, `${layout}, ${name} copy: the words reach into the reserve`).toBeLessThanOrEqual(
          RESERVE_TOP
        );
      }
    }, 90000);
  }

  /*
    The photo only yields when the words need it to. Without this nothing would notice a
    change that quietly shrank every stacked card's photo, which is the regression the
    yielding itself risks.
  */
  /* Measured rows, not `PHOTO_SHARE` read back: comparing the drawing to the constant it
     was drawn from holds however wrong that constant is. 1075 is 0.56 of 1920, 883 is
     0.46, which is what a story card has always given each of these two. */
  for (const [layout, want] of [
    ["panel", 1075],
    ["frame", 883],
  ] as const) {
    it(`gives ${layout} its full share of photo when the words fit`, async () => {
      const box = await stacked(layout, ...ROOMY, await photo(900, 1700));
      expect(box.height, `${layout}'s photo is not its full share`).toBeGreaterThan(want - 12);
      expect(box.height, `${layout}'s photo is taller than its share`).toBeLessThanOrEqual(want + 2);
    }, 90000);
  }

  /*
    The room for those words comes out of the photo, which has to SCALE to give it up: not
    be cropped by a box that shrank under it, and not be stretched to fill one. On a
    flat-lay the edges are the product, and a distorted product photo is worse than a small
    one. Measured as ratios, because everything shrinks together.
  */
  for (const layout of ["panel", "frame"] as const) {
    it(`scales ${layout}'s photo rather than cropping or stretching it`, async () => {
      /* Every shape the catalog holds. 1:1 is most of it and is the one that used to be
         cropped, because a square photo is exactly what stops being wide enough once its
         box yields. 1600x900 is landscape, which stays on `cover`. */
      for (const [w, h] of [
        [1200, 1200],
        [900, 1700],
        [1600, 900],
      ] as const) {
        const shot = await photo(w, h);
        const roomy = await stacked(layout, ...ROOMY, shot);
        const tight = await stacked(layout, TITLE, DETAIL, shot);
        const shape = `${w}x${h}`;

        expect(tight.height, `${shape}: the photo did not yield any room`).toBeLessThan(roomy.height);

        /* A photo that only scaled keeps its bands in proportion. The band spans the
           photo's full width, so its area falls by the height ratio where the width is
           pinned and by its square where both shrink: the square is the floor either
           way, and a crop lands far below it. */
        for (const edge of ["red", "blue"] as const) {
          expect(roomy[edge], `${shape}: the ${edge} edge is missing with room to spare`).toBeGreaterThan(0);
          expect(tight[edge], `${shape}: the ${edge} edge was cropped off entirely`).toBeGreaterThan(0);
        }
        const scale = tight.height / roomy.height;
        for (const edge of ["red", "blue"] as const) {
          expect(
            tight[edge] / roomy[edge],
            `${shape}: the ${edge} edge of the photo was cropped, not scaled`
          ).toBeGreaterThan(scale ** 2 * 0.8);
        }

        // `contain` shows the whole source, so the rendered box has to keep its shape.
        if (w / h < 1.3) {
          for (const [name, box] of [["roomy", roomy], ["tight", tight]] as const) {
            const drawnShape = box.width / box.height;
            expect(drawnShape, `${layout} ${name}: the photo was stretched`).toBeGreaterThan((w / h) * 0.95);
            expect(drawnShape, `${layout} ${name}: the photo was squeezed`).toBeLessThan((w / h) * 1.05);
          }
        }
      }
    }, 90000);
  }
});
