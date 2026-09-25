"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { clearTokens, getToken, getTokenRole } from "@/lib/api";
import { portal, type PortalMe } from "@/lib/portal";
import { cn } from "@/lib/utils";
import NotificationBell from "./NotificationBell";
import { CONTACT, Logo, WebsiteLink } from "@/components/Brand";
import ThemeToggle from "@/components/ThemeToggle";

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

  const needsVerify = me && !me.email_verified;
  const verifyBlocks = needsVerify && me.verification_required;

  return (
    <MeContext.Provider value={{ me, reload }}>
      <div className="min-h-screen flex flex-col">
        <header className="border-b border-border bg-surface">
          <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-2 sm:gap-4">
            <Link href="/supplier" className="flex items-center gap-3 shrink-0">
              <Logo size={32} />
              <span className="flex flex-col leading-tight">
                <span className="text-sm font-semibold text-primary tracking-tight">USECTA</span>
                <span className="hidden sm:block text-[11px] text-muted uppercase tracking-widest">
                  Tender Portal
                </span>
              </span>
            </Link>
            <WebsiteLink className="hidden sm:inline-flex text-xs mr-auto" />
            {signedIn ? (
              <nav className="flex items-center gap-1 overflow-x-auto">
                {NAV.map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    className={cn(
                      "px-3 py-2 rounded-md text-sm whitespace-nowrap transition-colors",
                      pathname.startsWith(n.href)
                        ? "bg-accent/10 text-accent"
                        : "text-muted hover:text-primary"
                    )}
                  >
                    {n.label}
                  </Link>
                ))}
                <NotificationBell />
                <ThemeToggle />
                <button
                  onClick={signOut}
                  className="ml-2 p-2 text-muted hover:text-primary"
                  title="Sign out"
                >
                  <LogOut size={16} />
                </button>
              </nav>
            ) : (
              <div className="flex items-center gap-2">
                <ThemeToggle />
                <Link href="/supplier/login" className="btn-ghost whitespace-nowrap !px-3 sm:!px-4">
                  Sign in
                </Link>
                <Link href="/supplier/register" className="btn-primary whitespace-nowrap !px-3 sm:!px-4">
                  Register
                </Link>
              </div>
            )}
          </div>
        </header>
        {needsVerify && !isPublic && (
          <VerifyBanner blocking={!!verifyBlocks} email={me!.email} />
        )}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-8">
          {!ready ? (
            <div className="text-sm text-muted">Loading…</div>
          ) : verifyBlocks && !pathname.startsWith("/supplier/profile") ? (
            <div className="card p-6 text-sm text-muted">
              Please verify your email address to see tenders and submit offers.
            </div>
          ) : (
            children
          )}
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
    </MeContext.Provider>
  );
}

function VerifyBanner({ blocking, email }: { blocking: boolean; email: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  async function resend() {
    try {
      setMsg((await portal.resendVerification()).status);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not send");
    }
  }
  return (
    <div className={cn("border-b", blocking ? "bg-warning/10 border-warning/30" : "bg-accent/5 border-border")}>
      <div className="max-w-6xl mx-auto px-4 py-2 text-xs text-primary flex flex-wrap items-center gap-2">
        <span>
          Please verify your email address ({email}) using the link we sent you.
        </span>
        <button onClick={resend} className="text-accent hover:underline">
          Resend link
        </button>
        {msg && <span className="text-muted">{msg}</span>}
      </div>
    </div>
  );
}
