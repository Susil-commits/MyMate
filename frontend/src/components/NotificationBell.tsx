import { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import { HiBell } from "react-icons/hi";
import api from "../api/axios";

interface NotificationItem {
  _id: string;
  type: "booking" | "payment" | "kyc" | "review" | "message" | "system" | string;
  title: string;
  message: string;
  read: boolean;
  link?: string;
  createdAt: string;
}

function timeAgo(date?: string) {
  if (!date) return "just now";
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

const typeColors: Record<string, string> = {
  booking: "bg-blue-500",
  payment: "bg-emerald-500",
  kyc: "bg-indigo-500",
  review: "bg-amber-500",
  message: "bg-sky-500",
  system: "bg-slate-400",
};

export default function NotificationBell() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const { data } = await api.get("/notifications?limit=8");
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // Ignore silent background polling failure
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchNotifications();
      }
    }, 45000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchNotifications();
      }
    };

    const onRealtimeNotif = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) {
        fetchNotifications();
        return;
      }
      const rawLink = typeof detail.link === "string" ? detail.link : "";
      const safeLink = rawLink.startsWith("/") ? rawLink : "#";
      const notifId = detail._id || `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const normalized: NotificationItem = {
        _id: notifId,
        type: detail.type || "system",
        title: detail.title || "Notification",
        message: detail.message || detail.body || "",
        read: false,
        link: safeLink,
        createdAt: detail.createdAt || new Date().toISOString(),
      };
      setNotifications((prev) => {
        if (detail._id && prev.some((item) => item._id === detail._id)) {
          return prev;
        }
        setUnreadCount((c) => c + 1);
        return [normalized, ...prev].slice(0, 8);
      });
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("mymate:notification", onRealtimeNotif);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("mymate:notification", onRealtimeNotif);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    const handler = (e: globalThis.MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleMarkRead = async (n: NotificationItem) => {
    setOpen(false);
    if (n.read || n._id.startsWith("ws_")) return;
    setNotifications((prev) =>
      prev.map((item) => (item._id === n._id ? { ...item, read: true } : item))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      await api.put(`/notifications/${n._id}/read`);
    } catch {
      // Non-blocking
    }
  };

  const handleMarkAllRead = useCallback(async () => {
    try {
      await api.put("/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // Ignore error
    }
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
      >
        <HiBell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-rose-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Notifications</h3>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.length === 0 ? (
              <div className="p-8 text-center">
                <HiBell className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-500 dark:text-slate-400">No notifications yet</p>
              </div>
            ) : (
              notifications.map((n) => (
                <Link
                  key={n._id}
                  to={n.link || "#"}
                  onClick={() => handleMarkRead(n)}
                  className={`flex items-start gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${
                    !n.read ? "bg-blue-50/50 dark:bg-blue-950/30" : ""
                  }`}
                >
                  <div
                    className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                      typeColors[n.type] || "bg-slate-400"
                    }`}
                  />
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-sm ${
                        !n.read
                          ? "font-semibold text-slate-900 dark:text-white"
                          : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {n.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                      {n.message}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                      {timeAgo(n.createdAt)}
                    </p>
                  </div>
                  {!n.read && (
                    <div className="w-2 h-2 bg-blue-600 rounded-full mt-1.5 shrink-0" />
                  )}
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
