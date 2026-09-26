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
      allow: ["/supplier$", "/supplier/", "/buyer$", "/buyer/"],
      disallow: [
        "/", // everything else: the staff app (including the homepage, which opens it)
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
