"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Package,
  Building2,
  BarChart3,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  also?: string[]; // extra path prefixes that highlight this entry
}[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/tenders", label: "Tenders", icon: FileText },
  { href: "/items", label: "Item Master", icon: Package },
  {
    href: "/companies",
    label: "Companies",
    icon: Building2,
    also: ["/traders", "/manufacturers"],
  },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-60 shrink-0 h-screen sticky top-0 border-r border-border bg-surface flex flex-col">
      <div className="h-16 flex items-center px-5 border-b border-border">
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-semibold text-primary tracking-tight">
            SPMC Tender
          </span>
          <span className="text-[11px] text-muted uppercase tracking-widest">
            Intelligence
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
            </Link>
          );
        })}
      </nav>
      <div className="px-4 py-3 border-t border-border text-[11px] text-muted">
        v0.1.0 · Phase 1
      </div>
    </aside>
  );
}
