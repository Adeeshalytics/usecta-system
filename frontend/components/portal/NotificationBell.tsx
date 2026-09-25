"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { portal, type PortalNotification } from "@/lib/portal";
import { cn } from "@/lib/utils";
import { formatDateTime } from "./format";

/** Where a bell reads and marks its notifications. */
export interface BellApi {
  list: () => Promise<PortalNotification[]>;
  markRead: (id: string) => Promise<unknown>;
  markAllRead: () => Promise<unknown>;
}

const SUPPLIER_BELL: BellApi = {
  list: () => portal.notifications(),
  markRead: (id) => portal.markNotificationRead(id),
  markAllRead: () => portal.markAllNotificationsRead(),
};

/** In-portal notifications (suppliers by default; the buyer portal passes its own api). */
export default function NotificationBell({ api = SUPPLIER_BELL }: { api?: BellApi }) {
  const router = useRouter();
  const pathname = usePathname();
  const [items, setItems] = useState<PortalNotification[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    api.list().then(setItems).catch(() => {});
  }, [api]);

  // Refresh on navigation and every minute.
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load, pathname]);

  // Close when clicking outside.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const unread = items.filter((n) => !n.read).length;

  async function openItem(n: PortalNotification) {
    setOpen(false);
    if (!n.read) {
      setItems((xs) => xs.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      api.markRead(n.id).catch(() => {});
    }
    if (n.link) router.push(n.link);
  }

  async function readAll() {
    setItems((xs) => xs.map((x) => ({ ...x, read: true })));
    await api.markAllRead().catch(() => {});
  }

  return (
    <div className="relative" ref={box}>
      <button onClick={() => setOpen(!open)} className="relative p-2 text-muted hover:text-primary" title="Notifications">
        <Bell size={16} />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 text-[10px] mono bg-accent text-white rounded-full px-1.5 leading-4">
            {unread}
          </span>
        )}
      </button>
      {open && (
        // Fixed, not absolute: the bell sits in the header's scrollable nav, which would clip it.
        <div className="fixed right-4 top-16 mt-1 w-80 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto card shadow-2xl z-50">
          <div className="flex items-center justify-between px-4 py-2 border-b border-border">
            <span className="text-sm font-medium text-primary">Notifications</span>
            {unread > 0 && (
              <button onClick={readAll} className="text-xs text-accent hover:underline">Mark all read</button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted text-center">No notifications yet.</p>
          ) : (
            items.map((n) => (
              <button key={n.id} onClick={() => openItem(n)}
                className={cn("w-full text-left px-4 py-3 border-b border-border last:border-0 hover:bg-border/30",
                  !n.read && "bg-accent/5")}>
                <div className="flex items-start gap-2">
                  {!n.read && <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-accent shrink-0" />}
                  <div className="min-w-0">
                    <div className="text-sm text-primary">{n.title}</div>
                    {n.message && <div className="text-xs text-muted line-clamp-2 whitespace-pre-line">{n.message}</div>}
                    <div className="text-[11px] text-muted mt-0.5">{formatDateTime(n.created_at)}</div>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
