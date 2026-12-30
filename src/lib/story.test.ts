import { describe, expect, it } from "vitest";
import { PATTERNED } from "@/lib/pattern-data";
import { NEW_ARRIVALS_DAYS, newArrivals } from "@/lib/arrivals";
import { captionLine } from "@/lib/caption";
import { deriveOccasions, deriveProductType, occasionLabel, primaryTheme } from "@/lib/facets";
import { getAllListings } from "@/lib/shop";
import { shopToday, toISODate } from "@/lib/shop-time";
import { designLine } from "@/lib/design-line";
import { listingName, listingSlug } from "@/lib/slug";
import {
  LAYOUTS,
  MAX_ARRIVALS,
  MAX_SHOTS,
  STORY_FORMATS,
  fullBleed,
  TIKTOK_TITLE_MAX,
  clampCaption,
  platforms,
  storyCards,
  storyVersion,
  toHashtag,
  animatable,
  shopDayStart,
  videoVersion,
  shotsForVersion,
} from "@/lib/story";
import { relevantOccasions } from "@/lib/seasonal";
import { currentTheme } from "@/lib/season";
import { paletteIdFor } from "@/lib/story-palette";

/* Mid-December: Christmas is in season, so the catalog has plenty to build cards from. */
const DECEMBER = new Date("2026-12-10T12:00:00Z");
/* Mid-July: no dated window is open, so `relevantOccasions` falls back to birthday. That
   fallback covers about 141 days a year and is where the occasion bugs showed up. */
const JULY = new Date("2026-07-14T12:00:00Z");
/* Late November: the window whose card set carries apparel, which is where the layouts
   that cover a design and the golf kit both show up. Also the one month where the catalog
   holds more than `MAX_ARRIVALS` listings inside the 45-day arrivals window, 21 of them. */
const NOVEMBER = new Date("2026-11-24T12:00:00Z");
/* Mid-September: 45 days after the bulk import, so every listing in the catalog reads as
   an arrival while Halloween is the only open window. The one date where the arrivals
   bound is reached, and the shape it exists for: a sync landing hundreds at once. */
const SEPTEMBER = new Date("2026-09-15T12:00:00Z");
/* Mid-May: the graduation window, and the only one whose card set reaches a minimalist
   design. Graduation is read after the theme, so the theme's own kit is what shows. */
const GRADUATION = new Date("2026-05-05T12:00:00Z");

/** The occasions that outrank the design's theme, so a kit test has to skip them. */
const OUTRANKING = ["christmas", "halloween", "valentines"];

describe("toHashtag", () => {
  it("drops everything a tag cannot carry", () => {
    expect(toHashtag("Valentine's Day")).toBe("#valentinesday");
    expect(toHashtag("Coastal & Nautical")).toBe("#coastalnautical");
    expect(toHashtag("Wrapping Paper")).toBe("#wrappingpaper");
  });

  it("returns an empty string rather than a bare hash", () => {
    expect(toHashtag("&")).toBe("");
    expect(toHashtag("")).toBe("");
  });
});

describe("clampCaption", () => {
  it("leaves anything inside the limit alone", () => {
    expect(clampCaption("Short enough", 40)).toBe("Short enough");
  });

  it("cuts on a word boundary, not mid-word", () => {
    const full = "Beach Christmas Wrapping Paper for the holidays";
    const cut = clampCaption(full, 24);
    expect(cut.length).toBeLessThanOrEqual(24);
    expect(cut.endsWith("…")).toBe(true);
    // The kept text is a prefix of the original, and the original breaks right after it.
    const kept = cut.slice(0, -1);
    expect(full.startsWith(kept)).toBe(true);
    expect(full[kept.length]).toBe(" ");
  });
});

describe("storyCards", () => {
  /*
    The whole in-season set, which is the point of the page: a design the studio never
    offers cannot be posted from it, and a shortlist of twelve left 237 of December's 249
    Christmas designs with no card at all through the one month they sell in.
  */
  it("offers every in-season design, not a sample of them", async () => {
    const listings = await getAllListings();
    const cards = await storyCards(DECEMBER);
    const ids = new Set(cards.map((c) => c.id));

    expect(cards.length).toBeGreaterThan(0);
    for (const slug of relevantOccasions(DECEMBER)) {
      const season = listings.filter((l) => l.image && deriveOccasions(l).includes(slug));
      // A rule that stopped matching would otherwise make this pass on an empty set.
      expect(season.length, `the catalog holds nothing for ${slug}`).toBeGreaterThan(20);
      for (const listing of season) {
        const id = listingSlug(listing);
        expect(ids.has(id), `${slug}: ${id} has no card`).toBe(true);
      }
    }
  });

  /** The designs a date offers that nothing in season already does, newest first. */
  const arrivalsBehind = async (when: Date) => {
    const cards = await storyCards(when);
    const season = new Set(cards.filter((c) => c.reason !== "New arrival").map((c) => c.id));
    return {
      tail: cards.filter((c) => c.reason === "New arrival").map((c) => c.id),
      available: (await newArrivals(shopDayStart(when))).map(listingSlug),
      season,
    };
  };

  /* Arrivals stay a sample, so a sync that lands hundreds at once cannot bury the occasion
     that is about to close. The newest of them, since `newArrivals` sorts newest first. */
  it("bounds the arrivals riding behind the season", async () => {
    const { tail, available, season } = await arrivalsBehind(SEPTEMBER);

    expect(available.length, "nothing new, so the bound is unchecked").toBeGreaterThan(MAX_ARRIVALS);
    expect(tail).toHaveLength(MAX_ARRIVALS);
    expect(tail).toEqual(available.filter((id) => !season.has(id)).slice(0, MAX_ARRIVALS));
  });

  /* The bound counts what the arrivals add, not what they repeat. Taking the newest twelve
     and then dropping the ones already in season spends slots on designs the page is
     showing anyway: in November thirteen of the twenty-one arrivals are Christmas designs. */
  it("counts the arrivals it adds, not the ones already in season", async () => {
    const { tail, available, season } = await arrivalsBehind(NOVEMBER);
    const adds = available.filter((id) => !season.has(id));

    expect(available.length, "no arrival is already in season, so nothing is checked").toBeGreaterThan(adds.length);
    /* Bounded here too, rather than asserting the whole of `adds`: `since` has no upper
       bound, so every listing the sync adds from now on reads as an arrival at this fixed
       date, and a handful of non-Christmas ones would otherwise break this on a catalog
       sync nobody reviewed. Slicing first still gives a different answer, which is the
       discrimination this test is for. */
    expect(tail).toEqual(adds.slice(0, MAX_ARRIVALS));
  });

  /*
    One build a shop day. Both media routes rebuild the whole set on every request and
    then look one card up in it, which at three hundred cards is 370ms of captions spent
    before the request has fetched a photo. Asserted by identity rather than by a clock,
    which would be a flake waiting to happen.
  */
  it("builds a shop day's cards once and hands the same set back", async () => {
    const morning = await storyCards(new Date("2026-12-09T12:00:00Z"));
    const evening = await storyCards(new Date("2026-12-09T23:30:00Z"));
    expect(evening, "the same shop day was built twice").toBe(morning);

    const tomorrow = await storyCards(new Date("2026-12-10T12:00:00Z"));
    expect(tomorrow, "a new shop day served yesterday's cards").not.toBe(morning);
  });

  it("shows each design once, however many lists it qualifies for", async () => {
    const cards = await storyCards(DECEMBER);
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
  });

  it("leads with what is in season, because that window closes", async () => {
    const cards = await storyCards(DECEMBER);
    expect(cards[0].reason).toMatch(/^In season/);
  });

  it("only offers designs that have a photo to build on", async () => {
    const cards = await storyCards(DECEMBER);
    for (const card of cards) expect(card.photo).toBeTruthy();
  });

  /*
    A pattern card's rotation starts at an even index, so version 0 lands on a full-bleed
    layout and the card can be animated. Reordering LAYOUTS silently breaks that.
  */
  it("puts the full-bleed layouts at the even indices", () => {
    expect(LAYOUTS).toEqual(["banner", "panel", "edge", "frame"]);
  });

  /* Only a pattern card takes a full-bleed layout, so only a pattern card can be animated.
     Asserted both ways, since a rule that lets everything through proves nothing. */
  it("offers an animated first version to the pattern cards and no others", async () => {
    const bySlug = new Map((await getAllListings()).map((l) => [listingSlug(l), l]));
    let mockups = 0;
    for (const when of [DECEMBER, JULY, NOVEMBER]) {
      for (const card of await storyCards(when)) {
        const paper = deriveProductType(bySlug.get(card.id)!) === "wrapping-paper";
        if (!paper) mockups++;
        expect(animatable(card, 0), card.id).toBe(paper);
      }
    }
    // Without a mockup to refuse, this says only what the rule it replaced already said.
    expect(mockups, "no mockup in any card set to check").toBeGreaterThan(0);
  });

  /*
    A mockup shows one graphic in the middle of a shirt or a mug, which is where both
    full-bleed bands land: a golf shirt went out with its own lettering under the headline.
  */
  it("never lays a band over a design that is not a repeating pattern", async () => {
    const bySlug = new Map((await getAllListings()).map((l) => [listingSlug(l), l]));
    const cards = await storyCards(NOVEMBER);
    const mockups = cards.filter((c) => deriveProductType(bySlug.get(c.id)!) !== "wrapping-paper");
    expect(mockups.length, "no mockup in the card set to check").toBeGreaterThan(0);
    for (const card of mockups) {
      // Named, not compared against the constant the code reads: that holds whatever it holds.
      for (const v of card.versions) expect(["panel", "frame"], card.id).toContain(v.layout);
    }

    /* The seed still picks which of the two a mockup opens on, so a page of shirts is not
       a page of one composition repeated. */
    const opens = new Set(mockups.map((c) => c.versions[0].layout));
    expect(opens.size, "every mockup card opens on the same layout").toBeGreaterThan(1);
  });

  /*
    The whole page used to be drawn in one kit. Only three occasions had a palette and
    every other card fell through to the calendar's, so in late November a golf shirt, a
    wedding paper and a goth birthday were the same card in the same orange.
  */
  it("draws the page in more than one kit", async () => {
    for (const when of [DECEMBER, JULY]) {
      const cards = await storyCards(when);
      const kits = new Set(cards.flatMap((c) => c.versions.map((v) => v.palette)));
      expect(kits.size, when.toISOString().slice(0, 10)).toBeGreaterThan(1);
    }
  });

  /* A design for a dated holiday wears that holiday whatever its theme is, because that
     is what a shopper is looking for. A goth Christmas paper is a Christmas paper. */
  it("lets a dated occasion outrank the design's theme", async () => {
    for (const when of [DECEMBER, JULY]) {
      for (const card of await storyCards(when)) {
        if (!card.id.includes("christmas")) continue;
        for (const v of card.versions) expect(v.palette, card.id).toBe("christmas");
      }
    }
  });

  /*
    Golf, food and minimalist designs each wear their own kit, named for the theme. All
    three are reached here. `wildlife` is mapped but unlisted: no card set in the year
    reaches it, because every woodland design is Christmas or is never selected.
  */
  it("draws a golf, food or minimalist design in that theme's kit", async () => {
    const bySlug = new Map((await getAllListings()).map((l) => [listingSlug(l), l]));
    const wanted = ["golf", "food", "minimalist"];
    const seen = new Set<string>();
    for (const when of [NOVEMBER, JULY, GRADUATION]) {
      for (const card of await storyCards(when)) {
        if (card.occasion && OUTRANKING.includes(card.occasion)) continue;
        const theme = primaryTheme(bySlug.get(card.id)!) ?? "";
        if (!wanted.includes(theme)) continue;
        seen.add(theme);
        for (const v of card.versions) expect(v.palette, card.id).toBe(theme);
      }
    }
    expect([...seen].sort(), "a theme no card set reaches is a theme nothing checks").toEqual(
      [...wanted].sort()
    );
  });

  /* Birthday is read only after the theme, so the shop's goth and glam birthday papers
     keep their own look instead of all sharing one party palette. */
  it("lets a theme outrank an undated occasion", async () => {
    const cards = await storyCards(JULY);
    const goth = cards.filter((c) => c.id.includes("goth") && !c.id.includes("christmas"));
    for (const card of goth) {
      for (const v of card.versions) expect(v.palette, card.id).toBe("gothic");
    }
  });

  it("never repeats a version, since posting both would post the same caption twice", async () => {
    for (const when of [DECEMBER, JULY]) {
      const cards = await storyCards(when);
      for (const card of cards) {
        const said = card.versions.map((v) => `${v.eyebrow}|${v.captions.tiktok.text}`);
        expect(new Set(said).size, `${card.id} repeats itself`).toBe(said.length);
      }
    }
  });

  /*
    Product type labels are plural categories, not materials: "T-Shirts & Apparel",
    "Digital Downloads". Saying a design is printed on one produced "Golf Shirt, printed
    on t-shirts & apparel" and told shoppers a digital download ships from the US.
  */
  it("never says a design is printed on a product category", async () => {
    for (const when of [DECEMBER, JULY]) {
      const cards = await storyCards(when);
      for (const card of cards) {
        for (const version of card.versions) {
          expect(version.captions.tiktok.text).not.toMatch(/printed on .*&/i);
          expect(version.captions.tiktok.text).not.toMatch(/printed on digital/i);
        }
      }
    }
  });

  /*
    Every caption used to close on how the design was made, which meant every post the
    shop has ever written ended with the same sentence. It is true and it is useless: it
    reads identically under 418 different designs and says nothing about any of them.
  */
  it("makes no fulfilment claim in a caption, on either platform", async () => {
    for (const when of [DECEMBER, JULY]) {
      const cards = await storyCards(when);
      for (const card of cards) {
        for (const version of card.versions) {
          for (const platform of platforms) {
            const { title, text } = version.captions[platform];
            expect(`${title ?? ""} ${text}`, card.id).not.toMatch(
              /printed on demand|shipped from|ships? from|instant digital download/i
            );
          }
        }
      }
    }
  });

  it("says something about the design itself, taken from its own description", async () => {
    const listings = await getAllListings();
    for (const when of [DECEMBER, JULY]) {
      const cards = await storyCards(when);
      for (const card of cards) {
        const listing = listings.find((l) => listingSlug(l) === card.id)!;
        const line = captionLine(listing);
        for (const version of card.versions) {
          // Only when the description holds one. A caption is shorter, never invented.
          if (line) expect(version.captions.tiktok.text, card.id).toContain(line);
          // No usable sentence leaves the opener and the ask, and no empty line between.
          else expect(version.captions.tiktok.text.split("\n"), card.id).toHaveLength(2);
        }
      }
    }
  });

  it("opens every caption with an emoji, so a post is never a bare product name", async () => {
    for (const when of [DECEMBER, JULY]) {
      const cards = await storyCards(when);
      for (const card of cards) {
        for (const version of card.versions) {
          for (const platform of platforms) {
            const { title, text } = version.captions[platform];
            expect(text, card.id).toMatch(/^\p{Extended_Pictographic}/u);
            if (title) expect(title, card.id).toMatch(/^\p{Extended_Pictographic}/u);
          }
        }
      }
    }
  });

  /*
    The occasion a card is presented as has to be the one it was selected for.
    `deriveOccasions` returns matches in rule order, so re-deriving picked Halloween for
    birthday listings and captioned them "Halloween sorted" in July.
  */
  it("says the same occasion in the chip, the eyebrow and the tags", async () => {
    for (const when of [DECEMBER, JULY]) {
      const cards = await storyCards(when);
      for (const card of cards.filter((c) => c.reason.startsWith("In season"))) {
        expect(card.reason).toBe(`In season · ${occasionLabel(card.occasion!)}`);
        const occasionVersion = card.versions.find(
          (v) => v.eyebrow === occasionLabel(card.occasion!)
        );
        expect(occasionVersion, `${card.id} has no version for its own occasion`).toBeTruthy();
        expect(occasionVersion!.captions.tiktok.text).toContain(
          `${occasionLabel(card.occasion!)} sorted.`
        );
        for (const version of card.versions) {
          expect(version.captions.tiktok.hashtags).toContain(toHashtag(occasionLabel(card.occasion!)));
        }
      }
    }
  });

  it("names no occasion at all rather than guessing one", async () => {
    const cards = await storyCards(JULY);
    for (const card of cards.filter((c) => c.occasion === null)) {
      for (const version of card.versions) {
        expect(version.captions.tiktok.text).not.toMatch(/sorted\./);
      }
    }
  });

  it("keeps every TikTok title inside the limit", async () => {
    const cards = await storyCards(DECEMBER);
    for (const card of cards) {
      for (const version of card.versions) {
        expect(version.captions.tiktok.title!.length).toBeLessThanOrEqual(TIKTOK_TITLE_MAX);
      }
    }
  });

  it("gives each platform five tags and Instagram a link to the design", async () => {
    const cards = await storyCards(DECEMBER);
    for (const card of cards) {
      for (const version of card.versions) {
        for (const platform of platforms) {
          const tags = version.captions[platform].hashtags;
          expect(tags).toHaveLength(5);
          expect(new Set(tags).size).toBe(5);
        }
        expect(version.captions.instagram.link).toContain(`utm_source=instagram`);
        expect(version.captions.instagram.link).toContain(card.id);
      }
    }
  });

  it("gives every card shots to animate, led by the photo the still uses", async () => {
    const cards = await storyCards(DECEMBER);
    for (const card of cards) {
      expect(card.photos.length, card.id).toBeGreaterThan(0);
      expect(card.photos.length, card.id).toBeLessThanOrEqual(MAX_SHOTS);
      // The video's first shot has to be the image the card already shows.
      expect(card.photos[0]).toBe(card.photo);
      // A repeated URL would read as a stall in the middle of the clip.
      expect(new Set(card.photos).size).toBe(card.photos.length);
    }
  });

  /** A photo's own id in an Etsy URL, which is the same across its sizes. */
  const photoId = (url: string) => /il_[a-z0-9]+x[a-z0-9]+\.(\d+)/i.exec(url)?.[1] ?? url;

  /* Every mockup, in the listing's own order, up to the cap. Three listings in the catalog
     hold eleven distinct photos, a primary plus ten mockups, and the eleventh is dropped. */
  it("animates every mockup the listing has, up to the cap", async () => {
    const listings = await getAllListings();
    const cards = await storyCards(DECEMBER);
    let fullSets = 0;
    for (const card of cards) {
      const listing = listings.find((l) => listingSlug(l) === card.id);
      expect(listing, `no listing behind ${card.id}`).toBeTruthy();
      // Every distinct photo the listing holds, counted by id so two sizes count once.
      const available = [
        ...new Set([listing!.image!.url, ...(listing!.images ?? [])].map(photoId)),
      ];
      expect(card.photos.map(photoId), card.id).toEqual(available.slice(0, MAX_SHOTS));
      if (card.photos.length >= 8) fullSets++;
    }
    /* The comparison above follows the constant, so it holds for any value of it. Ten is
       Etsy's own limit on a listing's photos, which is what makes it the right one. */
    expect(MAX_SHOTS).toBe(10);
    // Most of the catalogue carries a full set, so a capped slice would show up here.
    expect(fullSets).toBeGreaterThan(cards.length / 2);
  });

  it("never animates one photo twice, even when two sizes of it arrive", async () => {
    /*
      The feed gives the primary photo as `il_570xN` and the mockup export gives the same
      photo as `il_fullxfull`. Compared as strings they look like two mockups.
    */
    const cards = await storyCards(DECEMBER);
    for (const card of cards) {
      const ids = card.photos.map(photoId);
      expect(new Set(ids).size, `${card.id}: ${card.photos.join(" ")}`).toBe(ids.length);
    }
  });

  it("leads with the largest copy the catalogue holds, not a listing-card thumbnail", async () => {
    /*
      570px cannot fill a 1080-wide frame without being upscaled. The feed hands over the
      primary photo at that size, and the mockup export hands over the same photo whole,
      so wherever both have arrived the card has to take the whole one. A listing synced
      before its next mockup export has only the small copy, and keeps it.
    */
    const listings = await getAllListings();
    const cards = await storyCards(DECEMBER);
    for (const card of cards) {
      if (!card.photo.includes("il_570xN")) continue;
      const listing = listings.find((l) => listingSlug(l) === card.id);
      const larger = (listing!.images ?? []).filter(
        (url) => photoId(url) === photoId(card.photo) && !url.includes("il_570xN")
      );
      expect(larger, `${card.id} kept a thumbnail it could replace`).toHaveLength(0);
    }
  });

  it("re-renders a cached video when a card's mockups change", async () => {
    const cards = await storyCards(DECEMBER);
    /*
      A card the catalogue holds more than one mockup for. Taking the first card instead
      made this pass by luck: a listing published since the last mockup export carries
      only its primary photo, and reversing a list of one changes nothing. The catalogue
      gained exactly such a listing, and it sorts to the front in December.
    */
    const card = cards.find((c) => c.photos.length > 1);
    if (!card) throw new Error("no card on the page has more than one mockup");
    const before = videoVersion(card, 0);
    const swapped = { ...card, photos: [...card.photos].reverse() };
    expect(videoVersion(swapped, 0)).not.toBe(before);
    // The still draws only `photo`, so its own hash must not churn for the extra shots.
    expect(storyVersion(swapped, 0, "story")).toBe(storyVersion(card, 0, "story"));
  });

  it("quotes no price anywhere, since a post outlives the one it was made from", async () => {
    const cards = await storyCards(DECEMBER);
    for (const card of cards) {
      for (const version of card.versions) {
        for (const platform of platforms) {
          const { title, text } = version.captions[platform];
          expect(`${title ?? ""} ${text}`).not.toMatch(/[$£€]\s?\d|\d+\.\d\d/);
        }
      }
    }
  });

  it("names the design, with no product type doubled into the panel", async () => {
    const listings = await getAllListings();
    const cards = await storyCards(DECEMBER);
    for (const card of cards) {
      const listing = listings.find((l) => listingName(l) === card.title);
      expect(listing, `no listing behind ${card.id}`).toBeTruthy();
      for (const version of card.versions) {
        /*
          At most one line, and a listing whose description holds no usable sentence gets
          none. Never a price, because the pixels outlive it, and never the eyebrow's own
          words, which sit two lines above it.
        */
        expect(version.lines.length).toBeLessThanOrEqual(1);
        expect(version.lines).not.toContain(version.eyebrow);
        if (version.lines[0]) {
          expect(version.lines[0]).not.toMatch(/[$£€]\s?\d|\d+\.\d\d/);
        }

        // A band sets its words on the artwork, so it carries the name and nothing under it.
        if (fullBleed(version.layout)) {
          expect(
            version.lines,
            `${card.id} sets a sentence on the artwork in a ${version.layout} band`,
          ).toEqual([]);
        }
      }

      /* Per card, not per shop: a rotation that opened on two bands would leave every
         wrapping paper design with no sentence anywhere while the mockup cards, which are
         stacked throughout, kept a shop-wide count comfortably above zero. */
      if (listing && designLine(listing)) {
        expect(
          card.versions.some((v) => v.lines.length === 1),
          `${card.id} has a sentence to print and no version that prints it`,
        ).toBe(true);
      }
    }
  });
});

describe("shopDayStart", () => {
  it("gives one value per shop day, whatever the time of day", () => {
    // 05:00Z on Nov 13 is midnight in New York; 04:59Z on Nov 14 is 23:59 the same day.
    const open = shopDayStart(new Date("2026-11-13T05:00:01Z"));
    expect(shopDayStart(new Date("2026-11-13T18:30:00Z"))).toBe(open);
    expect(shopDayStart(new Date("2026-11-14T04:59:59Z"))).toBe(open);
    // One second later is the next shop day.
    expect(shopDayStart(new Date("2026-11-14T05:00:01Z"))).not.toBe(open);
  });
});

describe("storyCards across a shop day", () => {
  /*
    The whole card set has to be a function of the shop's date, not of the clock. The
    arrivals cutoff used to move by the second, so a listing left the set partway through
    an afternoon while the prerendered page still carried its image and save URLs, and
    every one of those URLs 404d until the page revalidated.

    The days tested are derived from the catalog rather than picked, because a date picked
    by hand tests nothing on a day when no listing happens to expire. These are exactly
    the days on which some listing crosses the 45-day line, so each one straddles a real
    boundary. Fourteen of them move the card set when the cutoff is not quantised.
  */
  const expiryDays = async () => {
    const listings = await getAllListings();
    const days = new Set<string>();
    for (const listing of listings) {
      const at = (listing.createdAt + NEW_ARRIVALS_DAYS * 86400) * 1000;
      days.add(toISODate(shopToday(new Date(at))));
    }
    return [...days].sort();
  };

  /** Every URL the page would hand out for a given instant. */
  const urlsAt = async (when: Date) =>
    (await storyCards(when))
      .flatMap((card) =>
        card.versions.map((_, n) => `${card.id}|${n}|${storyVersion(card, n, "story")}`)
      )
      .join(",");

  it("has days where a listing actually expires, so the sweep below means something", async () => {
    expect((await expiryDays()).length).toBeGreaterThan(0);
  });

  it("hands out the same URLs all day, every day one expires", async () => {
    for (const day of await expiryDays()) {
      // Both instants sit inside the same New York day under either UTC offset.
      const [open, close] = await Promise.all([
        urlsAt(new Date(`${day}T05:00:01Z`)),
        urlsAt(new Date(`${day}T23:59:59Z`)),
      ]);
      expect(close, `the card set moved during ${day}`).toBe(open);
    }
  }, 60_000);
});

describe("storyVersion", () => {
  it("differs per format, so a square cannot be served for a story", async () => {
    const [card] = await storyCards(DECEMBER);
    expect(storyVersion(card, 0, "square")).not.toBe(storyVersion(card, 0, "story"));
  });

  it("differs per version, so one version's URL cannot render another", async () => {
    const [card] = await storyCards(DECEMBER);
    const hashes = card.versions.map((_, n) => storyVersion(card, n, "story"));
    expect(new Set(hashes).size).toBe(hashes.length);
  });

  it("changes when the words on the card change", async () => {
    const [card] = await storyCards(DECEMBER);
    const before = storyVersion(card, 0, "story");
    const edited = {
      ...card,
      versions: card.versions.map((v, i) => (i === 0 ? { ...v, title: `${v.title} (sale)` } : v)),
    };
    expect(storyVersion(edited, 0, "story")).not.toBe(before);
  });

  it("changes when the version moves onto a scene plate, so the frame re-renders", async () => {
    const [card] = await storyCards(DECEMBER);
    const before = storyVersion(card, 0, "story");
    const plated = {
      ...card,
      versions: card.versions.map((v, i) => (i === 0 ? { ...v, plate: "roll-lineup-1" } : v)),
    };
    expect(storyVersion(plated, 0, "story")).not.toBe(before);
  });

  it("differs between two plates, so swapping the scene cannot serve the cached frame", async () => {
    const [card] = await storyCards(DECEMBER);
    const on = (plate: string) => ({
      ...card,
      versions: card.versions.map((v, i) => (i === 0 ? { ...v, plate } : v)),
    });
    expect(storyVersion(on("roll-lineup-1"), 0, "story")).not.toBe(
      storyVersion(on("shelfie-2"), 0, "story")
    );
  });

  it("changes when the version's photo changes, so a relinked design re-renders", async () => {
    const [card] = await storyCards(DECEMBER);
    const before = storyVersion(card, 0, "square");
    const relinked = {
      ...card,
      versions: card.versions.map((v, i) => (i === 0 ? { ...v, photo: `${v.photo}?v=2` } : v)),
    };
    expect(storyVersion(relinked, 0, "square")).not.toBe(before);
  });

  /*
    Versions post different photographs now, so they must hash differently on the photo
    alone. Hashing the card's photo gave every version of a design one URL, and the first
    render to land was served to all of them from a year-long immutable cache.
  */
  it("differs between two versions that share every word but their photo", async () => {
    const [card] = await storyCards(DECEMBER);
    const v0 = card.versions[0];
    const twin = {
      ...card,
      versions: [v0, { ...v0, photo: `${v0.photo}#other` }],
    };
    expect(storyVersion(twin, 1, "story")).not.toBe(storyVersion(twin, 0, "story"));
  });

  it("is empty for a version that does not exist", async () => {
    const [card] = await storyCards(DECEMBER);
    expect(storyVersion(card, 99, "story")).toBe("");
  });
});

describe("formats", () => {
  it("offers the square and the 9:16 story at the sizes the apps want", () => {
    expect(STORY_FORMATS.square).toMatchObject({ width: 1080, height: 1080 });
    expect(STORY_FORMATS.story).toMatchObject({ width: 1080, height: 1920 });
  });
});

/*
  Scenes, as the card hands them to a post.

  The feed read as one template because every version of a design rendered `card.photo`,
  so a design posted three ways was the same photograph three times. These hold the fix at
  the level a reader sees it: different frames, led by the hero, and a clip that opens on
  the frame its own version posts.
*/
describe("scenes per version", () => {
  it("posts a different photograph for each version of a design that has the shots", async () => {
    const cards = await storyCards(DECEMBER);
    const several = cards.filter((c) => c.photos.length > 1 && c.versions.length > 1);
    expect(several.length).toBeGreaterThan(50);
    for (const card of several) {
      const photos = card.versions.map((v) => v.photo);
      expect(new Set(photos).size, `${card.id} posts one photo for ${photos.length} versions`).toBe(
        photos.length,
      );
    }
  });

  it("leaves a single-shot design on its only photograph rather than failing", async () => {
    const cards = await storyCards(DECEMBER);
    for (const card of cards.filter((c) => c.photos.length === 1)) {
      for (const version of card.versions) expect(version.photo).toBe(card.photos[0]);
    }
  });

  it("keeps the hero on the first version, so the product reads at once", async () => {
    const cards = await storyCards(DECEMBER);
    for (const card of cards) expect(card.versions[0].photo).toBe(card.photos[0]);
  });

  it("logs a scene for every version, so a run can be checked by eye", async () => {
    const cards = await storyCards(DECEMBER);
    for (const card of cards) {
      for (const version of card.versions) expect(version.scene).not.toBe("");
    }
  });

  it("opens a version's clip on that version's own frame, keeping every shot", async () => {
    const cards = await storyCards(DECEMBER);
    const card = cards.find((c) => c.photos.length > 2 && c.versions.length > 1)!;
    for (let n = 0; n < card.versions.length; n++) {
      const shots = shotsForVersion(card, n);
      expect(shots[0]).toBe(card.versions[n].photo);
      expect([...shots].sort()).toEqual([...card.photos].sort());
    }
  });

  /* The clip's bytes change with its order, so two versions that open on different frames
     must not share a video URL under a year-long immutable cache. */
  it("gives two versions different video hashes when they open on different frames", async () => {
    const cards = await storyCards(DECEMBER);
    const card = cards.find((c) => c.photos.length > 2 && c.versions.length > 1)!;
    expect(videoVersion(card, 1)).not.toBe(videoVersion(card, 0));
  });
});

/*
  Plates are opt-in per design, by a swatch file in src/assets/patterns. Until one is
  committed the whole feature has to be inert: a design with no swatch has nothing to
  paint a plate's surfaces with, and posting its photographs is what it did before.
*/
describe("scene plates on story cards", () => {
  it("leaves every version unplated while no design has a pattern swatch", async () => {
    const cards = await storyCards(DECEMBER);
    const plated = cards.flatMap((c) => c.versions).filter((v) => v.plate !== null);
    expect(`${PATTERNED.size} swatches, ${plated.length} plated`).toBe(
      `${PATTERNED.size} swatches, 0 plated`
    );
  });

  it("still gives every version a real photograph to post", async () => {
    const cards = await storyCards(DECEMBER);
    for (const version of cards.flatMap((c) => c.versions)) {
      expect(version.photo).toMatch(/^https?:\/\//);
    }
  });
});

/*
  A plated version is a still only. The video route animates `shotsForVersion`, which is
  the design's Etsy photographs, so a plated version offering both would post the
  composited scene as its PNG and the original mockups as its MP4.
*/
describe("animatable, on a plated version", () => {
  it("offers no video for a version set on a plate", async () => {
    const [card] = await storyCards(DECEMBER);
    const n = card.versions.findIndex((v) => fullBleed(v.layout));
    expect(n).toBeGreaterThanOrEqual(0);
    expect(animatable(card, n)).toBe(true);

    const plated = {
      ...card,
      versions: card.versions.map((v, i) => (i === n ? { ...v, plate: "shelfie-1" } : v)),
    };
    expect(animatable(plated, n)).toBe(false);
  });
});
