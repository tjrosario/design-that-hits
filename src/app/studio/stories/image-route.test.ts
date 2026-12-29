import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/studio/stories/image/route";
import { fullSizeImageUrl } from "@/lib/images";
import { storyCards, storyVersion } from "@/lib/story";

/* A real 1x1 PNG, so the render path runs without reaching Etsy from CI. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const DECEMBER = new Date("2026-12-10T12:00:00Z");

afterEach(() => vi.unstubAllGlobals());

/**
 * Which photograph the still route actually fetches.
 *
 * The card model is well covered, but the line that makes any of it visible is the route's
 * own: reading `card.photo` there instead of `card.versions[n].photo` renders the hero for
 * every version while the URL still carries the version's hash, so the route would promise
 * one frame and serve another under a year-long immutable cache. Nothing else in the suite
 * touches it, so that revert was silent.
 *
 * The fetched URL is asserted rather than the rendered bytes, because a stub serves the
 * same pixel to every version and two renders of it would differ only by their text.
 */
describe("the still route's photograph", () => {
  it("fetches the frame its own version posts, not the card's hero", async () => {
    const cards = await storyCards(DECEMBER);
    const card = cards.find((c) => c.photos.length > 2 && c.versions.length > 1);
    expect(card, "no card with several versions and several shots to test with").toBeDefined();

    /* Only the photo fetches are stubbed. The renderer loads its own WebAssembly through
       the same global, and handing that a PNG is what aborts it with "expected magic word
       00 61 73 6d, found 89 50 4e 47". */
    const asked: string[] = [];
    const realFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (!href.includes("etsystatic.com")) return realFetch(input as RequestInfo, init);
        asked.push(href);
        return new Response(PIXEL, { status: 200, headers: { "content-type": "image/png" } });
      }),
    );

    for (let n = 0; n < card!.versions.length; n++) {
      const v = storyVersion(card!, n, "story");
      const url = `https://designthathits.com/studio/stories/image?id=${card!.id}&n=${n + 1}&format=story&v=${v}`;
      const response = await GET(new Request(url));
      expect(response.status, `version ${n} did not render`).toBe(200);
    }

    expect(asked).toEqual(card!.versions.map((version) => fullSizeImageUrl(version.photo)));
    // And they are genuinely different frames, so the assertion above is not vacuous.
    expect(new Set(asked).size).toBe(card!.versions.length);
  }, 60000);
});
