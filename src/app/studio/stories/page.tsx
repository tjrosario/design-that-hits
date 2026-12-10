/**
 * Private posting view: ready-to-post images, videos and captions.
 *
 * Unlisted for the same reasons /studio is, and under it so there is one private path
 * rather than two. `noindex, nofollow`, out of the sitemap, linked from nowhere, and
 * deliberately absent from robots.txt, because a Disallow line is a public index of the
 * paths a site wants hidden. It renders only the public catalog, so it is unlisted rather
 * than authenticated; that stops being enough the moment anything private goes on it.
 *
 * The body is in a component because the deeper pages render the same thing.
 */

import type { Metadata } from "next";
import { StoriesPage, storiesMetadata } from "@/components/studio/StoriesPage";

/*
  Ten minutes. The cards come from the catalog, which the sync workflow commits every six
  hours, and every image URL carries a hash of the card it was built from, so a page held
  longer than the catalog would hand out URLs the routes now refuse. An hour was enough for
  that on its own; the calendar is what shortened it, because a page built on the last day
  of a month lays out that month, and a stale copy greets the first of the next one with
  thirty-one days that are all in the past and none of them marked today.
*/
export const revalidate = 600;

export const metadata: Metadata = storiesMetadata(1);

export default async function StoriesPageRoute() {
  return <StoriesPage page={1} />;
}
