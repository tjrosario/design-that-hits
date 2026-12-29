/**
 * A deeper page of the posting view.
 *
 * No `generateStaticParams`: how many pages there are is a function of what is in season,
 * which changes under the page rather than at build time, and this one is private and
 * unindexed so nothing has to crawl it. Each page renders on first request and caches for
 * the same ten minutes the first page does.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StoriesPage, storiesMetadata } from "@/components/studio/StoriesPage";
import { parsePageNumber } from "@/lib/pagination";

export const revalidate = 600;

interface PageProps {
  params: Promise<{ n: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const page = parsePageNumber((await params).n);
  // Still noindex: a page that does not resolve must not become the one crawlable studio URL.
  return page ? storiesMetadata(page) : { title: "Page not found", robots: { index: false, follow: false } };
}

export default async function StoriesDeepPageRoute({ params }: PageProps) {
  const page = parsePageNumber((await params).n);
  if (!page) notFound();

  return <StoriesPage page={page} />;
}
