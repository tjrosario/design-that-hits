/**
 * The cards the studio offers for posting, built from the catalog.
 *
 * Unlike a hand-written social calendar, every card here is a real listing, so the copy
 * can only say what the catalog already knows: the design's name, its occasion, its type,
 * how it is made and its link. Nothing is invented about a design this module has not read.
 *
 * What goes on the page is what is worth posting now: the occasions whose shopping window
 * is open, then whatever has been published recently. Both lists come from the modules the
 * storefront itself merchandises from, so the studio and the shop never disagree about
 * what is in season.
 */

import { scenePlan } from "@/lib/scene";
import { signatureOf } from "@/lib/scene-data";
import { SCENE_PLATES, platePlan } from "@/lib/scene-plate";
import { PATTERNED } from "@/lib/pattern-data";
import { etsyImageId } from "@/lib/images";
import { newArrivals } from "@/lib/arrivals";
import { captionLines, type Angle } from "@/lib/caption";
import { ctaFor } from "@/lib/cta";
import { designLine } from "@/lib/design-line";
import { musicFor } from "@/lib/music";
import {
  deriveOccasions,
  deriveProductType,
  occasionLabel,
  primaryOccasion,
  primaryTheme,
  productTypeLabel,
  themeLabel,
} from "@/lib/facets";
import { clampName } from "@/lib/pinterest";
import { relevantOccasions } from "@/lib/seasonal";
import { currentTheme } from "@/lib/season";
import { getAllListings } from "@/lib/shop";
import { shopToday, toISODate } from "@/lib/shop-time";
import { listingName, listingPath, listingSlug } from "@/lib/slug";
import { kitFor, type KitId } from "@/lib/story-kit";
import { paletteIdFor, type PaletteId } from "@/lib/story-palette";
import type { Listing } from "@/types/etsy";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://designthathits.com";

export const STORY_FORMATS = {
  square: { width: 1080, height: 1080, label: "square (feed)" },
  story: { width: 1080, height: 1920, label: "story (TikTok, Reels, Stories)" },
} as const;
export type StoryFormat = keyof typeof STORY_FORMATS;

/*
  Four layouts, all of which keep the product photo whole.

  This is the one place the design deliberately departs from the pattern it was ported
  from. That site photographs a room, so its layouts darken the photo and set type across
  it. Here the photo IS the product: a gift wrap design under a 95% scrim is a listing
  nobody can see. So the photo either keeps its own panel or takes the words straight on
  it, with nothing painted behind them and the contrast carried in a shadow.
*/
export const LAYOUTS = ["banner", "panel", "edge", "frame"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** The two that give the photo its own area, so nothing is ever drawn over the design. */
const STACKED_LAYOUTS = ["panel", "frame"] as const;
export type StackedLayout = (typeof STACKED_LAYOUTS)[number];

/** Narrows to those two, so the renderer's records keyed on them can be indexed by layout. */
export function stackedLayout(layout: Layout): layout is StackedLayout {
  return (STACKED_LAYOUTS as readonly Layout[]).includes(layout);
}

/** The layouts that set their words straight on the artwork, with no panel of their own. */
export function fullBleed(layout: Layout): boolean {
  return !stackedLayout(layout);
}

/** The separately drawn layers of an animated story, matching the video's filter inputs. */
export type Part = "wash" | "eyebrow" | "title" | "details";

/** Part of every image's version hash. Bump it whenever the drawing changes, so caches refresh. */
export const STORY_DESIGN = "s15";

export const platforms = ["tiktok", "instagram"] as const;
export type Platform = (typeof platforms)[number];

/** TikTok photo posts take a short title and a longer description; Instagram adds a link sticker. */
export interface Caption {
  title?: string;
  text: string;
  hashtags: string[];
  cta?: string;
  link?: string;
}
export const TIKTOK_TITLE_MAX = 90;

export interface StoryVersion {
  /** The small label above the name. */
  eyebrow: string;
  /** The design's name, already cut to what the panel holds. */
  title: string;
  /** One sentence about the design, empty when the description holds none worth printing. */
  lines: string[];
  layout: Layout;
  palette: KitId;
  captions: Record<Platform, Caption>;
  /**
   * The photograph this version posts.
   *
   * Per version rather than per card, which is the whole point. Every version used to
   * render `card.photo`, so a design posted three ways was the same photograph three
   * times and the feed read as one template repeated.
   */
  photo: string;
  /**
   * What this version was logged under, so a run can be checked by eye.
   *
   * A measured tonal band like `mid-even` for a photograph, or the scene type like
   * `roll-lineup` when the version is plated, where the type is known by construction.
   */
  scene: string;
  /**
   * The scene plate this version is composited onto, or null to post `photo` as shot.
   *
   * Set only where the catalog repeats itself. A photograph of the paper beats a
   * composite of it, so the seller's own shots are used while they stay distinct; a plate
   * takes over at the point where the next version would post the same look again.
   */
  plate: string | null;
}

export interface StoryCard {
  /** The listing slug, which is also the card's path segment and its file name stem. */
  id: string;
  /** The card's name in the studio UI. */
  title: string;
  /** Why this card is on the page, shown as a chip. */
  reason: string;
  /**
   * The occasion this card is presented as, or null when it has none.
   *
   * Carried rather than re-derived, because a card is chosen for one occasion and the
   * chip, the eyebrow, the caption, the palette and the tags all have to agree with that
   * choice. Deriving it again picked a different one: `deriveOccasions` returns matches
   * in rule order, so "Pink Goth Birthday Wrapping Paper", selected for the birthday
   * window, came back Halloween and captioned itself "Halloween sorted" in July.
   */
  occasion: string | null;
  /** The full-size product photo, fetched and inlined at render time. */
  photo: string;
  /**
   * Terms to paste into a sound search, so a post can carry audio that fits the design.
   *
   * On the card rather than on a version, because the audio follows the design and the
   * versions are only the same design said a different way.
   */
  music: string[];
  /**
   * The mockups the animated story cuts between, `photo` first.
   *
   * Etsy holds up to ten per listing and the catalog keeps them all, but each one here
   * is a remote fetch and a shot to encode inside the route's time budget, so the card
   * takes only the first few. A listing the CSV export missed has just `photo`, and the
   * video falls back to the single-shot animation it has always had.
   */
  photos: string[];
  versions: StoryVersion[];
}

/*
  The three occasions that are also a look.

  Christmas, Halloween and Valentine's carry colours of their own that a shopper reads
  before any word on the card, and they outrank the design's theme: a goth Christmas paper
  posted in December is a Christmas paper first.
*/
const OCCASION_KITS: Record<string, KitId> = {
  christmas: "christmas",
  halloween: "halloween",
  valentines: "valentines",
};

/*
  The occasions people shop by rather than decorate by.

  A birthday has no agreed palette the way Christmas does, so the design's own theme is
  the better guide and these are read only after it. They catch the designs no theme rule
  matches, which would otherwise wear whatever the calendar is wearing: a birthday paper
  posted in late November came out in Thanksgiving browns. Most birthday designs never
  reach here, because their tags carry a theme — the shop's are mostly gothic or glam.
*/
const PLAIN_OCCASION_KITS: Record<string, KitId> = {
  birthday: "birthday",
  graduation: "graduation",
};

/*
  Eleven of the catalog's fifteen themes, onto ten kits, since cats and dogs share one. A
  theme with no entry, and a design with no theme, wears whatever the calendar is wearing.
*/
const THEME_KIT_IDS: Record<string, KitId> = {
  gothic: "gothic",
  glam: "glam",
  retro: "retro",
  floral: "floral",
  cottagecore: "cottagecore",
  wildlife: "wildlife",
  golf: "golf",
  food: "food",
  minimalist: "minimalist",
  cats: "pets",
  dogs: "pets",
};

/**
 * The kit a card is drawn in: its occasion's, then its theme's, then today's.
 *
 * Every card used to take the third branch unless it was one of three holidays, so the
 * whole page was drawn in one accent and differed only by photo.
 */
function kitIdFor(listing: Listing, occasion: string | null, today: PaletteId): KitId {
  const dated = occasion ? OCCASION_KITS[occasion] : undefined;
  if (dated) return dated;

  const theme = primaryTheme(listing);
  const themed = theme ? THEME_KIT_IDS[theme] : undefined;
  if (themed) return themed;

  return (occasion ? PLAIN_OCCASION_KITS[occasion] : undefined) ?? today;
}

/*
  The layouts a listing cycles through, from wherever its own seed lands. Wrapping paper
  repeats, so the few lines a full-bleed layout sets over it cost the pattern nothing; a
  mockup carries one graphic exactly where those lines land.
*/
function rotationFor(listing: Listing, seed: number): readonly Layout[] {
  // Either end, so the mockup cards on a page are not all composed the same way.
  if (deriveProductType(listing) !== "wrapping-paper") {
    return seed % 2 ? ["frame", "panel"] : STACKED_LAYOUTS;
  }
  // An even start, where the full-bleed layouts sit, so version 0 can always be animated.
  const at = (seed * 2) % LAYOUTS.length;
  return [...LAYOUTS.slice(at), ...LAYOUTS.slice(0, at)];
}

/** Five per platform: the design's own first, then the shop's, capped like the feed's tags. */
const DEFAULT_TAGS: Record<Platform, string[]> = {
  tiktok: ["#giftwrap", "#wrappingpaper", "#giftideas", "#tiktokmademebuyit", "#smallbusiness"],
  instagram: ["#giftwrap", "#wrappingpaper", "#giftwrapping", "#giftideas", "#shopsmall"],
};

/** A hashtag from a label, with everything a tag cannot carry removed. */
export function toHashtag(label: string): string {
  const body = label.replace(/[^a-z0-9]+/gi, "");
  return body ? `#${body.toLowerCase()}` : "";
}

function tagsFor(listing: Listing, platform: Platform, occasion: string | null): string[] {
  const theme = primaryTheme(listing);
  const type = deriveProductType(listing);
  /* The card's own occasion only. Tagging every match put #halloween on a birthday card
     in July, which is the same contradiction the eyebrow had. */
  const own = [
    occasion ? occasionLabel(occasion) : "",
    theme ? themeLabel(theme) : "",
    type ? productTypeLabel(type) : "",
  ]
    .filter(Boolean)
    .map(toHashtag)
    .filter(Boolean);
  return [...new Set([...own, ...DEFAULT_TAGS[platform]])].slice(0, 5);
}

/** Tags the destination so studio traffic is attributable, the same way the pin link does. */
export function storyLink(listing: Listing, platform: Platform): string {
  return `${SITE_URL}${listingPath(listing)}?utm_source=${platform}&utm_medium=social&utm_campaign=studio-story`;
}

/**
 * The one line under the design's name, on the layouts that have room for it.
 *
 * Empty for a listing whose description holds no sentence that stands alone on a card.
 * The card then prints its name and its domain, which is still a complete card.
 *
 * Also empty on a full-bleed layout, where the words sit straight on the artwork. The
 * sentences `designLine` returns run 121 characters at the median and 150 at the cap, so
 * on a band they wrap to three lines of Poppins under a name that can take four. That is
 * a paragraph over the hero, and only 45% of listings yield a sentence at all, so it
 * arrived on about half the cards and left the other half composed differently. The copy
 * still reaches the reader: `panel` and `frame` print it on a canvas of its own, and the
 * caption carries a looser cut of the same sentence on every card.
 */
function detailLines(listing: Listing, layout: Layout): string[] {
  if (fullBleed(layout)) return [];
  const line = designLine(listing);
  return line ? [line] : [];
}

function eyebrowFor(listing: Listing, angle: Angle, occasion: string | null): string {
  const type = deriveProductType(listing);
  if (angle === "arrival") return "New in the shop";
  if (angle === "occasion" && occasion) return occasionLabel(occasion);
  if (type) return productTypeLabel(type);
  return "Design that hits";
}

function captionsFor(
  listing: Listing,
  angle: Angle,
  occasion: string | null
): Record<Platform, Caption> {
  /* Both platforms take the same body. What differs is the surface around it: TikTok
     wants a short title above its description, and Instagram carries the ask on a link
     sticker rather than in the text. */
  const lines = captionLines(listing, angle, occasion);
  const text = lines.join("\n");
  return {
    tiktok: {
      title: clampCaption(lines[0], TIKTOK_TITLE_MAX),
      text,
      hashtags: tagsFor(listing, "tiktok", occasion),
    },
    instagram: {
      text,
      hashtags: tagsFor(listing, "instagram", occasion),
      cta: ctaFor(listing, occasion),
      link: storyLink(listing, "instagram"),
    },
  };
}

/** Cuts to a limit on a word boundary, since a TikTok title is truncated mid-word otherwise. */
export function clampCaption(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * The instant the arrivals cutoff is measured from: the start of the shop's calendar day.
 *
 * `newArrivals` otherwise cuts at `now - 45 days` to the second, so a listing fell out of
 * the set partway through an afternoon while the page's prerendered HTML still carried
 * its image and save URLs, and every one of them 404d until the page revalidated. The
 * occasion windows and the palette are already day-granular, so this makes the whole card
 * set a function of the shop's date rather than of the clock.
 *
 * The date is read in the shop's timezone and then measured from UTC midnight. The offset
 * between those does not matter: all that is needed is one value per shop day.
 */
export function shopDayStart(now: Date): number {
  return Date.parse(`${toISODate(shopToday(now))}T00:00:00Z`);
}

/** A stable number from a string, so a card's looks are the same on every render. */
function seed(text: string): number {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return hash;
}

const ANGLES: Angle[] = ["design", "occasion", "arrival"];

function versionsFor(
  listing: Listing,
  fresh: boolean,
  today: PaletteId,
  occasion: string | null,
  photos: string[]
): StoryVersion[] {
  const start = seed(listingSlug(listing));
  // A design for a holiday the kits know is drawn in that holiday's colors whatever the
  // calendar says, so a Christmas card never goes out wearing the fall accent.
  const palette = kitIdFor(listing, occasion, today);

  /*
    An angle only appears when it is true of this listing. Without the occasion guard a
    design with none produced two byte-identical versions, because the occasion angle
    fell through to the same eyebrow and the same caption as the design angle.
  */
  const angles = ANGLES.filter(
    (a) => (a !== "arrival" || fresh) && (a !== "occasion" || Boolean(occasion))
  );

  const rotation = rotationFor(listing, start);
  /* One photograph per version, ordered so neighboring posts of the same design do not
     look alike. The hero keeps version 0, because that is the frame most likely to read
     as the product inside the first second. */
  const scenes = scenePlan(photos, angles.length, signatureOf);

  /*
    Plates in rotation order, offset per listing so neighboring designs do not open on the
    same scene type. Only the versions that need one consume from this, so the count is
    what the catalog failed to cover rather than one a version.

    A design with no pattern swatch gets none at all: there would be nothing to paint the
    plate's surfaces with, and the alternative of cropping a mockup photograph brings that
    photograph's props and lighting into every repeat.
  */
  const plates = PATTERNED.has(listingSlug(listing))
    ? platePlan(angles.length, SCENE_PLATES[start % SCENE_PLATES.length])
    : [];
  const posted = new Set<string>();
  let used = 0;

  return angles.map((angle, i) => {
    /*
      A repeat is the case a plate exists for. `scenePlan` falls back to catalog order once
      it runs out of distinct measured frames, so a listing shot in two settings gives its
      third version a look one of the first two already posted.
    */
    const scene = scenes[i]?.scene ?? "unmeasured";
    const repeats = i > 0 && posted.has(scene);
    posted.add(scene);
    const plate = repeats ? (plates[used++] ?? null) : null;

    const layout = rotation[i % rotation.length];

    return {
      eyebrow: eyebrowFor(listing, angle, occasion),
      title: clampName(listingName(listing)),
      lines: detailLines(listing, layout),
      layout,
      palette,
      captions: captionsFor(listing, angle, occasion),
      photo: scenes[i]?.photo ?? photos[0],
      scene: plate ? plate.type : scene,
      plate: plate?.id ?? null,
    };
  });
}

/**
 * How many recent arrivals ride along behind the in-season designs.
 *
 * A bound on the tail only. Everything the open occasions hold is offered, because a
 * design nobody can reach is a design that does not get posted: the shop has 249
 * Christmas designs and a shortlist of twelve left 237 of them with no card at all
 * through the one month they sell in. Arrivals have no such deadline, so they stay a
 * sample: `newArrivals` already cuts at 45 days, and this keeps a week where the sync
 * lands a hundred listings from burying the occasion that is about to close.
 */
export const MAX_ARRIVALS = 12;

/** How many cards a page of the grid holds, matching the storefront's own page size. */
export const STORY_PAGE_SIZE = 24;

/**
 * How many mockups an animated story cuts between.
 *
 * Etsy allows ten mockups per listing, so this holds all of them for all but three
 * listings, which carry a primary photo outside that ten and lose their last mockup. The
 * number is a bound rather than a choice: it caps the inputs one ffmpeg call is handed.
 */
export const MAX_SHOTS = 10;

/**
 * The cards worth posting now: every in-season design, then recent arrivals.
 *
 * Occasion designs lead because their window closes, and all of them are here rather
 * than a sample: the studio is where a post is built from, so a design the page never
 * offers cannot be posted at all. Arrivals keep until they stop being new, so they are
 * capped at `MAX_ARRIVALS`. A listing that is both appears once, as an occasion card,
 * with the arrival angle still among its versions, and it does not spend an arrival slot.
 */
let built: { day: number; cards: Promise<StoryCard[]> } | null = null;

/**
 * The cards for a shop day, built once and shared by the page and both media routes.
 *
 * Those routes rebuild the whole set on every request and then look one card up in it,
 * which was cheap at two dozen cards and is not at three hundred: one page of lazy
 * previews fires two dozen requests that each spent 300ms building captions before they
 * had fetched a photo. Safe to hold, because the set is already a pure function of the
 * shop's date, which `storyCards across a shop day` pins, and it reads a bundled catalog
 * that cannot change inside a running process.
 */
export function storyCards(now: Date = new Date()): Promise<StoryCard[]> {
  const day = shopDayStart(now);
  if (built?.day === day) return built.cards;

  const cards = buildStoryCards(now).catch((error: unknown) => {
    // Never kept: one failed build would otherwise serve its error for the rest of the day.
    if (built?.day === day) built = null;
    throw error;
  });
  built = { day, cards };
  return cards;
}

async function buildStoryCards(now: Date): Promise<StoryCard[]> {
  const [listings, arrivals] = await Promise.all([
    getAllListings(),
    newArrivals(shopDayStart(now)),
  ]);
  const today = paletteIdFor(currentTheme(now));
  const fresh = new Set(arrivals.map((l) => l.id));

  const open = relevantOccasions(now);
  const seasonal = open.flatMap((slug) =>
    listings
      .filter((l) => l.image && deriveOccasions(l).includes(slug))
      // Newest first, so a card list refreshes as the catalog grows rather than freezing.
      .sort((a, b) => b.createdAt - a.createdAt)
      // The slug that selected it, so the chip and the copy cannot disagree.
      .map((listing) => ({ listing, reason: `In season · ${occasionLabel(slug)}`, occasion: slug }))
  );

  const recent = arrivals
    .filter((l) => l.image)
    // Nothing selected these for an occasion, so the listing's own leading one is used.
    .map((listing) => ({ listing, reason: "New arrival", occasion: primaryOccasion(listing) }));

  const picked = new Map<string, { listing: Listing; reason: string; occasion: string | null }>();
  for (const entry of seasonal) {
    const id = listingSlug(entry.listing);
    if (!picked.has(id)) picked.set(id, entry);
  }

  /* Counted after the de-duplication, not before: an arrival already on the page as an
     occasion card would otherwise spend one of these slots without adding a design. */
  let tail = 0;
  for (const entry of recent) {
    if (tail >= MAX_ARRIVALS) break;
    const id = listingSlug(entry.listing);
    if (picked.has(id)) continue;
    picked.set(id, entry);
    tail++;
  }

  return [...picked.values()].map(({ listing, reason, occasion }) => {
    // The still draws the first shot, so the two cannot disagree about which photo it is.
    const photos = shotsFor(listing);
    return {
      id: listingSlug(listing),
      title: listingName(listing),
      reason,
      occasion,
      photo: photos[0],
      photos,
      music: musicFor(listing, occasion),
      versions: versionsFor(listing, fresh.has(listing.id), today, occasion, photos),
    };
  });
}

/**
 * The mockups this card animates, led by the one the still uses.
 *
 * De-duplicated by Etsy's own image id rather than by URL, because the same photo
 * reaches the catalogue by two routes at two sizes: the feed gives the primary photo as
 * `il_570xN` and the mockup export gives it as `il_fullxfull`. Comparing strings let
 * that pair through, which showed one photo twice in a clip and spent a slot that a real
 * mockup wanted. Where both sizes arrive, the larger one wins: these render at 1080 wide.
 */
function shotsFor(listing: Listing): string[] {
  const shots = new Map<string, string>();
  for (const url of [listing.image!.url, ...(listing.images ?? [])]) {
    const key = etsyImageId(url) ?? url;
    const held = shots.get(key);
    if (!held || (isThumbnail(held) && !isThumbnail(url))) shots.set(key, url);
  }
  return [...shots.values()].slice(0, MAX_SHOTS);
}

/** Etsy's listing-card size, far too small to fill a 1080-wide frame. */
function isThumbnail(url: string): boolean {
  return url.includes("il_570xN");
}

/**
 * A version's shots, led by the photograph that version posts.
 *
 * The clip cuts between all of a design's mockups whichever version it is, so without
 * this every version opened on the same hero frame and three posts of one design shared
 * an opening second. Rotated rather than filtered, so the clip keeps its full shot count
 * and only the order moves.
 */
export function shotsForVersion(card: StoryCard, version: number): string[] {
  const lead = card.versions[version]?.photo;
  const at = lead ? card.photos.indexOf(lead) : -1;
  if (at <= 0) return card.photos;
  return [...card.photos.slice(at), ...card.photos.slice(0, at)];
}

/**
 * Short content hash for one version's image URL.
 *
 * The route renders only the hash the page generated, so a stale tab cannot force a
 * render of a card that has since changed, and a made-up query cannot fill the CDN with
 * one-off variants that each cost a remote photo fetch and a megabyte of PNG.
 */
export function storyVersion(card: StoryCard, version: number, format: StoryFormat): string {
  const v = card.versions[version];
  if (!v) return "";
  const text = [
    v.eyebrow,
    v.title,
    ...v.lines,
    /* The version's own photograph, not the card's. Each version now posts a different
       frame, so hashing the card's would give two versions one URL and serve whichever
       rendered first from a year-long immutable cache. */
    v.photo,
    /* The frame is the plate plus the photograph composited onto it, so a version that
       changes plates is a different image behind the same year-long immutable cache. */
    v.plate ?? "as-shot",
    v.palette,
    /* Both, not just the accent: the canvas is most of the card's pixels now, and a
       canvas-only edit would otherwise serve from a year-long immutable cache. */
    kitFor(v.palette).brand,
    kitFor(v.palette).canvas,
    v.layout,
    STORY_DESIGN,
    format,
  ].join("|");
  return seed(text).toString(36);
}

/**
 * Whether a version's layout leaves the photo filling the frame.
 *
 * Only those animate: `panel` and `frame` give the photo part of the canvas and the rest
 * to the page, which ffmpeg cannot reproduce without a second copy of the geometry.
 *
 * Deliberately here rather than beside the encoder. The page needs to know which versions
 * offer a video, and importing that from the ffmpeg module traced its 68 MB binary into
 * the page's own bundle.
 */
export function animatable(card: StoryCard, version: number): boolean {
  const v = card.versions[version];
  /* A plated version is a still only. The video route animates `shotsForVersion`, which
     is the design's Etsy photographs, so offering both would post the composited scene as
     the PNG and the original mockups as the MP4 for one and the same version. */
  if (!v || v.plate) return false;
  return v.layout === "banner" || v.layout === "edge";
}

/** Bumped whenever the motion changes, so a cached video re-renders. */
export const ANIMATION = "a4";

/**
 * The video's version: the still story's hash, the animation's own, and the shots.
 *
 * The still draws only `photo`, so the extra mockups are hashed here rather than in
 * `storyVersion`, which would churn every cached PNG for a change they cannot show.
 */
export function videoVersion(card: StoryCard, version: number): string {
  // The version's own order, since the clip now opens on the frame that version posts.
  const shots = seed(shotsForVersion(card, version).join("|")).toString(36);
  return `${storyVersion(card, version, "story")}${ANIMATION}${shots}`;
}
