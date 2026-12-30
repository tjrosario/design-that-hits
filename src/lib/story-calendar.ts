/**
 * lib/story-calendar.ts
 *
 * The month laid out as one design a day.
 *
 * The cards are what the catalog offers right now, so this is a plan rather than a
 * forecast: it says which of today's designs to post on which day, and it is rebuilt
 * whenever the page is. Planning a future day from that day's own card set would read
 * better and post worse, because every image URL is pinned to the card it was built from
 * and the media routes only serve today's, so a day drawn from a future set would offer
 * previews and downloads that 404.
 *
 * Holidays come from `season.ts`, which already ranks them by lead and priority, rather
 * than from a second table of windows.
 */

import { holidaysFor, type HolidayId } from "@/lib/season";
import { nextInRotation, startRotation, type RotationKeys } from "@/lib/rotation";
import { sceneDistance } from "@/lib/scene";
import { signatureOf } from "@/lib/scene-data";
import { formatCalendarDate, shopToday, toISODate, weekdayOf, type CalendarDate } from "@/lib/shop-time";
import type { StoryCard } from "@/lib/story";

/** One design said one way: what a day posts, or what it could post instead. */
export interface CalendarPick {
  card: StoryCard;
  version: number;
  /** Set when this is already another day's post, naming that day so it is not posted twice. */
  also?: string;
}

export interface CalendarPost extends CalendarPick {
  /** `2026-12-09`, on the shop's own wall calendar. */
  date: string;
  /** "December 9". */
  label: string;
  /** 0 for Sunday, so a grid can line the first day up under its weekday. */
  weekday: number;
  /**
   * The holiday this day is planned around, or null.
   *
   * Set only when the catalog actually has designs for it and the day was held to them.
   * A day can sit inside a holiday's window with nothing to post for it, and marking that
   * day would promise a plan that is not there: in a December with no Hanukkah design,
   * nine days would carry its name over a Christmas paper.
   */
  holiday: string | null;
  today: boolean;
  /** Other designs for the same day, the first being the next one to reach for. */
  alternates: CalendarPick[];
}

/**
 * What to call each holiday on a day's chip.
 *
 * `facets.ts` labels the storefront's own occasions, which is a shorter and differently
 * drawn list: these are the eleven `season.ts` ranks a day against.
 */
const HOLIDAY_NAMES: Record<HolidayId, string> = {
  "new-year": "New Year",
  valentines: "Valentine's Day",
  "st-patricks": "St Patrick's Day",
  easter: "Easter",
  "mothers-day": "Mother's Day",
  "fathers-day": "Father's Day",
  "independence-day": "July 4th",
  halloween: "Halloween",
  thanksgiving: "Thanksgiving",
  hanukkah: "Hanukkah",
  christmas: "Christmas",
};

/**
 * The occasion a holiday's designs are filed under, or null where nothing files them.
 *
 * `season.ts` ranks eleven holidays and `facets.ts` files designs under five occasions,
 * and only three of the names meet. The other eight are written out as null rather than
 * left to a comparison that can never match: the catalog does stock Easter and Mother's
 * Day designs, it simply has no rule that names them, and a day cannot be held to an
 * occasion no card carries. Give one of them a rule in `facets.ts` and it belongs here.
 */
const HOLIDAY_OCCASIONS: Record<HolidayId, string | null> = {
  "new-year": null,
  valentines: "valentines",
  "st-patricks": null,
  easter: null,
  "mothers-day": null,
  "fathers-day": null,
  "independence-day": null,
  halloween: "halloween",
  thanksgiving: null,
  hanukkah: null,
  christmas: "christmas",
};

/** How many other designs a day offers. */
const ALTERNATES = 3;

/** Days in a month, where `month` is 1-based. */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

const keyOf = (pick: CalendarPick) => `${pick.card.id}#${pick.version}`;

/**
 * The frame a slot would post, measured, or null where it has not been.
 *
 * A plated version posts a composite of a scene plate, not its `photo`, and that
 * photograph is never drawn. Measuring it anyway would space the month on an image nobody
 * sees. Null instead, which scores the slot neutrally and leaves the ordering to the
 * design rotation, where a plated version's scene type already cannot repeat.
 */
const lookOf = (pick: CalendarPick) => {
  const version = pick.card.versions[pick.version];
  if (!version || version.plate) return null;
  return signatureOf(version.photo);
};

/*
  Grouped on the design and remembered per version: two versions of one design are two
  ways of saying it, so they must not land on neighboring days, but each still earns a
  turn of its own before either comes round again.

  Ties break on how unlike the last few days a day's candidate looks. That decides every
  day rather than a few, because a month is 31 picks from a pool of hundreds, so nothing
  is ever used twice and every slot is equally due: without it the month took the pool in
  order and proposed 31 opening frames with nine pairs of neighbors sharing a tonal band.
*/
const CALENDAR_KEYS: RotationKeys<CalendarPick> = {
  groupOf: (pick) => pick.card.id,
  keyOf,
  // A design is what a reader counts as a repeat, so the month spends them all first.
  cycleGroups: true,
  prefer: (pick, recent) => {
    const now = lookOf(pick);
    if (!now) return 0;
    const seen = recent.map(lookOf).filter((look) => look !== null);
    return seen.length === 0 ? 0 : Math.min(...seen.map((look) => sceneDistance(look, now)));
  },
};

export function postingCalendar(cards: StoryCard[], now: Date): CalendarPost[] {
  const today = shopToday(now);
  if (cards.length === 0) return [];

  /*
    Every version the pool holds, taken a version at a time across the cards rather than a
    card at a time. Neighbouring places in the rotation are then different designs, so a
    run of days is not one product said three ways.
  */
  const slots: CalendarPick[] = [];
  for (let version = 0; ; version++) {
    const row = cards.filter((card) => card.versions[version]).map((card) => ({ card, version }));
    if (row.length === 0) break;
    slots.push(...row);
  }
  // Cards can exist with no versions to post, which would leave nothing to choose from.
  if (slots.length === 0) return [];

  const dates: CalendarDate[] = Array.from({ length: daysInMonth(today.year, today.month) }, (_, i) => ({
    year: today.year,
    month: today.month,
    day: i + 1,
  }));

  /* Carried across days, so a month longer than the pool repeats the oldest design rather
     than restarting, and the hold a holiday puts on a day cannot reset the rotation. */
  const rotation = startRotation<CalendarPick>();

  const chosen = dates.map((date, i) => {
    /*
      The best-ranked holiday the pool can actually dress the day for. A holiday with
      nothing to post steps aside rather than cancelling the hold: Hanukkah sits inside
      Christmas's lead and the shop has no Hanukkah paper, which otherwise left a wedding
      print scheduled for the twelfth of December.
    */
    let holiday: HolidayId | null = null;
    let held: CalendarPick[] = [];
    for (const id of holidaysFor(date)) {
      const occasion = HOLIDAY_OCCASIONS[id];
      const designs = occasion ? slots.filter((s) => s.card.occasion === occasion) : [];
      if (designs.length === 0) continue;
      holiday = id;
      held = designs;
      break;
    }
    const open = held.length > 0 ? held : slots;

    /*
      Never the same design two days running, and everything once before anything twice.
      Both rules live in `rotation.ts`, which scenes use over the same shape, so the day
      loop names what a day may post and the rotation settles which of them it does.
    */
    const pick = nextInRotation(open, i, rotation, CALENDAR_KEYS) as CalendarPick;
    return { date, holiday, open, pick };
  });

  /*
    Alternates are settled once the month is, so a day offers what no day posts before it
    offers what another day does, and says which day that is.
  */
  /*
    Every day a design lands on, not just the last. A design held through a long window
    comes round two or three times, and naming only the last tells a reader the next
    clash is weeks off when it is days off.
  */
  const postedOn = new Map<string, number[]>();
  chosen.forEach(({ pick }, i) => {
    const on = postedOn.get(keyOf(pick)) ?? [];
    on.push(i);
    postedOn.set(keyOf(pick), on);
  });
  /** Of the days a design is posted on, the one nearest `i`: the clash that actually bites. */
  const nearestTo = (key: string, i: number) =>
    postedOn.get(key)?.reduce((a, b) => (Math.abs(b - i) < Math.abs(a - i) ? b : a));

  return chosen.map(({ date, holiday, open, pick }, i) => {
    const rest = open.filter((s) => keyOf(s) !== keyOf(pick));
    const free = rest.filter((s) => !postedOn.has(keyOf(s)));
    // Then the ones whose nearest day is furthest off, which are the least like a repeat.
    const taken = rest
      .filter((s) => postedOn.has(keyOf(s)))
      .sort(
        (a, b) =>
          Math.abs((nearestTo(keyOf(b), i) ?? 0) - i) - Math.abs((nearestTo(keyOf(a), i) ?? 0) - i)
      );

    /*
      A slice of the unposted designs that belongs to this day alone.

      The days the month posts are a prefix of the pool, so every day's first unposted
      slot is the same slot: taking the front of the list gave all thirty-one days the
      same three alternates and left the calendar touching 34 of December's 250 designs.
      A day's own window moves along by three, so the month proposes ninety-three more
      designs instead of three. Only reached on a pool longer than the month; where the
      month has to reuse designs nothing is unposted and `taken` carries the day.
    */
    const from = free.length > 0 ? (i * ALTERNATES) % free.length : 0;
    const spread = [...free.slice(from), ...free.slice(0, from)];

    const alternates = [...spread, ...taken].slice(0, ALTERNATES).map((s) => {
      const on = nearestTo(keyOf(s), i);
      return on === undefined ? s : { ...s, also: formatCalendarDate(dates[on]) };
    });

    return {
      ...pick,
      date: toISODate(date),
      label: formatCalendarDate(date),
      weekday: weekdayOf(date),
      holiday: holiday && HOLIDAY_NAMES[holiday],
      today: date.day === today.day,
      alternates,
    };
  });
}
