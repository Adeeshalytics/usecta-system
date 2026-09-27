"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Check, X } from "lucide-react";
import { api } from "@/lib/api";
import type { AppNotification } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPE_COLOR: Record<string, string> = {
  deadline: "text-danger",
  bid_bond_expiry: "text-warning",
  doc_expiry: "text-accent",
  quote_missing: "text-warning",
  supplier_portal: "text-success",
  buyer_request: "text-accent",
};

function timeAgo(iso: string): string {
  const d = new Date(iso).getTime();
  const mins = Math.floor((Date.now() - d) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function NotificationPanel() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const poll = useCallback(async () => {
    try {
      const c = await api.unreadCount();
      setUnread(c.unread);
    } catch {
      /* ignore */
    }
  }, []);

  const loadList = useCallback(async () => {
    try {
      const list = await api.listNotifications();
      setItems(list);
      setUnread(list.filter((n) => !n.read).length);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    poll();
    timer.current = setInterval(poll, 30000);
    // Also check when you come back to the tab.
    const onFocus = () => document.visibilityState === "visible" && poll();
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      if (timer.current) clearInterval(timer.current);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [poll]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) loadList();
  }

  // Opening a notification's page marks it read.
  function openLinked(n: AppNotification) {
    setOpen(false);
    if (!n.read) markRead(n.id).catch(() => {});
  }

  async function markRead(id: string) {
    await api.markNotificationRead(id);
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    setUnread((u) => Math.max(0, u - 1));
  }

  async function markAll() {
    await api.markAllRead();
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
  }

  return (
    <>
      <button
        onClick={toggle}
        className="relative text-muted hover:text-primary transition-colors"
        title="Notifications"
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-danger text-white text-[10px] font-medium flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fixed top-16 right-2 sm:right-4 z-50 w-[calc(100vw-1rem)] sm:w-96 max-h-[70vh] card shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <h3 className="text-sm font-medium text-primary">Notifications</h3>
              <div className="flex items-center gap-3">
                <button
                  onClick={markAll}
                  className="text-[11px] text-accent hover:underline inline-flex items-center gap-1"
                >
                  <Check size={12} /> Mark all read
                </button>
                <button
                  onClick={() => setOpen(false)}
                  className="text-muted hover:text-primary"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto">
              {items.length === 0 ? (
                <div className="p-6 text-sm text-muted text-center">
                  No notifications.
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {items.map((n) => (
                    <li
                      key={n.id}
                      className={cn(
                        "px-4 py-3 hover:bg-border/20",
                        !n.read && "bg-accent/5"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div
                            className={cn(
                              "text-[10px] uppercase tracking-wide",
                              TYPE_COLOR[n.type ?? ""] ?? "text-muted"
                            )}
                          >
                            {(n.type ?? "").replace(/_/g, " ")}
                          </div>
                          {n.link ? (
                            <Link
                              href={n.link}
                              onClick={() => openLinked(n)}
                              className="text-sm text-primary hover:underline block"
                            >
                              {n.title}
                            </Link>
                          ) : n.related_tender_id ? (
                            <Link
                              href={`/tenders/${n.related_tender_id}`}
                              onClick={() => setOpen(false)}
                              className="text-sm text-primary hover:underline block"
                            >
                              {n.title}
                            </Link>
                          ) : (
                            <div className="text-sm text-primary">{n.title}</div>
                          )}
                          {n.message && n.type === "supplier_portal" && (
                            <div className="text-xs text-muted mt-0.5 line-clamp-2">{n.message}</div>
                          )}
                          <div className="text-[11px] text-muted mt-0.5">
                            {timeAgo(n.created_at)}
                          </div>
                        </div>
                        {!n.read && (
                          <button
                            onClick={() => markRead(n.id)}
                            className="text-muted hover:text-success shrink-0"
                            title="Mark read"
                          >
                            <Check size={14} />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
