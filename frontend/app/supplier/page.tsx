"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, FileText, Search, Send, ShieldCheck } from "lucide-react";
import { getToken, getTokenRole } from "@/lib/api";
import { Logo, WEBSITE_URL, WEBSITE_LINKS } from "@/components/Brand";

const STEPS = [
  {
    icon: ShieldCheck,
    title: "Create your account",
    text: "Register your company once. You can add offers for any published tender straight away.",
  },
  {
    icon: Search,
    title: "Browse tender items",
    text: "Each tender lists its items with specifications, quantities and the deadline for quotations. Pick the items you can supply.",
  },
  {
    icon: Send,
    title: "Send your quotation",
    text: "For each item, enter your price and manufacturer, and upload the Certificate of Analysis (COA) and your quotation letter.",
  },
  {
    icon: CheckCircle2,
    title: "Review and next steps",
    text: "USECTA reviews every offer. We may accept it, ask for changes through the portal, or decline it. Accepted offers move on to the supporting-documents stage.",
  },
];

const STAGE_TWO_DOCS = [
  "Manufacturer Authorization Letter",
  "Power of Attorney letter",
  "Material Safety Data Sheet (MSDS)",
];

const SAQ_DOCS = [
  "Copy of the Manufacturing License",
  "GMP certificate(s)",
  "Copy of your Business License or Permit (traders)",
  "Drug Master File",
  "Other certifications if available (ISO, WHO, etc.)",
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
          USECTA sources pharmaceutical raw materials — active ingredients and
          excipients — for government tenders in Sri Lanka. This portal is where
          suppliers and manufacturers send us quotations and documents for our
          upcoming tenders, item by item.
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
        <h2 className="text-sm font-medium text-muted uppercase tracking-widest mb-4">
          How it works
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <div key={title} className="card p-5 space-y-2">
              <div className="flex items-center gap-2 text-accent">
                <Icon size={18} />
                <span className="text-xs mono">Step {i + 1}</span>
              </div>
              <h3 className="text-sm font-medium text-primary">{title}</h3>
              <p className="text-sm text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid md:grid-cols-2 gap-4">
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <FileText size={16} className="text-accent" />
            <h2 className="text-sm font-medium">What to prepare</h2>
          </div>
          <div className="text-sm text-muted space-y-2">
            <p>
              <span className="text-primary">With your quotation:</span> a Certificate
              of Analysis (COA) for the product and your signed quotation letter.
            </p>
            <p>
              <span className="text-primary">After your offer is accepted</span>, we
              will ask for supporting documents such as:
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {STAGE_TWO_DOCS.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            <p>
              <span className="text-primary">If you have not supplied USECTA with that manufacturer before</span>,
              we also need a duly filled Supplier Approval Questionnaire (SAQ) with:
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {SAQ_DOCS.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            <p>Documents already attached inside your SAQ file don&apos;t need to be uploaded again.</p>
          </div>
        </div>
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <ShieldCheck size={16} className="text-accent" />
            <h2 className="text-sm font-medium">Good to know</h2>
          </div>
          <ul className="text-sm text-muted list-disc pl-5 space-y-1.5">
            <li>Prices are quoted on L/C terms by default; you can add a TT price as well.</li>
            <li>You may send more than one offer for an item, for example from different manufacturers.</li>
            <li>Files must be PDF, JPG or PNG, up to 20 MB each.</li>
            <li>Each tender shows its quotation deadline (Sri Lanka time). Offers can’t be started after it.</li>
            <li>Your offers and documents are visible only to your company and to USECTA.</li>
            <li>Updates on your offers appear under the bell icon after you sign in.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
