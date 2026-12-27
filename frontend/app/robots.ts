import type { MetadataRoute } from "next";

export const SITE_URL = "https://portal.usecta.com";

/** Search engines may list the public supplier and buyer pages only; the staff app
 * and signed-in pages stay out of search results. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      // Exact paths: a bare "/buyer" would also match the staff page /buyer-requests
      // (and "/supplier" the staff page /supplier-portal).
      allow: [
        "/supplier$",
        "/supplier/",
        "/buyer$",
        "/buyer/",
        // Homepage only: it is marked noindex, which Google can only see if it may open it.
        // Google also needs it, and the icons, to show our icon in search results.
        "/$",
        "/favicon.ico",
        "/icon.png",
        "/apple-icon.png",
        // Styles, scripts and logo the public pages need to display properly.
        "/_next/static/",
        "/usecta-logo.png",
      ],
      disallow: [
        "/", // everything else: the staff app
        "/supplier/tenders",
        "/supplier/offers",
        "/supplier/profile",
        "/supplier/reset-password",
        "/buyer/requests",
        "/buyer/reset-password",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
