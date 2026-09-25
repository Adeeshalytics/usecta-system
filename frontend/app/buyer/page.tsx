"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getToken, getTokenRole } from "@/lib/api";
import { Logo } from "@/components/Brand";

const STEPS = [
  { title: "Create an account", text: "Just your company, name, email and a password." },
  { title: "Post your request", text: "Items, quantity, target price, payment terms and the documents you need." },
  { title: "Get our quote", text: "USECTA sends its price and your documents. Accept it with one click." },
];

export default function BuyerLanding() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(!!getToken() && getTokenRole() === "buyer"), []);

  return (
    <div className="space-y-12">
      <section className="text-center max-w-2xl mx-auto pt-6 space-y-4">
        <Logo size={72} className="mx-auto" />
        <h1 className="text-3xl font-semibold text-primary tracking-tight">Request a quote from USECTA</h1>
        <p className="text-muted">
          Tell us the pharmaceutical raw materials you need. We reply with our price and the documents you ask for.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          {signedIn ? (
            <>
              <Link href="/buyer/requests/new" className="btn-primary">New request</Link>
              <Link href="/buyer/requests" className="btn-ghost">My requests</Link>
            </>
          ) : (
            <>
              <Link href="/buyer/register" className="btn-primary">Create account</Link>
              <Link href="/buyer/login" className="btn-ghost">Sign in</Link>
            </>
          )}
        </div>
      </section>
      <section>
        <h2 className="text-sm font-medium text-muted uppercase tracking-widest mb-4 text-center">How it works</h2>
        <ol className="grid sm:grid-cols-3 gap-4">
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
