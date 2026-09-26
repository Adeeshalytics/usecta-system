"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { clearTokens, getToken, getTokenRole } from "@/lib/api";
import { portal, type PortalMe } from "@/lib/portal";
import { cn } from "@/lib/utils";
import NotificationBell from "./NotificationBell";
import { PORTAL_WIDTH, PortalFooter, PortalHeader, navLinkClass } from "./PortalFrame";

// Pages a visitor can open without signing in.
const PUBLIC = [
  "/supplier",
  "/supplier/login",
  "/supplier/register",
  "/supplier/verify-email",
  "/supplier/forgot-password",
  "/supplier/reset-password",
];

const NAV = [
  { href: "/supplier/tenders", label: "Open tenders" },
  { href: "/supplier/offers", label: "My offers" },
  { href: "/supplier/profile", label: "Company profile" },
];

const MeContext = createContext<{ me: PortalMe | null; reload: () => void }>({
  me: null,
  reload: () => {},
});
export const usePortalMe = () => useContext(MeContext);

export default function PortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isPublic = PUBLIC.includes(pathname);
  const [me, setMe] = useState<PortalMe | null>(null);
  const [ready, setReady] = useState(isPublic);

  // Read from localStorage after mount so server and client render the same.
  const [signedIn, setSignedIn] = useState(false);

  const reload = useCallback(() => {
    if (!getToken() || getTokenRole() !== "supplier") {
      setMe(null);
      return;
    }
    portal.me().then(setMe).catch(() => setMe(null));
  }, []);

  useEffect(() => {
    const isSupplier = !!getToken() && getTokenRole() === "supplier";
    setSignedIn(isSupplier);
    if (!isPublic && !isSupplier) {
      router.replace("/supplier/login");
      return;
    }
    setReady(true);
    reload();
  }, [pathname, isPublic, router, reload]);

  function signOut() {
    clearTokens();
    setMe(null);
    setSignedIn(false);
    router.replace("/supplier");
  }

  return (
    <MeContext.Provider value={{ me, reload }}>
      <div className="min-h-screen flex flex-col">
        <PortalHeader home="/supplier" subtitle="Supplier Portal" signedIn={signedIn}
          signInHref="/supplier/login" registerHref="/supplier/register" onSignOut={signOut}>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={navLinkClass(pathname.startsWith(n.href))}>
              {n.label}
            </Link>
          ))}
          <NotificationBell />
        </PortalHeader>
        <main className={cn(PORTAL_WIDTH, "flex-1 py-8")}>
          {!ready ? (
            <div className="text-sm text-muted">Loading…</div>
          ) : (
            children
          )}
        </main>
        <PortalFooter />
      </div>
    </MeContext.Provider>
  );
}
