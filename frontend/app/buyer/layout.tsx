import type { Metadata } from "next";
import BuyerShell from "@/components/buyer/BuyerShell";

export const metadata: Metadata = {
  title: "USECTA Buyer Portal",
  description:
    "USECTA Buyer Portal: Request quotations for Pharmaceutical Raw Materials (APIs and Excipients) with COA, MSDS and other documents from USECTA, Sri Lanka.",
  robots: { index: true, follow: true },
};

export default function BuyerLayout({ children }: { children: React.ReactNode }) {
  return <BuyerShell>{children}</BuyerShell>;
}
