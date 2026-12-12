import { Link } from "react-router-dom";
import { useState, useEffect } from "react";
import {
  HiShieldCheck,
  HiLocationMarker,
  HiArrowRight,
  HiCurrencyRupee,
  HiOfficeBuilding,
  HiCheckCircle,
} from "react-icons/hi";
import { FaCar, FaUserTie } from "react-icons/fa";
import ThemeToggle from "../components/ThemeToggle";
import api from "../api/axios";

interface StatsData {
  driverCount: number;
  tripCount: number;
  cityCount: number;
  averageRating: number;
}

export default function LandingPage() {
  const [stats, setStats] = useState<StatsData>({
    driverCount: 0,
    tripCount: 0,
    cityCount: 0,
    averageRating: 0,
  });

  useEffect(() => {
    api
      .get("/drivers/stats")
      .then(({ data }) => {
        if (data) setStats(data);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      {/* Navigation */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
              <FaCar className="text-white text-sm" />
            </div>
            <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
              MyMate
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#platform" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Platform
            </a>
            <a href="#workflow" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#corporate" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Corporate Fleet
            </a>
            <Link to="/drivers" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Browse Chauffeurs
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              to="/user/login"
              className="px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
            >
              Sign In
            </Link>
            <Link
              to="/drivers"
              className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            >
              Book a Driver
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 text-xs font-semibold text-blue-700 dark:text-blue-300">
              <HiShieldCheck className="w-4 h-4" />
              KYC-Verified Chauffeurs • Escrowed Payments
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
              Hire trusted personal drivers for your own vehicle — on your schedule.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              From on-demand hourly commutes and outstation drives to dedicated corporate shift rosters, MyMate connects you with license-verified chauffeurs backed by start-OTP verification and live trip telemetry.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/drivers"
                className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors cursor-pointer"
              >
                Explore Verified Drivers
                <HiArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/driver/register"
                className="inline-flex items-center gap-2 px-6 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-sm font-semibold transition-colors"
              >
                <FaUserTie className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Join as Chauffeur Partner
              </Link>
            </div>

            <div className="pt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <HiCheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                4-Digit Start OTP Handshake
              </span>
              <span className="inline-flex items-center gap-1.5">
                <HiCheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Razorpay & Wallet Escrow
              </span>
              <span className="inline-flex items-center gap-1.5">
                <HiCheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Instant GST Corporate Invoicing
              </span>
            </div>
          </div>

          {/* Right Live Telemetry Summary Card */}
          <div className="lg:col-span-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-6">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Network Snapshot
                  </p>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    Live Dispatch Coverage
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Operational
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <MetricTile
                  label="Verified Drivers"
                  value={stats.driverCount > 0 ? stats.driverCount.toLocaleString("en-IN") : "KYC Ready"}
                />
                <MetricTile
                  label="Completed Trips"
                  value={stats.tripCount > 0 ? stats.tripCount.toLocaleString("en-IN") : "Active"}
                />
                <MetricTile
                  label="Operating Cities"
                  value={stats.cityCount > 0 ? stats.cityCount.toLocaleString("en-IN") : "Pan-India"}
                />
                <MetricTile
                  label="Rider Rating"
                  value={stats.averageRating > 0 ? `${stats.averageRating.toFixed(1)} / 5.0` : "Verified"}
                />
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span>Transparent Platform Split</span>
                  <span className="font-mono text-blue-600 dark:text-blue-400">90% to Chauffeur</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Funds are held safely in escrow when paid and settle automatically to the driver wallet when the ride completes.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Platform Capabilities */}
      <section
        id="platform"
        className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 py-16 lg:py-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
              Built for Reliability
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-2">
              Every trip governed end to end
            </h2>
            <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-2">
              Designed for high-trust personal chauffeur hires and structured corporate fleet operations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <FeatureCard
              icon={<HiLocationMarker className="w-5 h-5" />}
              title="Geospatial Radar & Matching"
              description="Locate nearby available drivers on live radar using Haversine proximity, acceptance rate, rating, and vehicle expertise."
            />
            <FeatureCard
              icon={<HiShieldCheck className="w-5 h-5" />}
              title="Start-OTP & Emergency SOS"
              description="Every ride generates a private 4-digit OTP on your booking and provides live route telemetry plus instant SOS escalation."
            />
            <FeatureCard
              icon={<HiCurrencyRupee className="w-5 h-5" />}
              title="Wallet Escrow & UPI Payouts"
              description="Pay via Razorpay or your MyMate wallet. Automatic cancellations refund to wallet; completed trips release earnings to partners."
            />
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="workflow" className="py-16 lg:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
              Workflow
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-2">
              Book a verified chauffeur in under two minutes
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-3 leading-relaxed">
              Pick hourly on-demand coverage, daily bookings, recurring schedules, or full monthly retainers — all with clear rate breakdowns before you confirm.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StepCard
              step="01"
              title="Filter & Inspect"
              body="Search by locality, vehicle transmission, hourly or daily rate, or trigger Smart Match."
            />
            <StepCard
              step="02"
              title="Pin Pickup & Confirm"
              body="Select exact map coordinates, view surge or promo adjustments, and lock your booking."
            />
            <StepCard
              step="03"
              title="Verify OTP & Ride"
              body="Share your 4-digit Start OTP with your driver at pickup, track live GPS, and download GST invoices."
            />
          </div>
        </div>
      </section>

      {/* Corporate Fleet Band */}
      <section
        id="corporate"
        className="border-y border-slate-200 dark:border-slate-800 bg-slate-900 text-white py-14"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-400">
              <HiOfficeBuilding className="w-4 h-4" />
              Enterprise & Corporate Mobility
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold">
              Centralized shift rosters, monthly budgets, and GST tax invoices.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Onboard employees with cost-center tracking, check driver shift conflicts automatically, and export compliant CGST/SGST billing statements.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/corporate"
              className="px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-sm font-semibold transition-colors"
            >
              Open Corporate Portal
            </Link>
            <Link
              to="/driver/login"
              className="px-5 py-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 rounded-xl text-sm font-semibold transition-colors"
            >
              Driver Partner Login
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center">
            <FaCar className="text-white text-xs" />
          </div>
          <span className="font-bold text-slate-900 dark:text-white text-sm">MyMate</span>
          <span>• Driver Hailing & Fleet Platform</span>
        </div>

        <div className="flex flex-wrap items-center gap-5 font-medium">
          <Link to="/drivers" className="hover:text-slate-900 dark:hover:text-white">
            Find Drivers
          </Link>
          <Link to="/user/login" className="hover:text-slate-900 dark:hover:text-white">
            Customer Sign In
          </Link>
          <Link to="/driver/login" className="hover:text-slate-900 dark:hover:text-white">
            Driver Sign In
          </Link>
          <Link to="/admin/login" className="hover:text-slate-900 dark:hover:text-white">
            Admin Console
          </Link>
        </div>
      </footer>
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
        {value}
      </p>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
      <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
      <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
        {description}
      </p>
    </div>
  );
}

function StepCard({ step, title, body }: { step: string; title: string; body: string }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
      <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">{step}</span>
      <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-2">{title}</h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">{body}</p>
    </div>
  );
}
