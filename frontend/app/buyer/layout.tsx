import type { Metadata } from "next";
import BuyerShell from "@/components/buyer/BuyerShell";

export const metadata: Metadata = {
  title: "USECTA Buyer Portal",
  description: "Request quotations and documents from USECTA",
};

export default function BuyerLayout({ children }: { children: React.ReactNode }) {
  return <BuyerShell>{children}</BuyerShell>;
}
