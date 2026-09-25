import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

export const WEBSITE_URL = "https://usecta.com";

/** Pages on the public website that the portal links to. */
export const WEBSITE_LINKS = [
  { href: `${WEBSITE_URL}/about`, label: "About USECTA" },
  { href: `${WEBSITE_URL}/products`, label: "Products" },
  { href: `${WEBSITE_URL}/contact`, label: "Contact" },
];

/** How suppliers reach USECTA (shown in the supplier portal footer). */
export const CONTACT = {
  emails: ["info@usecta.com", "pavith@usecta.com"],
  phones: ["+94 71 066 8255", "+94 71 945 1798"],
  address: "33/5 Boruppa Road, Pallegunnepana, Kandy, Sri Lanka",
};

/** USECTA hexagon logo (public/usecta-logo.png). */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/usecta-logo.png" alt="USECTA" width={size} height={size} className={cn("shrink-0", className)} />
  );
}

/** Link to the public company website, opened in a new tab. */
export function WebsiteLink({ className }: { className?: string }) {
  return (
    <a
      href={WEBSITE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn("inline-flex items-center gap-1 text-muted hover:text-accent transition-colors", className)}
    >
      usecta.com <ExternalLink size={11} />
    </a>
  );
}
