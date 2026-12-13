import React, { useEffect, useState } from "react";
import { Outlet, Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { HiShieldCheck, HiExclamationCircle, HiX } from "react-icons/hi";
import NotificationBell from "../components/NotificationBell";
import ThemeToggle from "../components/ThemeToggle";
import { openCommandPalette } from "../components/CommandPalette";

export default function AdminLayout(): React.ReactElement {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sosBanner, setSosBanner] = useState<any>(null);

  useEffect(() => {
    const onSos = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) setSosBanner(detail);
    };
    window.addEventListener("mymate:sos_alert", onSos);
    return () => window.removeEventListener("mymate:sos_alert", onSos);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  const links = [
    { to: "/admin/dashboard", label: "Dashboard" },
    { to: "/admin/drivers", label: "Drivers" },
    { to: "/admin/users", label: "Users" },
    { to: "/admin/bookings", label: "Bookings" },
    { to: "/admin/operations", label: "Operations" },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      <nav className="sticky top-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center gap-4">
            <Link to="/admin/dashboard" className="flex items-center gap-2.5 shrink-0">
              <div className="w-8 h-8 bg-slate-900 dark:bg-blue-600 rounded-lg flex items-center justify-center">
                <HiShieldCheck className="text-white text-base" />
              </div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                MyMate <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">Console</span>
              </span>
            </Link>

            <div className="hidden md:flex items-center gap-1">
              {links.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    location.pathname === link.to
                      ? "bg-slate-900 text-white dark:bg-slate-800 dark:text-blue-300"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openCommandPalette}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                title="Quick Command Palette (Ctrl+K / Cmd+K)"
              >
                <span>Jump</span>
                <kbd className="font-mono text-[10px] px-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  ⌘K
                </kbd>
              </button>
              <ThemeToggle />
              <NotificationBell />
              <button
                type="button"
                onClick={handleLogout}
                className="px-3 py-1.5 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors cursor-pointer"
              >
                Logout
              </button>
            </div>
          </div>

          <div className="flex md:hidden items-center gap-1 overflow-x-auto pb-2.5 -mx-1 px-1">
            {links.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  location.pathname === link.to
                    ? "bg-slate-900 text-white dark:bg-slate-800 dark:text-blue-300"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </nav>

      {sosBanner && (
        <div className="bg-rose-600 text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-4 text-sm">
            <div className="flex items-center gap-2.5">
              <HiExclamationCircle className="w-5 h-5 shrink-0" />
              <span className="font-bold">SOS Alert:</span>
              <span>
                {sosBanner.reason || "Emergency triggered"} — Rider: {sosBanner.riderName || "Customer"} / Driver:{" "}
                {sosBanner.driverName || "Partner"}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/admin/operations"
                onClick={() => setSosBanner(null)}
                className="px-3 py-1 rounded-md bg-white text-rose-700 font-bold text-xs"
              >
                Open Incident Desk
              </Link>
              <button
                type="button"
                onClick={() => setSosBanner(null)}
                className="p-1 hover:bg-rose-700 rounded cursor-pointer"
                aria-label="Dismiss SOS banner"
              >
                <HiX className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 page-enter">
        <Outlet />
      </main>
    </div>
  );
}
