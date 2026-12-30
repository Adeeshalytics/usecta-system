"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import AskAssistant from "@/components/assistant/AskAssistant";
import { STAFF_ROLES, clearTokens, getToken, getTokenRole } from "@/lib/api";
import { CurrencyProvider } from "@/lib/currency";

const PUBLIC_ROUTES = ["/login"];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  // Phones and tablets: the sidebar is a drawer opened from the top bar.
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => setNavOpen(false), [pathname]);

  // The supplier portal has its own layout and sign-in (app/supplier/layout.tsx).
  // Exact prefix: the staff page /supplier-portal is not part of it.
  // Likewise the buyer portal (app/buyer/layout.tsx); the staff page is /buyer-requests.
  const isPortal =
    pathname === "/supplier" || pathname.startsWith("/supplier/") ||
    pathname === "/buyer" || pathname.startsWith("/buyer/");
  const isPublic = isPortal || PUBLIC_ROUTES.includes(pathname);

  useEffect(() => {
    if (isPublic) {
      setReady(true);
      return;
    }
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    // The staff area is for USECTA staff only (the API enforces this too).
    if (!STAFF_ROLES.includes(getTokenRole() ?? "")) {
      clearTokens();
      router.replace("/login");
      return;
    }
    setReady(true);
  }, [pathname, isPublic, router]);

  if (isPublic) return <>{children}</>;

  if (!ready) {
    return (
      <div className="h-screen flex items-center justify-center text-muted">
        Loading…
      </div>
    );
  }

  return (
    <CurrencyProvider>
      <div className="flex min-h-screen">
        <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
        <div className="flex-1 flex flex-col min-w-0">
          <TopBar onMenu={() => setNavOpen(true)} />
          <main className="flex-1 p-4 pb-20 sm:p-6 sm:pb-20 overflow-x-hidden">{children}</main>
        </div>
      </div>
      <AskAssistant />
    </CurrencyProvider>
  );
}
