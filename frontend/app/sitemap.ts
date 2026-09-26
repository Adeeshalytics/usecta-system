import type { MetadataRoute } from "next";
import { SITE_URL } from "./robots";

/** The public pages of the supplier and buyer portals, for search engines. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: [string, number][] = [
    ["/supplier", 1],
    ["/buyer", 1],
    ["/supplier/register", 0.8],
    ["/buyer/register", 0.8],
    ["/supplier/login", 0.5],
    ["/buyer/login", 0.5],
  ];
  return pages.map(([path, priority]) => ({ url: `${SITE_URL}${path}`, changeFrequency: "monthly", priority }));
}
