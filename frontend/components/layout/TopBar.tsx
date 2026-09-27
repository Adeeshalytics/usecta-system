"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Menu } from "lucide-react";
import { api, clearTokens } from "@/lib/api";
import type { User } from "@/lib/types";
import { useCurrency, type Ccy } from "@/lib/currency";
import NotificationPanel from "./NotificationPanel";
import ThemeToggle from "@/components/ThemeToggle";

export default function TopBar({ onMenu }: { onMenu: () => void }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    api
      .me()
      .then(setUser)
      .catch(() => {
        /* handled by api 401 redirect */
      });
  }, []);

  function logout() {
    clearTokens();
    router.push("/login");
  }

  return (
    <header className="h-16 shrink-0 sticky top-0 z-10 border-b border-border bg-bg/80 backdrop-blur flex items-center justify-between gap-3 px-4 sm:px-6">
      <div className="flex items-center gap-2 text-sm text-muted">
        <button
          onClick={onMenu}
          className="-ml-1 p-1.5 text-muted hover:text-primary lg:hidden"
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>
        {/* Active tender context placeholder (Phase 2 wires this up) */}
        <span className="hidden sm:inline text-primary font-medium">Workspace</span>
      </div>
      <div className="flex items-center gap-3 sm:gap-4">
        <CurrencySwitcher />
        <ThemeToggle />
        <NotificationPanel />
        <div className="flex items-center gap-3">
          <div className="hidden sm:block text-right leading-tight">
            <div className="text-sm text-primary">{user?.name ?? "…"}</div>
            <div className="text-[11px] text-muted capitalize">
              {user?.role ?? ""}
            </div>
          </div>
          <button
            onClick={logout}
            className="text-muted hover:text-danger transition-colors"
            title="Log out"
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}

function CurrencySwitcher() {
  const { ccy, setCcy } = useCurrency();
  return (
    <div
      className="flex rounded-md border border-border overflow-hidden text-xs"
      title="Display currency"
    >
      {(["USD", "LKR"] as Ccy[]).map((c) => (
        <button
          key={c}
          onClick={() => setCcy(c)}
          className={`px-2.5 py-1 ${
            ccy === c ? "bg-accent text-white" : "text-muted hover:text-primary"
          }`}
        >
          {c}
        </button>
      ))}
    </div>
  );
}
