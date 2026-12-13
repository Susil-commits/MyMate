import React, { useState } from "react";
import { Outlet, Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { FaUserTie } from "react-icons/fa";
import { HiMenu, HiX, HiLightningBolt } from "react-icons/hi";
import NotificationBell from "../components/NotificationBell";
import ThemeToggle from "../components/ThemeToggle";
import { openCommandPalette } from "../components/CommandPalette";
import Avatar from "../components/Avatar";
import api from "../api/axios";
import toast from "react-hot-toast";
import { formatINR, resolveAssetUrl } from "../utils/constants";

export default function DriverLayout(): React.ReactElement {
  const { user, logout } = useAuth();
  const { activeDispatchOffer, clearDispatchOffer, isConnected } = useSocket();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [respondingOffer, setRespondingOffer] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  const handleOfferDecision = async (decision: "accepted" | "rejected") => {
    if (!activeDispatchOffer?.bookingId) return;
    setRespondingOffer(true);
    try {
      await api.put(`/bookings/${activeDispatchOffer.bookingId}/status`, { status: decision });
      toast.success(
        decision === "accepted"
          ? "Booking accepted. Heading to trip details."
          : "Dispatch offer declined."
      );
      const id = activeDispatchOffer.bookingId;
      clearDispatchOffer();
      if (decision === "accepted") {
        navigate(`/bookings/${id}`);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Could not update dispatch offer");
    } finally {
      setRespondingOffer(false);
    }
  };

  const links = [
    { to: "/driver/dashboard", label: "Dashboard" },
    { to: "/driver/bookings", label: "Bookings" },
    { to: "/messages", label: "Messages" },
    { to: "/driver/wallet", label: "Wallet" },
    { to: "/driver/profile", label: "Profile" },
  ];

  const isActive = (to: string): boolean =>
    to === "/"
      ? location.pathname === "/"
      : location.pathname === to || location.pathname.startsWith(to + "/");

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      <nav className="sticky top-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center gap-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileOpen(!mobileOpen)}
                className="md:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Toggle menu"
              >
                {mobileOpen ? <HiX className="w-5 h-5" /> : <HiMenu className="w-5 h-5" />}
              </button>
              <Link to="/driver/dashboard" className="flex items-center gap-2.5 shrink-0">
                <div className="w-8 h-8 bg-emerald-600 rounded-lg flex items-center justify-center">
                  <FaUserTie className="text-white text-sm" />
                </div>
                <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  MyMate <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Partner</span>
                </span>
              </Link>
            </div>

            <div className="hidden md:flex items-center gap-1">
              {links.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive(link.to)
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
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
              <span
                title={isConnected ? "Realtime Dispatch Connected" : "Reconnecting..."}
                className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium border ${
                  isConnected
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60"
                    : "bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? "bg-emerald-500" : "bg-slate-400"}`} />
                {isConnected ? "Live" : "Offline"}
              </span>
              <ThemeToggle />
              <NotificationBell />
              <Link
                to="/driver/profile"
                className="hidden sm:flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Avatar src={resolveAssetUrl(user?.avatar)} name={user?.name || "D"} size="sm" />
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200 max-w-[120px] truncate">
                  {user?.name || "Driver"}
                </span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="px-3 py-1.5 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors cursor-pointer"
              >
                Logout
              </button>
            </div>
          </div>

          {mobileOpen && (
            <div className="md:hidden py-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-1">
              {links.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={() => setMobileOpen(false)}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive(link.to)
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </nav>

      {activeDispatchOffer && (
        <div className="bg-slate-900 dark:bg-slate-950 border-b border-slate-800 text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
                <HiLightningBolt className="w-5 h-5" />
              </div>
              <div className="text-sm">
                <p className="font-bold text-white">
                  New {activeDispatchOffer.hireType} dispatch from {activeDispatchOffer.customerName} —{" "}
                  <span className="text-emerald-400 tabular-nums">{formatINR(activeDispatchOffer.totalAmount)}</span>
                </p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Pickup: {activeDispatchOffer.pickupLocation}
                  {activeDispatchOffer.dropLocation ? ` → ${activeDispatchOffer.dropLocation}` : ""}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={respondingOffer}
                onClick={() => handleOfferDecision("accepted")}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                Accept
              </button>
              <button
                type="button"
                disabled={respondingOffer}
                onClick={() => handleOfferDecision("rejected")}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600/80 text-xs font-semibold text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={clearDispatchOffer}
                aria-label="Dismiss dispatch alert"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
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
