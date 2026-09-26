"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getToken, getTokenRole } from "@/lib/api";
import { WEBSITE_URL, WEBSITE_LINKS } from "@/components/Brand";
import { PortalLanding } from "@/components/portal/PortalFrame";

const STEPS = [
  { title: "Register", text: "Create your company account." },
  { title: "Pick items", text: "Choose the tender items you can supply." },
  { title: "Send your quote", text: "Enter your price and upload the COA and quotation letter." },
  { title: "Hear back", text: "We review it and let you know the next steps." },
];

export default function PortalLandingPage() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(!!getToken() && getTokenRole() === "supplier"), []);

  return (
    <PortalLanding
      title="USECTA Supplier Portal"
      lead="Send USECTA your quotations for pharmaceutical raw materials, item by item."
      steps={STEPS}
      extra={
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
      }
      actions={signedIn ? (
        <Link href="/supplier/tenders" className="btn-primary">View open tenders</Link>
      ) : (
        <>
          <Link href="/supplier/register" className="btn-primary">Create account</Link>
          <Link href="/supplier/login" className="btn-ghost">Sign in</Link>
        </>
      )}
    />
  );
}
