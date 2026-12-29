/**
 * The props a card's view needs, built from a card.
 *
 * Shared because the posting calendar shows the same card the grid does, and a second
 * copy of the URL building would be a second place for a hash to drift out of step with
 * the route that checks it.
 */

import {
  STORY_FORMATS,
  animatable,
  storyVersion,
  videoVersion,
  type StoryCard,
  type StoryFormat,
} from "@/lib/story";
import type { MediaLink, VersionView } from "@/components/studio/StoryCardView";

/** The files one version offers, each at the exact URL its route will serve. */
export function mediaFor(card: StoryCard, n: number): MediaLink[] {
  const query = `id=${card.id}&n=${n + 1}`;
  const stem = `design-that-hits-${card.id}-${n + 1}`;

  const images = (Object.keys(STORY_FORMATS) as StoryFormat[]).map((format) => ({
    label: STORY_FORMATS[format].label,
    href: `/studio/stories/image?${query}&format=${format}&v=${storyVersion(card, n, format)}`,
    filename: `${stem}-${format}.png`,
    primary: format === "story",
  }));

  // Only the full-bleed layouts animate, so the button is absent rather than broken.
  if (!animatable(card, n)) return images;
  return [
    ...images,
    {
      label: "animated story (MP4)",
      href: `/studio/stories/video?${query}&v=${videoVersion(card, n)}`,
      filename: `${stem}-story.mp4`,
    },
  ];
}

export function viewsFor(card: StoryCard): VersionView[] {
  return card.versions.map((version, n) => ({
    eyebrow: version.eyebrow,
    alt: `${version.eyebrow}: ${version.title}`,
    preview: `/studio/stories/image?id=${card.id}&n=${n + 1}&format=square&v=${storyVersion(card, n, "square")}`,
    media: mediaFor(card, n),
    captions: version.captions,
  }));
}
