/**
 * One story card as a PNG, in the square or story format.
 *
 * The URL's version hash pins the card's content, so a matching image caches for a year
 * and a stale or invented one is refused before a photo is fetched or a pixel drawn.
 * Without that, `?id=<anything>` is an unbounded family of URLs that each cost a remote
 * fetch and a megabyte of PNG, which is the same reasoning the pin-image route carries.
 */

import sharp from "sharp";

import { fullSizeImageUrl } from "@/lib/images";
import { PinPhotoError, fetchPinPhoto, type PinPhoto } from "@/lib/pin-photo";
import { compositePlate } from "@/lib/plate-composite";
import { patternArt, plateFile } from "@/lib/plate-assets";
import { scenePlate, type ScenePlate } from "@/lib/scene-plate";
import { STORY_FORMATS, storyCards, storyVersion, type StoryFormat } from "@/lib/story";
import { storyImage } from "@/lib/story-image";

// The font reads and the photo fetch both need Node.
export const runtime = "nodejs";

/*
  A full-bleed card sets its type straight on the photo and carries the contrast in a
  three-layer shadow, and every shadow is a Gaussian blur resvg rasters over a padded
  filter region. That is most of a render here, on top of a catalog read and a remote
  photo fetch, so the platform's own 10s default leaves a cold start nothing to spare.
*/
export const maxDuration = 30;

const CACHE_OK = "public, max-age=31536000, immutable";
const CACHE_FAIL = "no-store";

function fail(body: string, status: number) {
  return new Response(body, { status, headers: { "Cache-Control": CACHE_FAIL } });
}

/**
 * The design's pattern painted onto a scene plate, as bytes satori can draw.
 *
 * Both reads are local, so this costs no network: the plate ships with the build and the
 * swatch is the design's own art file. The composite runs two to three seconds at story
 * size, which the immutable cache above pays for once per card, version and plate.
 */
async function platedPhoto(plate: ScenePlate, slug: string, format: StoryFormat): Promise<PinPhoto> {
  let composite;
  try {
    const [plateBytes, artBytes] = await Promise.all([plateFile(plate), patternArt(slug)]);
    const { width, height } = STORY_FORMATS[format];
    /*
      Cropped to the format before compositing, not after. A plate is 9:16, and satori
      fits a photo taller than the canvas rather than cropping it, so a square card would
      otherwise show the scene at 607px wide with 44% of the frame left empty.
    */
    const shaped =
      width === height
        ? await sharp(plateBytes).resize(width, height, { fit: "cover" }).jpeg().toBuffer()
        : plateBytes;
    composite = await compositePlate(shaped, artBytes);
  } catch (cause) {
    // Reported as a photo failure so the route's existing 502 covers it, never a blank.
    throw new PinPhotoError(`compositing ${slug} onto ${plate.id} failed`, { cause });
  }
  const jpeg = await sharp(composite.data, {
    raw: { width: composite.width, height: composite.height, channels: 3 },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
  return {
    dataUrl: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
    width: composite.width,
    height: composite.height,
  };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = url.searchParams;

  const format = params.get("format");
  if (format !== "square" && format !== "story") return fail("Unknown format", 400);

  const n = Number(params.get("n")) - 1;
  const card = (await storyCards()).find((c) => c.id === params.get("id"));
  if (!card || !Number.isInteger(n) || !card.versions[n]) return fail("Unknown card", 404);

  const v = storyVersion(card, n, format);
  if (params.get("v") !== v) return fail("This card has changed; reload the page", 404);
  // Only the exact URL the page links to is served, so query variations cannot each force a render.
  if (url.search !== `?id=${card.id}&n=${n + 1}&format=${format}&v=${v}`) return fail("Not found", 404);

  const plate = card.versions[n].plate ? scenePlate(card.versions[n].plate!) : null;

  let photo;
  try {
    photo = plate
      ? await platedPhoto(plate, card.id, format)
      : await fetchPinPhoto(fullSizeImageUrl(card.versions[n].photo));
  } catch (error) {
    if (!(error instanceof PinPhotoError)) throw error;
    /*
      Not a 200 with a hole in it. satori renders a failed image as empty space without
      failing, and an immutable cache entry would then serve that blank for a year.
    */
    console.error(`[story-image] ${card.id}: ${error.message}`);
    return fail("Product photo unavailable", 502);
  }

  const { eyebrow, title, lines, layout, palette } = card.versions[n];
  const { width, height } = STORY_FORMATS[format as StoryFormat];
  return storyImage(
    { eyebrow, title, lines, photo },
    { width, height, palette, layout, headers: { "Cache-Control": CACHE_OK } }
  );
}
