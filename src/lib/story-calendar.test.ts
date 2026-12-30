import { describe, expect, it } from "vitest";
import { getAllListings } from "@/lib/shop";
import { listingSlug } from "@/lib/slug";
import { storyCards, type StoryCard } from "@/lib/story";
import { postingCalendar } from "@/lib/story-calendar";

/* Mid-December: Christmas is the open window, so the pool is nearly all one occasion and
   the holiday hold is doing something on every day of the month. */
const DECEMBER = new Date("2026-12-09T12:00:00Z");
/* Mid-July: no dated window is open, so `relevantOccasions` falls back to birthday and
   `holidayFor` finds nothing for most of the month. That is the unheld case. */
const JULY = new Date("2026-07-14T12:00:00Z");

const key = (p: { card: StoryCard; version: number }) => `${p.card.id}#${p.version}`;

describe("postingCalendar", () => {
  it("gives every day of the month exactly one design", async () => {
    for (const when of [DECEMBER, JULY]) {
      const days = postingCalendar(await storyCards(when), when);
      const month = Number(days[0].date.slice(5, 7));
      const last = new Date(Date.UTC(days[0].date.slice(0, 4) as unknown as number, month, 0)).getUTCDate();

      expect(days.length, days[0].date).toBe(last);
      expect(days.map((d) => Number(d.date.slice(8)))).toEqual(
        Array.from({ length: last }, (_, i) => i + 1)
      );
      for (const day of days) expect(day.card.versions[day.version], day.date).toBeDefined();
    }
  }, 60000);

  /* The whole point of the rotation: a week of posts should be a week of different
     products, not one product said three ways. */
  it("never posts the same design on back-to-back days", async () => {
    for (const when of [DECEMBER, JULY]) {
      const days = postingCalendar(await storyCards(when), when);
      for (let i = 1; i < days.length; i++) {
        expect(days[i].card.id, `${days[i - 1].date} and ${days[i].date}`).not.toBe(days[i - 1].card.id);
      }
    }
  }, 60000);

  /*
    A month of different designs. The live pool is now every in-season design, which is
    hundreds against a month of thirty-one, so the promise here is the one that scale
    makes possible: nothing comes round twice while something is still waiting. The
    reverse case, a pool smaller than the month, is pinned on a pool of a known size
    further down, where a design has to come round again and the spacing is what matters.
  */
  it("never repeats a design while the pool is longer than the month", async () => {
    for (const when of [DECEMBER, JULY]) {
      const cards = await storyCards(when);
      const days = postingCalendar(cards, when);

      expect(cards.length, "a pool shorter than the month cannot promise this").toBeGreaterThan(days.length);
      expect(new Set(days.map((d) => d.card.id)).size, "a design was posted twice").toBe(days.length);
    }
  }, 60000);

  /*
    A named holiday means the day was held to designs for it, both ways round: every marked
    day posts that holiday's design, and a day whose window has nothing to post for it is
    left unmarked rather than promising a plan that is not there.
  */
  it("names a holiday only on the days it actually planned around", async () => {
    const names: Record<string, string> = { Christmas: "christmas", Halloween: "halloween" };
    for (const when of [DECEMBER, JULY]) {
      const cards = await storyCards(when);
      const days = postingCalendar(cards, when);

      for (const day of days) {
        if (!day.holiday) continue;
        const occasion = names[day.holiday] ?? day.holiday.toLowerCase();
        expect(day.card.occasion, `${day.date} is marked ${day.holiday}`).toBe(occasion);
      }
    }

    // December has Christmas designs and a Christmas window, so it must mark some days.
    const december = postingCalendar(await storyCards(DECEMBER), DECEMBER);
    expect(december.filter((d) => d.holiday === "Christmas").length).toBeGreaterThan(0);

    /* Hanukkah's window covers part of December and the catalog has no design for it, so
       those days carry no name. Without this the marking could mean nothing at all. */
    expect(december.some((d) => d.holiday === "Hanukkah")).toBe(false);
  }, 60000);

  it("offers alternates that are neither the day's own post nor each other", async () => {
    const days = postingCalendar(await storyCards(DECEMBER), DECEMBER);
    for (const day of days) {
      const keys = day.alternates.map(key);
      expect(keys, day.date).not.toContain(key(day));
      expect(new Set(keys).size, `${day.date} repeats an alternate`).toBe(keys.length);
    }
  }, 60000);

  /*
    What a day offers instead has to be about that day. Built from the pool rather than
    from the day's own rotation, the alternates were identical on all thirty-one days: the
    first slots the month does not post are the same ones whatever day is asking, so the
    calendar reached 34 of December's 250 designs and every day proposed the same three.
  */
  it("offers each day its own alternates rather than the same three all month", async () => {
    const days = postingCalendar(await storyCards(DECEMBER), DECEMBER);
    const offered = days.map((d) => d.alternates.map(key).join(" "));

    expect(offered.filter(Boolean), "no day offered an alternate").toHaveLength(days.length);
    expect(new Set(offered).size, "a day repeated another day's alternates").toBe(days.length);
  }, 60000);

  /* Nothing a day offers names another day, because with a pool this long no design is
     posted twice. The naming itself is checked on a pool the month has to reuse. */
  it("names no other day while no design is posted twice", async () => {
    const days = postingCalendar(await storyCards(DECEMBER), DECEMBER);
    for (const day of days) {
      for (const alternate of day.alternates) {
        expect(alternate.also, `${day.date}: ${key(alternate)}`).toBeUndefined();
      }
    }
  }, 60000);

  it("opens on a day that belongs to the month, and marks exactly one as today", async () => {
    const days = postingCalendar(await storyCards(DECEMBER), DECEMBER);
    const today = days.filter((d) => d.today);

    expect(today).toHaveLength(1);
    expect(today[0].date).toBe("2026-12-09");
    // Sunday is 0, and 2026-12-09 is a Wednesday.
    expect(today[0].weekday).toBe(3);
  }, 60000);

  it("plans only from designs the pool actually holds", async () => {
    const cards = await storyCards(DECEMBER);
    const slugs = new Set((await getAllListings()).map(listingSlug));
    const days = postingCalendar(cards, DECEMBER);

    for (const day of days) {
      expect(cards, day.date).toContain(day.card);
      expect(slugs.has(day.card.id), day.date).toBe(true);
    }
  }, 60000);

  it("has nothing to plan when there is nothing to post", () => {
    expect(postingCalendar([], DECEMBER)).toEqual([]);
  });
});

/*
  A pool I control, so the rules that only run once the catalog is spent are actually run.
  Against the live catalog the pool covers the month, so the rotation, the reuse spacing
  and the month's own length never get tested: a plan that simply dealt the pool out in
  order would pass every test above.
*/
describe("postingCalendar, on a pool of a known size", () => {
  const card = (id: string, occasion: string | null, versions = 1): StoryCard => ({
    id,
    title: id,
    reason: "New arrival",
    occasion,
    photo: `${id}.jpg`,
    photos: [`${id}.jpg`],
    music: [],
    versions: Array.from({ length: versions }, (_, v) => ({
      eyebrow: `v${v}`,
      title: id,
      lines: [],
      layout: "banner" as const,
      palette: "christmas" as const,
      captions: {} as StoryCard["versions"][number]["captions"],
      photo: `${id}.jpg`,
      scene: "mid-even",
      plate: null,
    })),
  });

  const plain = (n: number) => Array.from({ length: n }, (_, i) => card(`plain-${i}`, null));

  /* Hard-coded, not recomputed with the same `Date.UTC` the code uses: a month built one
     off would otherwise pass wherever this month and the next are the same length. */
  it.each([
    ["2026-02-10", 28],
    ["2026-04-20", 30],
    ["2028-02-10", 29],
    ["2026-12-09", 31],
  ])("gives %s exactly %i days", (when, length) => {
    const days = postingCalendar(plain(4), new Date(`${when}T12:00:00Z`));
    expect(days).toHaveLength(length);
    expect(days[0].date.slice(8)).toBe("01");
    expect(days[days.length - 1].date.slice(8)).toBe(String(length));
  });

  /* The reuse rule, which only shows itself on a pool smaller than the month: a design
     waits for every other one before it comes round again. */
  it("waits out the whole pool before it uses a design again", () => {
    const pool = plain(4);
    const days = postingCalendar(pool, new Date("2026-12-09T12:00:00Z"));

    const seen = new Map<string, number>();
    for (const [i, day] of days.entries()) {
      const last = seen.get(day.card.id);
      if (last !== undefined) {
        expect(i - last, `${day.card.id} came round again after ${i - last} days`).toBeGreaterThanOrEqual(pool.length);
      }
      seen.set(day.card.id, i);
    }

    // And evenly: 31 days over 4 designs is seven or eight each, never one carrying the month.
    const used = new Map<string, number>();
    for (const day of days) used.set(day.card.id, (used.get(day.card.id) ?? 0) + 1);
    expect(used.size).toBe(pool.length);
    expect(Math.max(...used.values()) - Math.min(...used.values())).toBeLessThanOrEqual(1);
  });

  /* An alternate that some other day already posts says which day, so it is not posted
     twice by accident; one that no day posts says nothing. On a pool of four against a
     month of thirty-one, every design is posted several times, so the naming is reached.

     The NEAREST day it is posted on, which is the clash that bites. Worked out here by a
     different route than the code takes: all the days a design lands on, then the smallest
     distance. Keeping only the last, as both sides once did, agrees with itself and tells
     a reader the next clash is weeks off when it is days off. */
  it("names the nearest day an alternate is already posted on", () => {
    const days = postingCalendar(plain(4), new Date("2026-12-09T12:00:00Z"));
    const postedOn = new Map<string, number[]>();
    days.forEach((d, i) => postedOn.set(key(d), [...(postedOn.get(key(d)) ?? []), i]));

    let named = 0;
    let repeated = 0;
    for (const [i, day] of days.entries()) {
      for (const alternate of day.alternates) {
        const on = postedOn.get(key(alternate));
        const nearest = on?.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a));
        expect(alternate.also, `${day.date}: ${key(alternate)}`).toBe(
          nearest === undefined ? undefined : days[nearest].label
        );
        if (nearest !== undefined) named++;
        if ((on?.length ?? 0) > 1) repeated++;
      }
    }
    expect(named, "no alternate was another day's post, so the marking is unchecked").toBeGreaterThan(0);
    expect(repeated, "no alternate is posted on more than one day, so 'nearest' is unchecked").toBeGreaterThan(0);
  });

  /* Held and unheld days alternate through December, so the pool is consumed unevenly.
     That is the case where taking the next in line and taking the one used longest ago
     stop agreeing. */
  it("keeps holiday days on holiday designs without starving the rest", () => {
    const pool = [card("xmas-a", "christmas"), card("xmas-b", "christmas"), ...plain(3)];
    const days = postingCalendar(pool, new Date("2026-12-09T12:00:00Z"));

    const held = days.filter((d) => d.holiday === "Christmas");
    expect(held.length, "December held no day to Christmas").toBeGreaterThan(0);
    for (const day of held) expect(day.card.occasion, day.date).toBe("christmas");

    // Every design still gets used, and no design runs two days together.
    expect(new Set(days.map((d) => d.card.id)).size).toBe(pool.length);
    for (let i = 1; i < days.length; i++) {
      expect(days[i].card.id, days[i].date).not.toBe(days[i - 1].card.id);
    }
  });

  it("plans only from the cards it was handed", () => {
    const pool = [card("xmas-a", "christmas"), ...plain(3)];
    const days = postingCalendar(pool, new Date("2026-12-09T12:00:00Z"));

    for (const day of days) {
      for (const pick of [day, ...day.alternates]) {
        expect(pool, day.date).toContain(pick.card);
        expect(pick.card.versions[pick.version], `${day.date}: ${pick.card.id}`).toBeDefined();
      }
    }
  });

  /*
    The plan itself, written out. The properties above hold for several orders that are not
    this one, so they miss which slot a tie goes to: the day's place in the rotation only
    shows up as the order designs come round in. Measured from a run, not derived, so a
    change to the planner has to be meant.
  */
  it("lays a known pool out in a known order", () => {
    const pool = [card("xmas-a", "christmas"), card("xmas-b", "christmas"), ...plain(3)];
    const days = postingCalendar(pool, new Date("2026-12-09T12:00:00Z"));

    /* Christmas runs Dec 1-26 here, by its own 24-day lead and 1-day trail. Hanukkah's
       window covers Dec 5-13 and ranks above it on those days, but the pool has nothing
       for Hanukkah, so it steps aside rather than letting those days off the hold. */
    expect(days.map((d) => (d.holiday ? "X" : ".")).join("")).toBe(`${"X".repeat(26)}.....`);
    for (const day of days) {
      if (day.holiday) expect([day.date, day.holiday]).toEqual([day.date, "Christmas"]);
    }

    expect(days.map((d) => d.card.id).join(" ")).toBe(
      [
        // Dec 1-26: held, so the two Christmas designs take turns, thirteen times over.
        Array.from({ length: 13 }, () => "xmas-a xmas-b").join(" "),
        // Dec 27-29: the hold is off and the three that have waited all month come round.
        "plain-0 plain-1 plain-2",
        // Dec 30-31: back to the oldest, which is where the Christmas pair left off.
        "xmas-a xmas-b",
      ].join(" ")
    );
  });

  /*
    The same, on a pool whose designs carry different numbers of versions and whose hold
    lets go part way through the month. That shape is what the catalog actually looks like,
    and it is the one where the day's place in the rotation decides which of several unused
    slots a tie goes to: on an even pool every order agrees and the choice is invisible.
  */
  it("lays an uneven pool out in a known order", () => {
    const pool = [
      card("x-a", "christmas", 2),
      card("x-b", "christmas", 2),
      card("p-0", null, 3),
      card("p-1", null, 1),
      card("p-2", null, 1),
    ];
    const days = postingCalendar(pool, new Date("2026-12-09T12:00:00Z"));

    expect(days.map((d) => `${d.card.id}#${d.version}`).join(" ")).toBe(
      [
        // Dec 1-26: held, so the two Christmas designs alternate, each version in turn.
        Array.from({ length: 6 }, () => "x-a#0 x-b#0 x-a#1 x-b#1").join(" "),
        "x-a#0 x-b#0",
        /* Dec 27-31: the hold lets go and the three that waited all month come round,
           one each, before anything comes back. `p-0` used to take three of these five
           days on its three versions while `x-a` and `x-b` sat unposted; a design is what
           a reader counts as a repeat, so every design is spent before any repeats. */
        "p-0#2 p-1#0 p-2#0 x-a#1 x-b#1",
      ].join(" ")
    );
  });

  it("has nothing to plan when no card has a version to post", () => {
    const empty: StoryCard = { ...card("empty", null), versions: [] };
    expect(postingCalendar([empty], new Date("2026-12-09T12:00:00Z"))).toEqual([]);
    expect(postingCalendar([empty, card("also-empty", null)].map((c) => ({ ...c, versions: [] })), new Date("2026-12-09T12:00:00Z"))).toEqual([]);
  });

  it("copes with a single design and a single version", () => {
    const days = postingCalendar([card("only", null)], new Date("2026-02-10T12:00:00Z"));

    expect(days).toHaveLength(28);
    for (const day of days) {
      expect(day.card.id).toBe("only");
      expect(day.version).toBe(0);
      expect(day.alternates).toEqual([]);
    }
  });
});
