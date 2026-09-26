"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getToken, getTokenRole } from "@/lib/api";
import { PortalLanding } from "@/components/portal/PortalFrame";

const STEPS = [
  { title: "Create an account", text: "Just your company, name, email and a password." },
  { title: "Post your request", text: "Items, quantity, target price, payment terms and the documents you need." },
  { title: "Get our quote", text: "USECTA sends its price and your documents. Accept it with one click." },
];

export default function BuyerLanding() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(!!getToken() && getTokenRole() === "buyer"), []);

  return (
    <PortalLanding
      title="Request a quote from USECTA"
      lead="Tell us the pharmaceutical raw materials you need. We reply with our price and the documents you ask for."
      steps={STEPS}
      actions={signedIn ? (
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
    />
  );
}
