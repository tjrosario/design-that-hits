/**
 * Private posting view: ready-to-post images, videos and captions.
 *
 * Unlisted for the same reasons /studio is, and under it so there is one private path
 * rather than two. `noindex, nofollow`, out of the sitemap, linked from nowhere, and
 * deliberately absent from robots.txt, because a Disallow line is a public index of the
 * paths a site wants hidden. It renders only the public catalog, so it is unlisted rather
 * than authenticated; that stops being enough the moment anything private goes on it.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { PostingCalendar, type CalendarOption } from "@/components/studio/PostingCalendar";
import { StoryCardView } from "@/components/studio/StoryCardView";
import { viewsFor } from "@/components/studio/views";
import { postingCalendar, type CalendarPick } from "@/lib/story-calendar";
import { storyCards } from "@/lib/story";

/*
  Ten minutes. The cards come from the catalog, which the sync workflow commits every six
  hours, and every image URL carries a hash of the card it was built from, so a page held
  longer than the catalog would hand out URLs the routes now refuse. An hour was enough for
  that on its own; the calendar is what shortened it, because a page built on the last day
  of a month lays out that month, and a stale copy greets the first of the next one with
  thirty-one days that are all in the past and none of them marked today.
*/
export const revalidate = 600;

export const metadata: Metadata = {
  title: "Stories",
  robots: { index: false, follow: false },
};

export default async function StoriesPage() {
  const now = new Date();
  const cards = await storyCards(now);

  // Built once per card: every day of the calendar draws on the same handful of designs.
  const views = new Map(cards.map((card) => [card.id, viewsFor(card)]));
  const option = (pick: CalendarPick): CalendarOption => ({
    id: pick.card.id,
    title: pick.card.title,
    reason: pick.card.reason,
    music: pick.card.music,
    versions: views.get(pick.card.id)!,
    version: pick.version,
    also: pick.also,
  });
  const days = postingCalendar(cards, now).map((post) => ({
    date: post.date,
    label: post.label,
    weekday: post.weekday,
    holiday: post.holiday,
    today: post.today,
    options: [option(post), ...post.alternates.map(option)],
  }));

  return (
    <div className="mx-auto max-w-screen-xl px-4 sm:px-5 py-8 sm:py-12">
      <header className="mb-10">
        <p className="eyebrow mb-3">For posting</p>
        <h1 className="display-title mb-3" style={{ fontSize: "clamp(1.9rem, 5vw, 2.8rem)" }}>
          Stories to post
        </h1>
        <p
          className="text-sm sm:text-base leading-relaxed max-w-2xl"
          style={{ color: "var(--text-soft)" }}
        >
          Built from the catalog: the occasions whose shopping window is open first, then
          whatever arrived recently. Each design comes in a few versions, which are the same
          product said a different way, so one design can go out more than once without
          repeating itself. The calendar spreads those across the month, a design a day, and
          holds the days inside a holiday&rsquo;s window to designs for that holiday when the shop
          has them. It plans from what is postable today, so every day it offers can be saved
          and posted now; the spread is worked out fresh on each load, so it shows the order
          to post in rather than a date each design is promised. Save the square for a feed post and the story for TikTok, Reels
          or Stories, then copy the caption for the platform you are posting to. Versions whose
          photo fills the frame also offer an animated story, which takes a few seconds to
          render the first time. Planning lives on{" "}
          <Link href="/studio" className="underline" style={{ color: "var(--brand)" }}>
            the studio page
          </Link>
          .
        </p>
      </header>

      {days.length > 0 && (
        <PostingCalendar days={days} opensOn={Math.max(0, days.findIndex((d) => d.today))} />
      )}

      {cards.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>
          Nothing in season and nothing new in the last 45 days, so there is nothing to post
          from the catalog right now.
        </p>
      ) : (
        <ul className="grid gap-8 sm:gap-10 md:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <li
              key={card.id}
              className="flex flex-col rounded-2xl p-5"
              style={{ background: "var(--surface)", border: "1px solid var(--border-soft)" }}
            >
              <StoryCardView
                title={card.title}
                reason={card.reason}
                music={card.music}
                versions={views.get(card.id)!}
              />
              <Link
                href={`/designs/${card.id}`}
                className="mt-5 text-xs font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                Open the product page
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
