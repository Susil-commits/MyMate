import React, { useState } from "react";
import { Outlet, Link, useLocation } from "react-router-dom";
import { FaCar } from "react-icons/fa";
import { HiMenu, HiX } from "react-icons/hi";
import ThemeToggle from "../components/ThemeToggle";

export default function GuestLayout(): React.ReactElement {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (to: string): boolean =>
    to === "/"
      ? location.pathname === "/"
      : location.pathname === to || location.pathname.startsWith(to + "/");

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      <nav className="sticky top-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(!mobileOpen)}
                className="md:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Toggle menu"
              >
                {mobileOpen ? <HiX className="w-5 h-5" /> : <HiMenu className="w-5 h-5" />}
              </button>
              <Link to="/" className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
                  <FaCar className="text-white text-sm" />
                </div>
                <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  MyMate
                </span>
              </Link>
            </div>

            <div className="hidden md:flex items-center gap-1">
              <Link
                to="/drivers"
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive("/drivers")
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800"
                }`}
              >
                Find Drivers
              </Link>
              <Link
                to="/driver/login"
                className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
              >
                Drive with MyMate
              </Link>
            </div>

            <div className="flex items-center gap-2.5">
              <ThemeToggle />
              <Link
                to="/user/login"
                className="px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                Sign In
              </Link>
              <Link
                to="/user/register"
                className="hidden sm:inline-flex px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                Get Started
              </Link>
            </div>
          </div>

          {mobileOpen && (
            <div className="md:hidden py-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
              <Link
                to="/drivers"
                onClick={() => setMobileOpen(false)}
                className="block px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Find Drivers
              </Link>
              <Link
                to="/driver/login"
                onClick={() => setMobileOpen(false)}
                className="block px-3.5 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Driver Portal
              </Link>
            </div>
          )}
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 page-enter">
        <Outlet />
      </main>
    </div>
  );
}
