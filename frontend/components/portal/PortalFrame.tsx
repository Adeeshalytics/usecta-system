/** The frame both outside portals (supplier and buyer) share, so they look the same:
 * header, footer, nav link style and the landing page layout. */
import Link from "next/link";
import { LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { CONTACT, Logo, WebsiteLink } from "@/components/Brand";
import ThemeToggle from "@/components/ThemeToggle";

/** Page width for header, main and footer (a little wider on big monitors). */
export const PORTAL_WIDTH = "w-full max-w-6xl 2xl:max-w-7xl mx-auto px-4 sm:px-6";

export function navLinkClass(active: boolean, className?: string) {
  return cn(
    "px-3 py-2 rounded-md text-sm whitespace-nowrap transition-colors",
    active ? "bg-accent/10 text-accent" : "text-muted hover:text-primary",
    className
  );
}

export function PortalHeader({
  home,
  subtitle,
  signedIn,
  signInHref,
  registerHref,
  onSignOut,
  children,
}: {
  home: string;
  subtitle: string;
  signedIn: boolean;
  signInHref: string;
  registerHref: string;
  onSignOut: () => void;
  /** Signed-in navigation (links, bell); theme and sign-out are added here. */
  children?: React.ReactNode;
}) {
  return (
    <header className="border-b border-border bg-surface">
      <div className={cn(PORTAL_WIDTH, "h-16 flex items-center gap-2 sm:gap-4")}>
        <Link href={home} className="flex items-center gap-3 shrink-0">
          <Logo size={32} />
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-semibold text-primary tracking-tight">USECTA</span>
            <span className="hidden sm:block text-[11px] text-muted uppercase tracking-widest">{subtitle}</span>
          </span>
        </Link>
        <WebsiteLink className="hidden md:inline-flex text-xs" />
        <div className="ml-auto flex items-center gap-1 sm:gap-2 min-w-0">
          {signedIn ? (
            <nav className="flex items-center gap-1 min-w-0 overflow-x-auto">
              {children}
              <ThemeToggle />
              <button onClick={onSignOut} className="p-2 text-muted hover:text-primary" title="Sign out"
                aria-label="Sign out">
                <LogOut size={16} />
              </button>
            </nav>
          ) : (
            <>
              <ThemeToggle />
              <Link href={signInHref} className="btn-ghost whitespace-nowrap !px-3 sm:!px-4">Sign in</Link>
              <Link href={registerHref} className="btn-primary whitespace-nowrap !px-3 sm:!px-4">Create account</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function PortalFooter() {
  return (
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
  );
}

/** Landing page: centred in the screen height, and a little larger on big monitors. */
export function PortalLanding({
  title,
  lead,
  extra,
  actions,
  steps,
}: {
  title: string;
  lead: string;
  extra?: React.ReactNode;
  actions: React.ReactNode;
  steps: { title: string; text: string }[];
}) {
  return (
    // Screen height minus header (4rem), footer (~4.5rem) and the page padding (4rem).
    <div className="min-h-[calc(100dvh-12.5rem)] flex flex-col justify-center gap-12 2xl:gap-16 py-4">
      <section className="text-center max-w-2xl 2xl:max-w-3xl mx-auto space-y-4 2xl:space-y-5">
        <Logo size={72} className="mx-auto 2xl:w-24 2xl:h-24" />
        <h1 className="text-2xl sm:text-3xl 2xl:text-4xl font-semibold text-primary tracking-tight">{title}</h1>
        <p className="text-muted 2xl:text-lg">{lead}</p>
        {extra}
        <div className="flex flex-wrap justify-center gap-3 pt-2">{actions}</div>
      </section>
      <section>
        <h2 className="text-sm font-medium text-muted uppercase tracking-widest mb-4 text-center">How it works</h2>
        <ol className={cn("grid grid-cols-1 gap-4 2xl:gap-6",
          steps.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4")}>
          {steps.map(({ title, text }, i) => (
            <li key={title} className="card p-5 2xl:p-7 text-center space-y-2">
              <span className="mx-auto flex h-8 w-8 2xl:h-10 2xl:w-10 items-center justify-center rounded-full bg-accent/15 text-accent text-sm 2xl:text-base font-semibold">
                {i + 1}
              </span>
              <h3 className="text-sm 2xl:text-base font-medium text-primary">{title}</h3>
              <p className="text-sm 2xl:text-base text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
