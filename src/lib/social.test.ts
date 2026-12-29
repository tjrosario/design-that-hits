import { describe, expect, it } from "vitest";
import { SOCIAL_MARKS } from "@/components/layout/Footer";
import { SOCIAL_PROFILES, SOCIAL_URLS } from "@/lib/social";
import { siteGraph, ORGANIZATION_ID } from "@/lib/site-graph";

/**
 * The shop's profiles reach two surfaces, and both have silently lost one.
 *
 * The footer used to pick a profile's glyph in a chain of label comparisons that ended in
 * an unguarded return, so the fifth profile added to the list rendered wearing Etsy's
 * wordmark letter. Typing the glyph record against the list turned that into a build
 * error, but only while the labels stay literal: restoring the `SocialProfile[]`
 * annotation the file used to carry widens them back to `string`, a `Record<string, _>`
 * accepts an object missing a key, and the circle renders empty on all 523 pages instead.
 *
 * Nothing above catches a profile that reaches the footer and never reaches `sameAs`,
 * which is the drift `lib/social.ts` exists to prevent, so that is checked here too.
 */
describe("social profiles", () => {
  it("gives every profile a mark of its own in the footer", () => {
    for (const { label } of SOCIAL_PROFILES) {
      expect(SOCIAL_MARKS[label], `${label} has no glyph, so its circle renders empty`).toBeTruthy();
    }
  });

  it("carries no mark for a profile that is not in the list", () => {
    const labels = SOCIAL_PROFILES.map((p) => p.label);
    for (const key of Object.keys(SOCIAL_MARKS)) {
      expect(labels, `the footer draws ${key}, which is no longer a profile`).toContain(key);
    }
  });

  it("keeps the labels unique, since each one keys a mark and a list item", () => {
    const labels = SOCIAL_PROFILES.map((p) => p.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("claims every profile it links in the Organization sameAs", () => {
    const organization = siteGraph["@graph"].find((node) => node["@id"] === ORGANIZATION_ID);
    expect(organization).toBeDefined();
    const sameAs = (organization as { sameAs: readonly string[] }).sameAs;
    for (const { label, url } of SOCIAL_PROFILES) {
      expect(sameAs, `the footer links ${label} but sameAs does not claim it`).toContain(url);
    }
    expect(sameAs).toHaveLength(SOCIAL_PROFILES.length);
  });

  /*
    Google reads `sameAs` as a claim about identity, so a profile it cannot fetch at the
    URL given is a claim about nothing. These are the two ways the list has been wrong:
    a bare domain that 301s to `www`, and a path that resolves only over http.
  */
  it("points every claim at an https URL with a host that serves it directly", () => {
    for (const url of SOCIAL_URLS) {
      const { protocol, hostname } = new URL(url);
      expect(protocol, `${url} is not https`).toBe("https:");
      expect(hostname, `${url} uses a bare domain, which redirects`).not.toMatch(
        /^(youtube|instagram|pinterest|tiktok)\.com$/,
      );
    }
  });
});
