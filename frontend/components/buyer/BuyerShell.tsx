"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut, Plus } from "lucide-react";
import { clearTokens, getToken, getTokenRole } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CONTACT, Logo, WebsiteLink } from "@/components/Brand";
import ThemeToggle from "@/components/ThemeToggle";
import NotificationBell, { type BellApi } from "@/components/portal/NotificationBell";
import { buyerApi } from "@/lib/buyer";

const BUYER_BELL: BellApi = {
  list: () => buyerApi.notifications(),
  markRead: (id) => buyerApi.markNotificationRead(id),
  markAllRead: () => buyerApi.markAllNotificationsRead(),
};

// Pages a visitor can open without signing in.
const PUBLIC = ["/buyer", "/buyer/login", "/buyer/register", "/buyer/forgot-password", "/buyer/reset-password"];

/** Buyer portal frame: a small header, the page, and USECTA's contact details. */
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
      <header className="border-b border-border bg-surface">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <Link href={signedIn ? "/buyer/requests" : "/buyer"} className="flex items-center gap-3 shrink-0">
            <Logo size={32} />
            <span className="flex flex-col leading-tight">
              <span className="text-sm font-semibold text-primary tracking-tight">USECTA</span>
              <span className="hidden sm:block text-[11px] text-muted uppercase tracking-widest">Buyer Portal</span>
            </span>
          </Link>
          {signedIn ? (
            <nav className="flex items-center gap-1">
              <Link href="/buyer/requests"
                className={cn("hidden sm:inline-flex px-3 py-2 rounded-md text-sm whitespace-nowrap",
                  pathname === "/buyer/requests" ? "bg-accent/10 text-accent" : "text-muted hover:text-primary")}>
                My requests
              </Link>
              <Link href="/buyer/requests/new" className="btn-primary whitespace-nowrap !px-3 sm:!px-4" title="New request">
                <Plus size={15} /> <span className="hidden sm:inline">New request</span>
              </Link>
              <NotificationBell api={BUYER_BELL} />
              <ThemeToggle />
              <button onClick={signOut} className="p-2 text-muted hover:text-primary" title="Sign out">
                <LogOut size={16} />
              </button>
            </nav>
          ) : (
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Link href="/buyer/login" className="btn-ghost whitespace-nowrap !px-3 sm:!px-4">Sign in</Link>
              <Link href="/buyer/register" className="btn-primary whitespace-nowrap !px-3 sm:!px-4">Create account</Link>
            </div>
          )}
        </div>
      </header>
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-8">
        {ready ? children : <div className="text-sm text-muted">Loading…</div>}
      </main>
      <footer className="border-t border-border py-4 px-4 text-center text-[11px] text-muted space-y-1">
        <p className="flex flex-wrap justify-center gap-x-2 gap-y-0.5">
          <span>Need help?</span>
          {CONTACT.emails.map((e) => (
            <a key={e} href={`mailto:${e}`} className="hover:text-accent">{e}</a>
          ))}
          {CONTACT.phones.map((p) => (
            <a key={p} href={`tel:${p.replace(/\s/g, "")}`} className="mono hover:text-accent whitespace-nowrap">{p}</a>
          ))}
        </p>
        <p>
          USECTA · {CONTACT.address} · <WebsiteLink />
        </p>
      </footer>
    </div>
  );
}
