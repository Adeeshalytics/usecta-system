"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getToken, getTokenRole } from "@/lib/api";
import { Logo, WEBSITE_URL, WEBSITE_LINKS } from "@/components/Brand";

const STEPS = [
  { title: "Register", text: "Create your company account." },
  { title: "Pick items", text: "Choose the tender items you can supply." },
  { title: "Send your quote", text: "Enter your price and upload the COA and quotation letter." },
  { title: "Hear back", text: "We review it and let you know the next steps." },
];

export default function PortalLanding() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(!!getToken() && getTokenRole() === "supplier"), []);

  return (
    <div className="space-y-12">
      <section className="text-center max-w-2xl mx-auto pt-6 space-y-4">
        <Logo size={72} className="mx-auto" />
        <h1 className="text-3xl font-semibold text-primary tracking-tight">
          USECTA Tender Portal
        </h1>
        <p className="text-muted">
          Send USECTA your quotations for pharmaceutical raw materials, item by item.
        </p>
        <p className="text-sm text-muted">
          More about us on{" "}
          <a href={WEBSITE_URL} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
            usecta.com
          </a>
          :{" "}
          {WEBSITE_LINKS.map((l, i) => (
            <span key={l.href}>
              {i > 0 && " · "}
              <a href={l.href} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                {l.label}
              </a>
            </span>
          ))}
        </p>
        <div className="flex justify-center gap-3 pt-2">
          {signedIn ? (
            <Link href="/supplier/tenders" className="btn-primary">
              View open tenders
            </Link>
          ) : (
            <>
              <Link href="/supplier/register" className="btn-primary">
                Register your company
              </Link>
              <Link href="/supplier/login" className="btn-ghost">
                Sign in
              </Link>
            </>
          )}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-medium text-muted uppercase tracking-widest mb-4 text-center">
          How it works
        </h2>
        <ol className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {STEPS.map(({ title, text }, i) => (
            <li key={title} className="card p-5 text-center space-y-2">
              <span className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-accent/15 text-accent text-sm font-semibold">
                {i + 1}
              </span>
              <h3 className="text-sm font-medium text-primary">{title}</h3>
              <p className="text-sm text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
