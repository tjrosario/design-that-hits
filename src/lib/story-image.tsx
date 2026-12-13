/**
 * The branded image a story card saves, in both formats and in every layout.
 *
 * The composition rule here is the opposite of a travel or property card: the photo is
 * the product, not the setting, so no layout covers the design with a scrim heavy enough
 * to read type over. Either the photo keeps its own area and the words sit beside it, or
 * the words sit on a band small enough to leave the pattern legible.
 *
 * A `part` draws one layer alone on a transparent canvas, in exactly the place the still
 * puts it, so an animated story can move the layers independently over the same photo.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { kitFor, ribbonFor } from "@/lib/story-kit";
import { STORY_TEXT } from "@/lib/story-palette";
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
 * TikTok stacks a caption and a column of buttons over the lower fifth, and every app
 * puts something in the top eighth. Text inside those bands is text nobody reads.
 */
const STORY_TOP_SAFE = 0.1;
export const STORY_BOTTOM_SAFE = 0.2;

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
 * `story-kit.test.ts` holds the band these produce under its share of the frame.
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
 * can produce, which is four lines of Fredoka over three lines of detail.
 */
const BAND_BOUND = 0.68;

/**
 * The box a full-bleed layout's words are guaranteed to fall inside, not the band itself.
 *
 * Exported because the video crops each text layer to it before compositing it. Looping a
 * full 1080x1920 RGBA layer through ffmpeg costs about three times what this strip does,
 * and a band only ever draws in the lower part of it. `story-kit.test.ts` renders the
 * longest name there is and holds the band inside it.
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
 * What every drawn length is scaled by: the format's width, opened up on the taller
 * canvas. One definition, so retuning a story's type cannot leave the ribbon behind.
 */
function formatScale(width: number, height: number): number {
  return (width / 1080) * (height > width ? 1.12 : 1);
}

/**
 * The layouts whose words meet the photo on a hard edge, which the ribbon marks.
 *
 * `edge` fades into the photo and `frame` floats above a wash, so neither has one. The
 * ribbon is drawn as the first row of the words themselves, so it lands on that edge
 * without a second copy of the band's geometry that could fall out of step with it.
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
  const stacked = layout === "panel" || layout === "frame";
  /* Type and the gaps between its lines, set down where the band draws over the photo.
     `tn` is the name's own scale, which buys the band whole wrapped lines rather than px. */
  const tx = (n: number) => Math.round(n * k * (stacked ? 1 : BAND_TYPE.note));
  const tn = (n: number) => Math.round(n * k * (stacked ? 1 : BAND_TYPE.name));

  const side = px(76);
  /* The band's own side margin, narrower than a stacked column's. A wider measure wraps
     the name in fewer lines, and on a full-bleed layout every wrapped line is photo. */
  const bandSide = stacked ? side : px(56);
  /* Space the full-bleed band sits ABOVE rather than paints over. Spent as padding it
     was a fifth of every story card covered for nothing. */
  const reserve = story ? Math.round(height * STORY_BOTTOM_SAFE) : px(64);
  const top = story ? Math.round(height * STORY_TOP_SAFE) : px(56);
  const photoHeight = stacked
    ? Math.round(height * PHOTO_SHARE[layout][story ? "story" : "square"])
    : height;
  // A band floats clear of the reserve on a story, where a phone's UI sits in it.
  const floating = !stacked && story;
  /* Enough to keep the last line off the band's own edge, and no more: over a photo this
     gap is product nobody can see, where a stacked column spends it on empty canvas. */
  const bottom = stacked ? reserve : px(46);
  const padTop = stacked ? px(40) : px(28);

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
        textAlign: "center",
        color: STORY_TEXT,
        maxWidth: width - bandSide * 2,
        opacity: shown("title"),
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
        alignItems: "center",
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
            // in order, and in the body colour, which holds up over a photo on `edge`
            // where the soft palette tone measured close to its background.
            fontSize: tx(28),
            lineHeight: 1.35,
            textAlign: "center",
            color: STORY_TEXT,
            opacity: 0.88,
            maxWidth: width - bandSide * 2,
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
          // Pays back the trailing letter space, the same way the eyebrow does.
          paddingLeft: tx(5),
          textTransform: "uppercase",
          textAlign: "center",
          color: STORY_TEXT,
          opacity: 0.75,
        }}
      >
        designthathits.com
      </div>
    </div>
  );

  const text = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      {label}
      {heading}
      {details}
    </div>
  );

  /*
    The band behind the words. The stacked layouts sit on the page canvas and need none.
    `banner` paints a solid block, with the ribbon along its top edge; `edge` holds full
    strength behind every line and fades out above them, across the pill, which carries a
    fill of its own and reads over a pale pattern without a scrim under it.
  */
  const band =
    layout === "banner"
      ? { background: paint ? kit.canvas : "transparent" }
      : layout === "edge" && paint
        ? {
            backgroundImage: floating
              ? `linear-gradient(to top, ${kit.canvas}00 0%, ${kit.canvas}F2 8%, ${kit.canvas}F2 88%, ${kit.canvas}00 100%)`
              : `linear-gradient(to top, ${kit.canvas} 0%, ${kit.canvas}F2 80%, ${kit.canvas}00 100%)`,
          }
        // Left out rather than set to undefined: satori reads every declared style value
        // and an explicit undefined throws while parsing it.
        : {};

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
    The seam between the photo and the words, drawn as the first row of the words rather
    than as a layer placed at a share of the frame. It is laid out in every part render and
    coloured only in the `wash` one, so the band an animated story's four layers measure
    themselves against is the same height in all of them.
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
            background: paint ? ribbonColors[i % ribbonColors.length] : "transparent",
          }}
        />
      ))}
    </div>
  );

  const words = (
    <div
      key="words"
      style={{
        display: "flex",
        flexDirection: "column",
        // Stacked: take whatever the photo left, so the words can never print over it.
        // Full-bleed: a band as tall as its own words, held clear of the story reserve.
        ...(stacked
          ? { flexGrow: 1 }
          : { position: "absolute" as const, left: 0, bottom: floating ? reserve : 0, width }),
        ...band,
      }}
    >
      {ribbon}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          flexGrow: 1,
          padding: `${padTop}px ${bandSide}px ${bottom}px`,
        }}
      >
        {text}
      </div>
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
