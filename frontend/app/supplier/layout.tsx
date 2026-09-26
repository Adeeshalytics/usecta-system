import type { Metadata } from "next";
import PortalShell from "@/components/portal/PortalShell";

export const metadata: Metadata = {
  title: "USECTA Supplier Portal",
  description:
    "USECTA Supplier Portal: Manufacturers and Traders of Pharmaceutical Raw Materials send quotations and documents to USECTA, Sri Lanka.",
  robots: { index: true, follow: true },
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell>{children}</PortalShell>;
}
