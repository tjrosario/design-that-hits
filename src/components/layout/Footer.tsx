import type { ReactNode } from "react";
import Link from "next/link";
import { SOCIAL_PROFILES, type SocialLabel } from "@/lib/social";
import { PinterestMark } from "@/components/icons/PinterestMark";
import Image from 'next/image';

const glyph = { className: "h-4 w-4", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": true } as const;

/**
 * Brand glyphs for the footer profile links. Decorative: the <a> carries the label.
 *
 * Keyed by label rather than chosen in a chain, so a profile added to the list without a
 * mark of its own fails the build instead of quietly wearing another brand's.
 */
export const SOCIAL_MARKS: Record<SocialLabel, ReactNode> = {
  // Etsy has no common glyph, so its mark is the wordmark letter.
  Etsy: (
    <span className="text-[13px] font-bold leading-none" aria-hidden="true">
      E
    </span>
  ),
  Pinterest: <PinterestMark />,
  Instagram: (
    <svg {...glyph}>
      <path d="M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41-.56-.22-.96-.48-1.38-.9-.42-.42-.68-.82-.9-1.38-.16-.42-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.17 8.8 2.16 12 2.16Zm0 5.68a4.16 4.16 0 1 0 0 8.32 4.16 4.16 0 0 0 0-8.32Zm0 6.86a2.7 2.7 0 1 1 0-5.4 2.7 2.7 0 0 1 0 5.4Zm5.3-7.02a.97.97 0 1 1-1.94 0 .97.97 0 0 1 1.94 0Z" />
    </svg>
  ),
  TikTok: (
    <svg {...glyph}>
      <path d="M16.6 5.82a4.28 4.28 0 0 1-1.06-2.82h-3.1v11.6a2.45 2.45 0 0 1-2.45 2.4 2.45 2.45 0 1 1 .72-4.79V9.03a5.53 5.53 0 1 0 4.83 5.49V8.9a7.35 7.35 0 0 0 4.3 1.38V7.18a4.3 4.3 0 0 1-3.24-1.36Z" />
    </svg>
  ),
  YouTube: (
    <svg {...glyph}>
      <path d="M21.58 7.19a2.5 2.5 0 0 0-1.76-1.77C18.26 5 12 5 12 5s-6.26 0-7.82.42A2.5 2.5 0 0 0 2.42 7.2 26.1 26.1 0 0 0 2 12a26.1 26.1 0 0 0 .42 4.81 2.5 2.5 0 0 0 1.76 1.77C5.74 19 12 19 12 19s6.26 0 7.82-.42a2.5 2.5 0 0 0 1.76-1.77A26.1 26.1 0 0 0 22 12a26.1 26.1 0 0 0-.42-4.81ZM10 15.23V8.77L15.5 12 10 15.23Z" />
    </svg>
  ),
};

export function Footer() {
  return (
    <footer className="mt-8 border-t" style={{ borderColor: 'var(--border-soft)', backgroundColor: 'var(--bg-elevated)' }}>
      <div className="mx-auto max-w-screen-xl px-4 sm:px-5 py-10 sm:py-14">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
          <div>
            {/* role="img" with the name on the wrapper, so the pair reads as one thing
                and the accessible name survives whichever wordmark the theme hides. */}
            <div className="flex items-center gap-2 sm:gap-2.5 mb-3" role="img" aria-label="Design That Hits">
              <Image src="/logo-mark.png" alt="" width={384} height={354} className="h-9 sm:h-10 w-auto flex-shrink-0" />
              <span aria-hidden="true" className="logo-wordmark h-9 sm:h-10 flex-shrink-0" />
            </div>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Print-on-demand gifts, wrapping paper & party designs for every occasion.
            </p>
          </div>

          <div>
            <p className="eyebrow mb-4 block">
              Navigate
            </p>
            <ul className="space-y-2">
              {[{ href: '/', l: 'Home' }, { href: '/collections', l: 'Shop' }, { href: '/about', l: 'About us' }, { href: '/contact', l: 'Contact' }].map(({ href, l }) => (
                <li key={href}>
                  <Link href={href} className="text-sm font-medium transition-colors hover:underline" style={{ color: 'var(--text-soft)' }}>
                    {l}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="eyebrow mb-4 block">
              Stay Connected
            </p>
            {/* rel="me" is the identity marker for these links, and it is what corroborates
                the Organization sameAs list in the home page's structured data. */}
            {/* Wraps because the row is in a third of a 3-column grid, which cannot grow:
                five circles need 228px and the column is 216px at a 768px viewport. */}
            <ul className="flex flex-wrap items-center gap-3 mb-5">
              {SOCIAL_PROFILES.map(({ label, url }) => (
                <li key={label}>
                  <a
                    href={url}
                    target="_blank"
                    rel="me noopener noreferrer"
                    aria-label={`Design That Hits on ${label}`}
                    className="flex items-center justify-center w-9 h-9 rounded-full transition-opacity hover:opacity-75"
                    style={{ background: 'var(--surface-2)', border: '1px solid var(--border-soft)', color: 'var(--text-soft)' }}
                  >
                    {SOCIAL_MARKS[label]}
                  </a>
                </li>
              ))}
            </ul>

          </div>
        </div>

        <div className="mt-10 pt-6 border-t flex flex-col sm:flex-row items-center justify-between gap-3" style={{ borderColor: 'var(--border-soft)' }}>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            © {new Date().getFullYear()} Design That Hits. All rights reserved.
          </p>
          <a
            href="https://designthathits.etsy.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold"
            style={{ color: 'var(--brand)' }}
          >
            designthathits.etsy.com ↗
          </a>
        </div>
      </div>
    </footer>
  );
}
