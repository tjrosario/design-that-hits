const path = require("path");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Pin Turbopack's workspace root to this project. Without it, Turbopack walks up the
  // tree, finds the stray package.json/package-lock.json in the parent workspace
  // directory, and warns on every dev start. Pinning also keeps module resolution
  // deterministic regardless of where the repo is checked out.
  turbopack: {
    root: __dirname,
  },

  /*
    Insurance for a --webpack build. The pin-image route reads its fonts with fs at
    runtime; Turbopack, the default here, traces that read on its own, and webpack's
    collectBuildTraces would not.
  */
  outputFileTracingIncludes: {
    "/designs/[slug]/pin-image": ["./src/assets/fonts/**"],
    /*
      The story route also reads a scene plate and a pattern swatch to composite, by the
      same fs read the fonts use, so neither is an import anything traces on its own.
    */
    "/studio/stories/image": [
      "./src/assets/fonts/**",
      "./src/assets/plates/**",
      "./src/assets/patterns/**",
    ],
    /*
      The video route draws its four layers with the same fonts, and shells out to the
      static ffmpeg from the optional dependency. Neither is an import, so nothing traces
      them on its own and the route would 500 on the first request in production.
    */
    "/studio/stories/video": [
      "./src/assets/fonts/**",
      "./node_modules/@ffmpeg-installer/linux-x64/ffmpeg",
    ],
  },

  images: {
    /*
      Product photos resolve to an Etsy CDN variant rather than /_next/image. Optimizing
      a photo Etsy has already resized costs one billed transformation per image per
      width, and when that allowance ran out the optimizer answered 402 on every cache
      miss and the grid filled with broken images.
    */
    loaderFile: "./src/lib/etsy-image-loader.ts",
    /*
      AVIF first, WebP second. Next's default is WebP alone, and it serves the first
      format the browser accepts, so this costs nothing for browsers without AVIF. On a
      catalog of 366 product photos where the image is the product, the 20-30% AVIF
      saves over WebP is the single biggest lever on page weight. Encoding is slower on
      the first request for a given size, then cached.
    */
    formats: ["image/avif", "image/webp"],
    /*
      Next 16 made this a required allowlist, defaulting to [75]. A quality outside the
      list is not coerced, it is refused: the optimizer returns 400 and the image does not
      render. (The installed docs say otherwise at image.md:726; the code at
      server/image-optimizer.js is authoritative, and a request for q=90 returns 400.)

      So this line is load-bearing, not an optimization. 85 is used by the hero alone;
      everything else, the product photo included, stays on the default 75. Narrowing this
      while HTML referencing q=85 is still in a CDN cache would break those images.
    */
    qualities: [75, 85],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "i.etsystatic.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "*.etsystatic.com",
        port: "",
        pathname: "/**",
      },
    ],
  },
  async headers() {
    return [
      /*
        Let the CDN cache the home page.

        `/` is the only route on the site that renders dynamically. It has to: the filter
        state lives in the query string, and generateMetadata reads it to decide the
        canonical and robots directives per URL. Reading searchParams opts the whole route
        into dynamic rendering, and Next then sends `Cache-Control: private, no-cache,
        no-store`, so the most important and most linked page on the site was the one page
        that could never be served from cache. Every visit, Googlebot included, paid a
        function invocation while every other route came off the edge in a few ms.

        Nothing about the response is per-visitor. There is no auth, no session, and the
        theme is applied by an inline script from localStorage rather than server-rendered,
        so a shared cache entry is safe. The CDN keys on the full URL, so filtered and
        paginated variants cache independently of the plain home page.

        `max-age=0` keeps browsers revalidating, so a person always sees current stock.
        `s-maxage=300` is the shared-cache window, chosen to sit inside the 15 minute RSS
        overlay window so new arrivals still surface on their usual schedule.
      */
      {
        source: "/",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
