/**
 * The branded image a story card saves, in both formats and in every layout.
 *
 * The composition rule here is the opposite of a travel or property card: the photo is
 * the product, not the setting, so nothing is ever painted over the design to read type
 * against. Either the photo keeps its own area and the words sit beside it, or the words
 * sit straight on the photo and carry their own contrast in a shadow.
 *
 * A `part` draws one layer alone on a transparent canvas, in exactly the place the still
 * puts it, so an animated story can move the layers independently over the same photo.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { kitFor, ribbonFor } from "@/lib/story-kit";
import { STORY_TEXT } from "@/lib/story-palette";
import { stackedLayout } from "@/lib/story";
import type { Layout, Part } from "@/lib/story";
import type { KitId } from "@/lib/story-kit";
import type { PinPhoto } from "@/lib/pin-photo";

/* Read once per lambda rather than per request, the way the pin-image route does.
   next.config.js lists this directory for the story routes under outputFileTracingIncludes. */
let fonts: Promise<[Buffer, Buffer]> | null = null;
function loadFonts() {
  const dir = path.join(process.cwd(), "src/assets/fonts");
  fonts ??= Promise.all([
    readFile(path.join(dir, "fredoka-600.ttf")),
    readFile(path.join(dir, "poppins-600.ttf")),
  ]);
  return fonts;
}

export interface StoryArt {
  eyebrow: string;
  title: string;
  lines: string[];
  /** Null when drawing a part, because ffmpeg supplies the photo for an animated story. */
  photo: PinPhoto | null;
}

export interface StoryOptions {
  width: number;
  height: number;
  palette: KitId;
  layout: Layout;
  headers: Record<string, string>;
  part?: Part;
}

/**
 * How much of a story's height the phone's own UI covers.
 *
 * Every app puts something in the top eighth and a caption over the foot, and text inside
 * those bands is text nobody reads. The foot is set by the deepest of them, which measuring
 * a real Short made YouTube: on a 1170x2532 phone it draws the channel row and its own copy
 * of the title from about four fifths of the way down. A fifth was enough for TikTok and
 * left the wordmark under YouTube's avatar, so the reserve is a quarter.
 */
const STORY_TOP_SAFE = 0.1;
export const STORY_BOTTOM_SAFE = 0.25;

/**
 * How much of a story's width the platform's own column of buttons covers, on the right.
 *
 * Like, comment, share and remix stack about a sixth of the way in from the right edge and
 * run from a third of the way down to the foot, which is exactly the band a full-bleed
 * layout sets its longest lines across. Instagram and TikTok put the same column in the
 * same place, so the measure is pulled in for all three rather than for YouTube alone.
 */
const STORY_RAIL_SAFE = 0.17;

/**
 * The side margin a full-bleed story is set to, before the rail.
 *
 * Wider than a square's, because a phone taller than 16:9 crops a 9:16 video rather than
 * boxing it: the 19.5:9 screen measured here loses about 38px a side and a 21:9 one loses
 * about 75px. At the square's margin the pill and the first letter of every line sat
 * inside that, so on the tallest phones they were being shaved off.
 */
const STORY_SIDE_SAFE = 88;

/**
 * The most of the frame the photo takes in the two stacked layouts.
 *
 * A maximum, not a fixed share: the photo yields some of it when the words need more than
 * what is left, which on the longest copy the catalog can produce takes `panel` down to
 * about 77% of this. That bound holds only while `MAX_CHARS` in `design-line.ts` and
 * `MAX_NAME_CHARS` in `pinterest.ts` do; raise either and the photo gives up more.
 *
 * These lay out in normal flow rather than absolutely, so the text block takes whatever
 * is left and a long product name can never print over the photo. An absolutely placed
 * block did exactly that: a two-line name pushed its own eyebrow up onto the design.
 */
const PHOTO_SHARE: Record<"panel" | "frame", { story: number; square: number }> = {
  panel: { story: 0.56, square: 0.56 },
  // A square frame has to fit the same words under a much shorter canvas, so the photo
  // gives back what the text block needs rather than cropping to a letterbox strip.
  frame: { story: 0.46, square: 0.52 },
};

/**
 * How much smaller the band's words are set where they sit on the photo.
 *
 * A full-bleed band pays for every line it holds in product pixels, while a stacked
 * layout's words have a canvas of their own. Two scales, because the two kinds of line
 * cost the photo differently: the name wraps, so taking it down a quarter saves whole
 * lines, while the eyebrow, the sentence and the wordmark are one line however they are
 * set and are the first to stop reading at the size a feed shows them.
 *
 * `story-kit.test.ts` holds the words these produce under their share of the frame.
 */
const BAND_TYPE = { name: 0.75, note: 0.84 } as const;

/**
 * How landscape a photo has to be for a stacked layout to crop it rather than contain it.
 *
 * `cover` crops vertically whenever the photo is less wide than its box, and a stacked box
 * grows wider as it yields room to the words: `panel`'s reaches 1.31 on the longest copy
 * the catalog can produce. Only a clearly landscape shot stays wide enough to escape that,
 * so anything squarer is contained. It costs almost nothing where it bites: on the 1:1
 * shots that are most of the catalog, contain and cover differ by six pixels at full size.
 */
const LANDSCAPE = 1.3;

/**
 * The tallest a full-bleed band can get, as a share of the frame.
 *
 * Nothing is drawn to this height: a band is as tall as its own words. This is only the
 * box the video crops its text layers to, so it has to clear the longest name the catalog
 * can produce, which is four lines of Fredoka over the wordmark. It held three lines of
 * detail too until the band stopped carrying a sentence, so it now has headroom; the
 * value stays, because shrinking it only buys ffmpeg a smaller crop and risks clipping.
 */
const BAND_BOUND = 0.68;

/**
 * The box a full-bleed layout's words are guaranteed to fall inside.
 *
 * Exported because the video crops each text layer to it before compositing it. Looping a
 * full 1080x1920 RGBA layer through ffmpeg costs about three times what this strip does,
 * and the words only ever draw in the lower part of it. `story-kit.test.ts` renders the
 * longest name there is and holds them inside it.
 */
export function bandBox(layout: Layout, width: number, height: number) {
  if (layout === "panel" || layout === "frame") return null;
  const box = Math.min(height, Math.round(height * BAND_BOUND));
  return { height: box, top: height - box };
}

/**
 * How many blocks the ribbon is cut into.
 *
 * 18 across 1080 is 60px a block, which reads as gift-wrap ribbon at a thumbnail size
 * rather than as the stripes on a deckchair.
 */
const RIBBON_SEGMENTS = 18;

/** How thick the ribbon is, before the format's own scaling. */
const RIBBON_HEIGHT = 14;

/**
 * The shadow that carries the words where they are set straight onto the photo.
 *
 * A full-bleed layout paints nothing behind its type, so legibility has to come from the
 * letters themselves: a tight dark edge that holds them apart from a busy pattern, under
 * a wide soft one that darkens the photo just enough for white to read on a pale print.
 */
function textPop(px: (n: number) => number): string {
  /* Three, and none of them wide. Every shadow is its own filter pass and resvg pads the
     filter region by the square of the radius, so a fourth at 30px cost more to raster
     than the other three together and bought contrast the tight ones already hold. */
  return [
    // Offset nothing, so it rings a letter rather than hanging under it: the rows where a
    // name thins to one stroke have no shadow of their own to sit against otherwise.
    `0 0 ${px(8)}px rgba(12,24,18,0.98)`,
    `0 ${px(1)}px ${px(3)}px rgba(12,24,18,0.92)`,
    `0 ${px(2)}px ${px(12)}px rgba(12,24,18,0.82)`,
  ].join(", ");
}

/**
 * What every drawn length is scaled by: the format's width, opened up on the taller
 * canvas. One definition, so retuning a story's type cannot leave the ribbon behind.
 */
function formatScale(width: number, height: number): number {
  return (width / 1080) * (height > width ? 1.12 : 1);
}

/**
 * The layouts that carry the gift-wrap ribbon, and where each one puts it.
 *
 * On `panel` it is the seam the photo ends on, drawn as the first row of the words. On
 * `banner`, which paints nothing, it is a rule under the last line instead: the one place
 * a bar across a full-bleed card costs the design nothing. `edge` and `frame` have none.
 *
 * Either way it is a row of the words themselves, so it cannot fall out of step with a
 * second copy of their geometry.
 */
export function hasRibbon(layout: Layout): boolean {
  return layout === "banner" || layout === "panel";
}

/** How thick the ribbon is drawn, once the format has scaled it. */
export function ribbonThickness(width: number, height: number): number {
  return Math.round(RIBBON_HEIGHT * formatScale(width, height));
}

export async function storyImage(
  { eyebrow, title, lines, photo }: StoryArt,
  { width, height, palette, layout, headers, part }: StoryOptions
) {
  const [fredoka, poppins] = await loadFonts();
  const kit = kitFor(palette);
  const story = height > width;
  // Type is sized off the width both formats share, then opened up on the taller canvas.
  const k = formatScale(width, height);
  const px = (n: number) => Math.round(n * k);

  const shown = (p: Part) => (part && part !== p ? 0 : 1);
  const paint = shown("wash") === 1;
  const stacked = stackedLayout(layout);
  /* The ribbon rides the layer it belongs to. Under the words on a full-bleed card it is
     part of them, so an animated story brings it in with the last line rather than leaving
     a bare rule over the design for the half second before any words arrive. On `panel` it
     is the seam the photo ends on, which is there from the first frame. */
  const ribbonOn = stacked ? shown("wash") : shown("details");
  /* Type and the gaps between its lines, set down where the words sit on the photo.
     `tn` is the name's own scale, which saves whole wrapped lines rather than pixels. */
  const tx = (n: number) => Math.round(n * k * (stacked ? 1 : BAND_TYPE.note));
  const tn = (n: number) => Math.round(n * k * (stacked ? 1 : BAND_TYPE.name));

  const side = px(76);
  /* The full-bleed side margins, which a story and a square set differently. A square is
     read in a feed with nothing drawn over it, so it keeps the narrow margin a full-bleed
     layout wants: a wider measure wraps the name in fewer lines, and every wrapped line
     there is one more line over the photo. A story is read under the phone's own UI, so
     it gives up the right sixth to the column of buttons and holds the left clear of the
     crop. That costs it lines, which is why the foot below is the only thing that moves. */
  const bandLeft = stacked ? side : story ? px(STORY_SIDE_SAFE) : px(56);
  const bandRight = stacked
    ? side
    : story
      ? Math.round(width * STORY_RAIL_SAFE)
      : px(56);
  /** What the words are set across, once both margins are taken off. */
  const measure = width - bandLeft - bandRight;
  /* The strip at the foot of a story that the phone's own UI covers. `foot` holds it open. */
  const reserve = story ? Math.round(height * STORY_BOTTOM_SAFE) : px(64);
  const top = story ? Math.round(height * STORY_TOP_SAFE) : px(56);
  const photoHeight = stacked
    ? Math.round(height * PHOTO_SHARE[layout][story ? "story" : "square"])
    : height;
  // A full-bleed band on a story holds its words clear of the strip the phone's UI covers.
  const floating = !stacked && story;
  /* The last line clears the phone's UI on a story and sits on plain padding on a square.
     A stacked column spends the same gap on its own canvas rather than on the photo. */
  const bottom = stacked || floating ? reserve : px(46);
  const padTop = stacked ? px(40) : px(28);
  /* Set straight onto the photo, the full-bleed words carry their own contrast. */
  const pop = stacked ? {} : { textShadow: textPop(px) };
  /* `edge` sets its words against the left margin, where every other layout centers them.
     With no fill behind either of them, the two full-bleed layouts were the same card but
     for a 16px ribbon, and alignment buys a second composition without costing the photo
     a pixel. One reads as a brand card, the other as an editorial caption. */
  const flush = layout === "edge";
  const align = flush ? "flex-start" : "center";
  const textAlign = flush ? ("left" as const) : ("center" as const);

  /* `cover` on a landscape shot crops its edges, which are margin on a flat-lay;
     `contain` keeps the whole product. A full-bleed box never changes shape, so only a
     taller-than-wide photo needs containing there; a stacked one does, hence `LANDSCAPE`. */
  const shape = photo ? photo.width / photo.height : 1;
  const fit = shape < (stacked ? LANDSCAPE : 1) ? "contain" : "cover";

  const photoWidth = layout === "frame" ? width - side * 2 : width;
  const photoImg = photo ? (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img
      src={photo.dataUrl}
      width={photoWidth}
      height={photoHeight}
      // Follows the height its box ends up with, so a box that yielded room to the words
      // scales the photo instead of cropping it. The width already matches its box.
      style={{ objectFit: fit, height: "100%" }}
    />
  ) : null;

  /*
    A filled pill in every layout, tilted a couple of degrees so it reads as a label stuck
    on rather than a caption typed under. It is also the only pair of colours on the card
    that has to hold up over an unknown photo, and ink on brand is one `story-kit.test.ts`
    holds to AA for every kit.
  */
  const label = (
    <div
      key="label"
      style={{
        display: "flex",
        fontFamily: "Fredoka",
        fontSize: tx(26),
        letterSpacing: tx(5),
        textTransform: "uppercase",
        opacity: shown("eyebrow"),
        background: kit.brand,
        color: kit.ink,
        // Less on the right: the letter spacing already trails the last character.
        padding: `${tx(11)}px ${tx(16)}px ${tx(11)}px ${tx(24)}px`,
        borderRadius: px(100),
        transform: "rotate(-2deg)",
      }}
    >
      {eyebrow}
    </div>
  );

  const heading = (
    <div
      style={{
        display: "flex",
        marginTop: tx(26),
        fontFamily: "Fredoka",
        fontSize: tn(layout === "frame" ? 62 : 70),
        lineHeight: 1.1,
        letterSpacing: "-0.015em",
        textAlign,
        color: STORY_TEXT,
        maxWidth: measure,
        opacity: shown("title"),
        ...pop,
      }}
    >
      {title}
    </div>
  );

  const details = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: align,
        marginTop: tx(26),
        opacity: shown("details"),
      }}
    >
      {lines.length > 0 && (
        <div
          style={{
            display: "flex",
            fontFamily: "Poppins",
            // A sentence, not a label: smaller and lighter than the name so the two read
            // in order, and in the body color, which holds up over a photo on `edge`
            // where the soft palette tone measured close to its background.
            fontSize: tx(28),
            lineHeight: 1.35,
            textAlign,
            color: STORY_TEXT,
            // Held back from the name on a canvas of its own; over a photo it needs all
            // the weight it has, and the shadow does the separating instead.
            opacity: stacked ? 0.88 : 1,
            maxWidth: measure,
            ...pop,
          }}
        >
          {lines.join("  ·  ")}
        </div>
      )}
      <div
        style={{
          display: "flex",
          marginTop: tx(22),
          fontFamily: "Poppins",
          fontSize: tx(24),
          letterSpacing: tx(5),
          // Pays back the trailing letter space, the same way the eyebrow does. Flush
          // left there is nothing to pay back: it would just indent the line.
          paddingLeft: flush ? 0 : tx(5),
          textTransform: "uppercase",
          textAlign,
          color: STORY_TEXT,
          opacity: stacked ? 0.75 : 0.95,
          ...pop,
        }}
      >
        designthathits.com
      </div>
    </div>
  );

  const text = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align }}>
      {label}
      {heading}
      {details}
    </div>
  );

  /*
    Every layer is a sibling of one column, with no fragments and no `flex` shorthand.
    satori parses neither: a fragment collapsed the stacked layouts to nothing, and the
    shorthand left the text block zero pixels tall, which drew the words off the canvas.
  */
  const wash = layout === "frame" && paint && !part && (
    <div
      key="wash"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        display: "flex",
        backgroundImage: `linear-gradient(160deg, ${kit.strong} 0%, ${kit.canvas} 62%)`,
      }}
    />
  );

  // `frame` floats its photo inside the top safe area rather than running to the edge.
  const spacer = layout === "frame" && <div key="spacer" style={{ display: "flex", height: top }} />;

  const photoLayer = photoImg && (
    <div
      key="photo"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        background: kit.canvas,
        width: photoWidth,
        height: photoHeight,
        borderRadius: layout === "frame" ? px(28) : 0,
        ...(stacked
          /* The photo yields when the words need more than their share. Yoga defaults
             `flexShrink` to 0, so without this the words overflowed into the reserve. */
          ? { marginLeft: layout === "frame" ? side : 0, flexShrink: 1 }
          : { position: "absolute", top: 0, left: 0 }),
      }}
    >
      {photoImg}
    </div>
  );

  /*
    The gift-wrap ribbon. On `panel` it is the seam between the photo and the canvas below
    it; on `banner`, which paints nothing, it is a rule under the last line instead, where
    it marks the words as a block without standing between the reader and the design. It
    is laid out in every part render and colored only in its own one, so the box an
    animated story's four layers measure themselves against is the same in all of them.
  */
  const thickness = hasRibbon(layout) ? px(RIBBON_HEIGHT) : 0;
  const ribbonColors = ribbonFor(kit);
  const ribbon = (
    <div key="ribbon" style={{ display: "flex", width, height: thickness, overflow: "hidden" }}>
      {Array.from({ length: RIBBON_SEGMENTS }, (_, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            width: width / RIBBON_SEGMENTS,
            height: thickness,
            background: ribbonOn === 1 ? ribbonColors[i % ribbonColors.length] : "transparent",
          }}
        />
      ))}
    </div>
  );

  /*
    Nothing is painted behind a full-bleed layout's words. A fill there costs the product
    it is drawn over whatever shape it takes: a solid block, a gradient and a floating slab
    were all tried, and every one of them read as something laid across the design. The
    words carry themselves on `pop` instead, and the photo stays whole. A stacked layout
    needs no fill either, having a canvas of its own.
  */
  const words = (
    <div
      key="words"
      style={{
        display: "flex",
        flexDirection: "column",
        // Stacked: take whatever the photo left, so the words can never print over it.
        // Full-bleed: sit at the frame's foot and be as tall as the words need.
        ...(stacked
          ? { flexGrow: 1 }
          : { position: "absolute" as const, left: 0, bottom: 0, width }),
      }}
    >
      {stacked && ribbon}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          flexGrow: 1,
          // Full-bleed: just the gap to the ribbon under it, since `foot` holds the reserve.
          padding: `${padTop}px ${bandRight}px ${stacked ? bottom : px(20)}px ${bandLeft}px`,
        }}
      >
        {text}
      </div>
      {!stacked && ribbon}
      {/* The strip the phone's UI covers, held open under the words rather than written in. */}
      {!stacked && <div key="foot" style={{ display: "flex", height: bottom }} />}
    </div>
  );

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width,
          height,
          position: "relative",
          background: part ? "transparent" : kit.canvas,
          fontFamily: "Poppins",
        }}
      >
        {wash}
        {spacer}
        {photoLayer}
        {words}
      </div>
    ),
    {
      width,
      height,
      fonts: [
        { name: "Fredoka", data: fredoka, weight: 600, style: "normal" },
        { name: "Poppins", data: poppins, weight: 600, style: "normal" },
      ],
      headers,
    }
  );
}
