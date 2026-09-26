"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { clearTokens, getToken, getTokenRole } from "@/lib/api";
import { cn } from "@/lib/utils";
import NotificationBell, { type BellApi } from "@/components/portal/NotificationBell";
import { PORTAL_WIDTH, PortalFooter, PortalHeader, navLinkClass } from "@/components/portal/PortalFrame";
import { buyerApi } from "@/lib/buyer";

const BUYER_BELL: BellApi = {
  list: () => buyerApi.notifications(),
  markRead: (id) => buyerApi.markNotificationRead(id),
  markAllRead: () => buyerApi.markAllNotificationsRead(),
};

// Pages a visitor can open without signing in.
const PUBLIC = ["/buyer", "/buyer/login", "/buyer/register", "/buyer/forgot-password", "/buyer/reset-password"];

/** Buyer portal frame: the shared portal header, the page, and USECTA's contact details. */
export default function BuyerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isPublic = PUBLIC.includes(pathname);
  const [ready, setReady] = useState(isPublic);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const isBuyer = !!getToken() && getTokenRole() === "buyer";
    setSignedIn(isBuyer);
    if (!isPublic && !isBuyer) {
      router.replace("/buyer/login");
      return;
    }
    setReady(true);
  }, [pathname, isPublic, router]);

  function signOut() {
    clearTokens();
    setSignedIn(false);
    router.replace("/buyer");
  }

  return (
    <div className="min-h-screen flex flex-col">
      <PortalHeader home={signedIn ? "/buyer/requests" : "/buyer"} subtitle="Buyer Portal" signedIn={signedIn}
        signInHref="/buyer/login" registerHref="/buyer/register" onSignOut={signOut}>
        <Link href="/buyer/requests" className={navLinkClass(pathname === "/buyer/requests", "hidden sm:inline-flex")}>
          My requests
        </Link>
        <Link href="/buyer/requests/new" className="btn-primary whitespace-nowrap !px-3 sm:!px-4" title="New request">
          <Plus size={15} /> <span className="hidden sm:inline">New request</span>
        </Link>
        <NotificationBell api={BUYER_BELL} />
      </PortalHeader>
      <main className={cn(PORTAL_WIDTH, "flex-1 py-8")}>
        {ready ? children : <div className="text-sm text-muted">Loading…</div>}
      </main>
      <PortalFooter />
    </div>
  );
}
