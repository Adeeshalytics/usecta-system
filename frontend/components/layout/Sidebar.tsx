"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  FileText,
  Package,
  Building2,
  Inbox,
  BarChart3,
  Settings,
  Calculator,
  ShoppingCart,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { portalAdmin } from "@/lib/portal";
import { buyerAdmin } from "@/lib/buyer";
import { Logo, WebsiteLink } from "@/components/Brand";

const NAV: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  also?: string[]; // extra path prefixes that highlight this entry
}[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/tenders", label: "Tenders", icon: FileText },
  { href: "/bids", label: "My Bids", icon: Calculator },
  { href: "/items", label: "Item Master", icon: Package },
  {
    href: "/companies",
    label: "Companies",
    icon: Building2,
    also: ["/traders", "/manufacturers"],
  },
  { href: "/supplier-portal", label: "Supplier Portal", icon: Inbox },
  { href: "/buyer-requests", label: "Buyer Requests", icon: ShoppingCart },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [awaiting, setAwaiting] = useState(0);
  const [newRequests, setNewRequests] = useState(0);

  // Offers waiting for a decision; refreshed on navigation and every minute.
  useEffect(() => {
    const refresh = () => {
      portalAdmin
        .summary()
        .then((s) => setAwaiting(s.awaiting_review))
        .catch(() => setAwaiting(0));
      buyerAdmin
        .summary()
        .then((s) => setNewRequests(s.counts.new ?? 0))
        .catch(() => setNewRequests(0));
    };
    refresh();
    const timer = setInterval(refresh, 60000);
    return () => clearInterval(timer);
  }, [pathname]);

  return (
    <aside className="w-60 shrink-0 h-screen sticky top-0 border-r border-border bg-surface flex flex-col">
      <div className="h-16 flex items-center gap-3 px-5 border-b border-border">
        <Logo size={32} />
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-semibold text-primary tracking-tight">
            USECTA
          </span>
          <span className="text-[11px] text-muted uppercase tracking-widest">
            Procurement System
          </span>
        </div>
      </div>
      <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
        {NAV.map(({ href, label, icon: Icon, also = [] }) => {
          const active = [href, ...also].some(
            (p) => pathname === p || pathname.startsWith(p + "/")
          );
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                active
                  ? "bg-accent/10 text-accent"
                  : "text-muted hover:text-primary hover:bg-border/40"
              )}
            >
              <Icon size={18} />
              {label}
              {href === "/supplier-portal" && awaiting > 0 && (
                <span className="ml-auto text-[10px] mono bg-accent text-white rounded-full px-1.5 py-0.5">
                  {awaiting}
                </span>
              )}
              {href === "/buyer-requests" && newRequests > 0 && (
                <span className="ml-auto text-[10px] mono bg-accent text-white rounded-full px-1.5 py-0.5">
                  {newRequests}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="px-4 py-3 border-t border-border text-[11px] text-muted flex items-center justify-between">
        <WebsiteLink />
        <span>v0.2.0</span>
      </div>
    </aside>
  );
}
