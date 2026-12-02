import type { MetadataRoute } from "next";

// Crawlers were most of the site's traffic, walking the endless filter
// combinations behind /projects and /near, each of which runs heavy queries.
// Keep places and projects indexable; skip the generated lists and exports.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // Meta's indexers made ~99% of requests and ignore crawl-delay.
      { userAgent: ["meta-webindexer", "meta-externalagent"], disallow: "/" },
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/projects", "/near/","/api/", "/subscribe", "/unsubscribe", "/*?"],
      },
    ],
  };
}
