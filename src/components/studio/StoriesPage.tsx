/**
 * The rendered body of the posting view, on any of its pages.
 *
 * One component behind two routes, `/studio/stories` and `/studio/stories/pages/2`, which
 * differ only in which slice of the cards they show. Paged for the same reason a
 * collection is: every in-season design now gets a card, which in December is 249 of
 * them, and one card is a preview, three save buttons, a caption switcher and a copy
 * button per sound term. All of them at once is several thousand client components and
 * every caption of every design in one payload, for a page that can only be read a
 * screen at a time.
 *
 * Deeper pages are a path segment rather than `?page=2`, matching the collections, so each
 * one caches on its own: reading `searchParams` would opt the whole route into dynamic
 * rendering.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pagination } from "@/components/products/Pagination";
import { PostingCalendar, type CalendarOption } from "@/components/studio/PostingCalendar";
import { StoryCardView, type VersionView } from "@/components/studio/StoryCardView";
import { viewsFor } from "@/components/studio/views";
import { postingCalendar, type CalendarPick } from "@/lib/story-calendar";
import { STORY_PAGE_SIZE, storyCards, type StoryCard } from "@/lib/story";

/** Page one is the bare path, so the two shapes are spelled out rather than templated. */
export function storiesPagePath(page: number): string {
  return page > 1 ? `/studio/stories/pages/${page}` : "/studio/stories";
}

export function storiesMetadata(page: number): Metadata {
  return {
    title: page > 1 ? `Stories – Page ${page}` : "Stories",
    robots: { index: false, follow: false },
  };
}

export async function StoriesPage({ page }: { page: number }) {
  const now = new Date();
  const cards = await storyCards(now);

  const totalPages = Math.max(1, Math.ceil(cards.length / STORY_PAGE_SIZE));
  // A page past the end is a stale link or a guess, and it would render an empty grid.
  if (page > totalPages) notFound();

  const shown = cards.slice((page - 1) * STORY_PAGE_SIZE, page * STORY_PAGE_SIZE);

  /*
    Built for what this page renders, and once per card: the grid's own slice plus the
    designs the calendar offers. Building them for the whole pool put every caption of
    every design into the payload of a page showing two dozen of them.
  */
  const views = new Map<string, VersionView[]>();
  const viewsOf = (card: StoryCard): VersionView[] => {
    const held = views.get(card.id);
    if (held) return held;
    const built = viewsFor(card);
    views.set(card.id, built);
    return built;
  };

  /* The calendar plans the whole month from the whole pool, so it belongs on the first
     page rather than repeated under every slice of the grid. */
  const option = (pick: CalendarPick): CalendarOption => ({
    id: pick.card.id,
    title: pick.card.title,
    reason: pick.card.reason,
    music: pick.card.music,
    versions: viewsOf(pick.card),
    version: pick.version,
    also: pick.also,
  });
  const days =
    page === 1
      ? postingCalendar(cards, now).map((post) => ({
          date: post.date,
          label: post.label,
          weekday: post.weekday,
          holiday: post.holiday,
          today: post.today,
          options: [option(post), ...post.alternates.map(option)],
        }))
      : [];

  // Two instances, named apart: a screen reader otherwise meets two navigations with one name.
  const pager = (where: string) => (
    <Pagination
      currentPage={page}
      totalPages={totalPages}
      hrefs={Array.from({ length: totalPages }, (_, i) => storiesPagePath(i + 1))}
      label={`Stories pagination, ${where} the grid`}
    />
  );

  return (
    <div className="mx-auto max-w-screen-xl px-4 sm:px-5 py-8 sm:py-12">
      <header className="mb-10">
        <p className="eyebrow mb-3">For posting</p>
        <h1 className="display-title mb-3" style={{ fontSize: "clamp(1.9rem, 5vw, 2.8rem)" }}>
          Stories to post{page > 1 && ` – page ${page}`}
        </h1>
        <p
          className="text-sm sm:text-base leading-relaxed max-w-2xl"
          style={{ color: "var(--text-soft)" }}
        >
          Built from the catalog: every design whose occasion is in season, then whatever
          arrived recently. Each design comes in a few versions, which are the same product
          said a different way, so one design can go out more than once without repeating
          itself.{" "}
          {/* The calendar is on the first page only, so the rest must not describe one. */}
          {page === 1 && (
            <>
              The calendar spreads those across the month, a design a day, and holds the days
              inside a holiday&rsquo;s window to designs for that holiday when the shop has
              them. It plans from what is postable today, so every day it offers can be saved
              and posted now; the spread is worked out fresh on each load, so it shows the
              order to post in rather than a date each design is promised.{" "}
            </>
          )}
          Save the square for a feed post and the story for TikTok, Reels or Stories, then
          copy the caption for the platform you are posting to. Versions whose photo fills the
          frame also offer an animated story, which takes a few seconds to render the first
          time. Planning lives on{" "}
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
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {cards.length} {cards.length === 1 ? "design" : "designs"} ready to post
              {totalPages > 1 && ` · showing ${(page - 1) * STORY_PAGE_SIZE + 1}–${(page - 1) * STORY_PAGE_SIZE + shown.length}`}
            </p>
            {pager("above")}
          </div>

          <ul className="grid gap-8 sm:gap-10 md:grid-cols-2 lg:grid-cols-3">
            {shown.map((card) => (
              <li
                key={card.id}
                className="flex flex-col rounded-2xl p-5"
                style={{ background: "var(--surface)", border: "1px solid var(--border-soft)" }}
              >
                <StoryCardView
                  title={card.title}
                  reason={card.reason}
                  music={card.music}
                  versions={viewsOf(card)}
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

          {totalPages > 1 && <div className="mt-10 flex justify-end">{pager("below")}</div>}
        </>
      )}
    </div>
  );
}
