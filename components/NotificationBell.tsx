"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface NotificationRow {
  id: string;
  user_id: string;
  message: string;
  match_id: string | null;
  read: boolean;
  created_at: string;
}

interface NotificationBellProps {
  userId: string;
}

function formatRelativeTime(isoDate: string, nowMs: number): string {
  const createdMs = new Date(isoDate).getTime();
  if (Number.isNaN(createdMs)) return "";

  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays} d ago`;
}

export function NotificationBell({ userId }: NotificationBellProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bellButtonRef = useRef<HTMLButtonElement | null>(null);

  // Refresh relative timestamps once per minute
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && open) {
        setOpen(false);
        bellButtonRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  // Load latest 10 notifications and subscribe to live Realtime inserts
  useEffect(() => {
    let active = true;
    let supabase: ReturnType<typeof createClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null =
      null;

    async function initNotifications() {
      try {
        supabase = createClient();

        const { data, error } = await supabase
          .from("notifications")
          .select("id, user_id, message, match_id, read, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(10);

        if (!active) return;
        if (!error && data) {
          setNotifications(data as NotificationRow[]);
        }

        channel = supabase
          .channel(`notifications:${userId}`)
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "notifications",
              filter: `user_id=eq.${userId}`,
            },
            (payload) => {
              const inserted = payload.new as NotificationRow;
              setNotifications((prev) => {
                if (prev.some((n) => n.id === inserted.id)) return prev;
                return [inserted, ...prev].slice(0, 10);
              });
              setNowMs(Date.now());
            }
          )
          .subscribe();
      } catch {
        // Ignore browser Realtime/network failures cleanly
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void initNotifications();

    return () => {
      active = false;
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [userId]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  async function handleNotificationClick(notification: NotificationRow) {
    const supabase = createClient();

    if (!notification.read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, read: true } : n))
      );
      await supabase
        .from("notifications")
        .update({ read: true })
        .eq("id", notification.id);
    }

    let destination = "/cases";
    if (notification.match_id) {
      const { data: match } = await supabase
        .from("matches")
        .select("lost_id, found_id")
        .eq("id", notification.match_id)
        .maybeSingle();

      if (match) {
        const { data: ownItem } = await supabase
          .from("items")
          .select("id")
          .in("id", [match.lost_id, match.found_id])
          .eq("user_id", userId)
          .limit(1)
          .maybeSingle();

        if (ownItem?.id) {
          destination = `/cases/${ownItem.id}`;
        }
      }
    }

    setOpen(false);
    router.push(destination);
  }

  async function handleMarkAllRead() {
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;

    setMarkingAll(true);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));

    const supabase = createClient();
    await supabase
      .from("notifications")
      .update({ read: true })
      .eq("user_id", userId)
      .eq("read", false);

    setMarkingAll(false);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={bellButtonRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
        aria-expanded={open}
        aria-haspopup="menu"
        className="relative flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
      >
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
          />
        </svg>

        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <span className="text-sm font-semibold text-slate-900">
              Notifications
            </span>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={markingAll}
                className="inline-flex min-h-[44px] items-center px-2 text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
              >
                Mark all read
              </button>
            ) : null}
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {loading ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500">
                Loading notifications...
              </p>
            ) : notifications.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500">
                No notifications yet.
              </p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleNotificationClick(n)}
                  className={`flex min-h-[44px] w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                    n.read ? "bg-white" : "bg-indigo-50/50"
                  }`}
                >
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      n.read ? "bg-transparent" : "bg-indigo-600"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs leading-relaxed text-slate-800">
                      {n.message}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {formatRelativeTime(n.created_at, nowMs)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
