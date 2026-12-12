import React from "react";
import { Link } from "react-router-dom";
import { FaCar } from "react-icons/fa";
import ThemeToggle from "./ThemeToggle";

export interface AuthShellProps {
  badge: string;
  title: string;
  subtitle: string;
  accent?: "blue" | "emerald" | "slate";
  asideTitle?: string;
  asideBody?: string;
  highlights?: Array<{ label: string; detail: string }>;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const ACCENT_MAP = {
  blue: {
    pill: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60",
    brand: "bg-blue-600",
    panel: "bg-slate-900",
  },
  emerald: {
    pill: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60",
    brand: "bg-emerald-600",
    panel: "bg-slate-900",
  },
  slate: {
    pill: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    brand: "bg-slate-900 dark:bg-slate-700",
    panel: "bg-slate-950",
  },
};

export default function AuthShell({
  badge,
  title,
  subtitle,
  accent = "blue",
  asideTitle = "Dependable mobility, built on verified trust.",
  asideBody = "Every chauffeur completes license KYC inspection, live identity verification, and escrowed fare protection before accepting their first trip.",
  highlights = [
    { label: "KYC-Verified Chauffeurs", detail: "Manual + OCR license verification" },
    { label: "Start-OTP Trip Security", detail: "4-digit PIN verified before every ride" },
    { label: "Escrowed Settlements", detail: "Payouts release cleanly on completion" },
  ],
  children,
  footer,
}: AuthShellProps): React.ReactElement {
  const styles = ACCENT_MAP[accent] || ACCENT_MAP.blue;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <div className={`w-8 h-8 rounded-lg ${styles.brand} flex items-center justify-center text-white`}>
            <FaCar className="w-4 h-4" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
            MyMate
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link
            to="/drivers"
            className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            Browse Drivers
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <section className="lg:col-span-7 p-6 sm:p-10">
            <div className="mb-7">
              <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold border ${styles.pill}`}>
                {badge}
              </span>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-3">
                {title}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                {subtitle}
              </p>
            </div>

            {children}

            {footer && (
              <div className="mt-7 pt-6 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
                {footer}
              </div>
            )}
          </section>

          <aside className={`hidden lg:flex lg:col-span-5 ${styles.panel} text-slate-100 p-9 flex-col justify-between border-l border-slate-800`}>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
                MyMate Platform
              </p>
              <h2 className="text-xl font-bold text-white mt-3 leading-snug">
                {asideTitle}
              </h2>
              <p className="text-sm text-slate-400 mt-3 leading-relaxed">
                {asideBody}
              </p>
            </div>

            <div className="space-y-4 pt-8 border-t border-slate-800/80">
              {highlights.map((item) => (
                <div key={item.label} className="flex items-start gap-3">
                  <span className="mt-1.5 w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-white">{item.label}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
