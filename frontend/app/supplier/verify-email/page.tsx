"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { portal } from "@/lib/portal";
import AuthCard from "@/components/portal/AuthCard";

function Verify() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"working" | "ok" | "error">("working");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setError("This link is missing its token.");
      return;
    }
    portal
      .verifyEmail(token)
      .then(() => setState("ok"))
      .catch((e) => {
        setState("error");
        setError(e instanceof Error ? e.message : "Verification failed");
      });
  }, [token]);

  return (
    <AuthCard title="Email verification">
      {state === "working" && <p className="text-sm text-muted">Verifying…</p>}
      {state === "ok" && (
        <>
          <p className="text-sm text-success">Your email address is verified. Thank you.</p>
          <Link href="/supplier/tenders" className="btn-primary w-full justify-center">
            Continue to tenders
          </Link>
        </>
      )}
      {state === "error" && (
        <>
          <p className="text-sm text-danger">{error}</p>
          <p className="text-sm text-muted">
            Sign in and use &ldquo;Resend link&rdquo; at the top of the page to get a new one.
          </p>
          <Link href="/supplier/login" className="btn-ghost w-full justify-center">
            Sign in
          </Link>
        </>
      )}
    </AuthCard>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="text-sm text-muted">Loading…</div>}>
      <Verify />
    </Suspense>
  );
}
