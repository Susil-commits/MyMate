import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { HiSearch, HiMoon, HiSun, HiArrowRight } from "react-icons/hi";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

interface CommandItem {
  id: string;
  label: string;
  section: string;
  keywords: string;
  action: () => void;
}

export function openCommandPalette() {
  window.dispatchEvent(new CustomEvent("mymate:open-command-palette"));
}

export default function CommandPalette(): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { user, role, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mymate:open-command-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mymate:open-command-palette", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 10);
    return () => clearTimeout(timer);
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const go = (path: string) => () => {
      setOpen(false);
      navigate(path);
    };

    const items: CommandItem[] = [];

    if (role === "admin") {
      items.push(
        { id: "adm-dash", label: "Admin Executive Dashboard", section: "Admin", keywords: "analytics revenue stats", action: go("/admin/dashboard") },
        { id: "adm-drivers", label: "Drivers & KYC Verification", section: "Admin", keywords: "kyc approve verify ocr", action: go("/admin/drivers") },
        { id: "adm-users", label: "Customer Accounts", section: "Admin", keywords: "users suspend passengers", action: go("/admin/users") },
        { id: "adm-bookings", label: "All Platform Bookings & CSV", section: "Admin", keywords: "trips rides export", action: go("/admin/bookings") },
        { id: "adm-ops", label: "Operations Desk (SOS, Payouts, Promos, Audits)", section: "Admin", keywords: "sos emergency payout promo audit logs", action: go("/admin/operations") }
      );
    } else if (role === "driver") {
      items.push(
        { id: "drv-dash", label: "Driver Dashboard & Availability", section: "Partner", keywords: "online offline heatmap earnings", action: go("/driver/dashboard") },
        { id: "drv-bookings", label: "My Dispatch Requests & Corporate Shifts", section: "Partner", keywords: "otp bookings schedule shifts", action: go("/driver/bookings") },
        { id: "drv-wallet", label: "Partner Earnings & Payouts", section: "Partner", keywords: "wallet bank upi withdraw", action: go("/driver/wallet") },
        { id: "drv-msg", label: "Passenger Messages", section: "Partner", keywords: "chat inbox", action: go("/messages") },
        { id: "drv-profile", label: "Edit Driver Profile & 2FA", section: "Partner", keywords: "license security settings", action: go("/driver/profile") }
      );
    } else {
      items.push(
        { id: "usr-search", label: "Find Verified Chauffeurs", section: "Mobility", keywords: "search smart match radar hire driver", action: go("/drivers") }
      );
      if (user) {
        items.push(
          { id: "usr-bookings", label: "My Bookings & Start OTP", section: "Mobility", keywords: "trips schedule invoice otp", action: go("/bookings") },
          { id: "usr-fav", label: "Saved Chauffeurs", section: "Mobility", keywords: "favorites bookmarks", action: go("/favorites") },
          { id: "usr-corp", label: "Corporate Fleet & GST Billing", section: "Mobility", keywords: "organization b2b invoice shifts", action: go("/corporate") },
          { id: "usr-wallet", label: "MyMate Wallet & Statements", section: "Account", keywords: "topup razorpay balance csv", action: go("/wallet") },
          { id: "usr-msg", label: "Driver Messages", section: "Account", keywords: "chat inbox", action: go("/messages") },
          { id: "usr-prof", label: "Profile & 2FA Security", section: "Account", keywords: "settings security password", action: go("/profile") }
        );
      } else {
        items.push(
          { id: "auth-usr", label: "Customer Sign In", section: "Account", keywords: "login passenger", action: go("/user/login") },
          { id: "auth-drv", label: "Chauffeur Partner Sign In", section: "Account", keywords: "login driver", action: go("/driver/login") },
          { id: "auth-adm", label: "Admin Console Sign In", section: "Account", keywords: "admin login", action: go("/admin/login") }
        );
      }
    }

    items.push({
      id: "act-theme",
      label: theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode",
      section: "Preferences",
      keywords: "theme dark light appearance",
      action: () => {
        toggleTheme();
        setOpen(false);
      },
    });

    if (user || role === "admin") {
      items.push({
        id: "act-logout",
        label: "Sign Out of Session",
        section: "Preferences",
        keywords: "logout exit",
        action: async () => {
          setOpen(false);
          await logout();
          navigate("/");
        },
      });
    }

    return items;
  }, [role, user, theme, toggleTheme, logout, navigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.section.toLowerCase().includes(q) ||
        c.keywords.toLowerCase().includes(q)
    );
  }, [commands, query]);

  if (!open) return null;

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === "Enter" && filtered[selectedIndex]) {
      e.preventDefault();
      filtered[selectedIndex].action();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-start justify-center pt-[14vh] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <HiSearch className="w-5 h-5 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to a page or action..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder-slate-400 outline-none"
          />
          <kbd className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching pages or actions for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.action}
                  className={`w-full px-4 py-2.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                    active
                      ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                      : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.id === "act-theme" ? (
                      theme === "dark" ? (
                        <HiSun className="w-4 h-4 shrink-0" />
                      ) : (
                        <HiMoon className="w-4 h-4 shrink-0" />
                      )
                    ) : (
                      <HiArrowRight className="w-4 h-4 shrink-0 opacity-60" />
                    )}
                    <span className="text-sm font-medium truncate">{item.label}</span>
                  </div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 ml-3">
                    {item.section}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between text-[11px] text-slate-400">
          <span>Use ↑ ↓ arrows and Enter to navigate</span>
          <span>Ctrl+K / ⌘K</span>
        </div>
      </div>
    </div>
  );
}
