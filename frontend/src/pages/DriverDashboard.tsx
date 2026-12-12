import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  HiCurrencyRupee,
  HiClipboardList,
  HiCheck,
  HiClock,
  HiOfficeBuilding,
} from "react-icons/hi";
import api from "../api/axios";
import { formatINR } from "../utils/constants";
import { SkeletonDashboard } from "../components/SkeletonLoader";
import HeatmapDisplay from "../components/HeatmapDisplay";
import StatusBadge from "../components/StatusBadge";
import Avatar from "../components/Avatar";
import EmptyState from "../components/EmptyState";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import toast from "react-hot-toast";

interface DriverBookingSummary {
  _id: string;
  user?: {
    name?: string;
    avatar?: { url?: string };
  };
  pickupLocation: string;
  totalAmount: number;
  status: "pending" | "accepted" | "ongoing" | "completed" | "cancelled" | "rejected";
}

interface WalletTxn {
  _id: string;
  type: "credit" | "debit";
  description: string;
  amount: number;
  createdAt: string;
}

interface DriverShiftItem {
  id: string;
  organizationName: string;
  title: string;
  startDate: string;
  endDate: string;
  dailyStartTime: string;
  dailyEndTime: string;
  totalAmount: number;
  status: string;
  pickupLocation: string;
}

export default function DriverDashboard() {
  const { user: driver, loadUser } = useAuth();
  const { socket } = useSocket();
  const [stats, setStats] = useState({
    totalBookings: 0,
    completedBookings: 0,
    earnings: 0,
    pendingBookings: 0,
  });
  const [recentBookings, setRecentBookings] = useState<DriverBookingSummary[]>([]);
  const [shifts, setShifts] = useState<DriverShiftItem[]>([]);
  const [wallet, setWallet] = useState<{ balance: number; transactions: WalletTxn[] }>({
    balance: 0,
    transactions: [],
  });
  const [loading, setLoading] = useState(true);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Real-time GPS telemetry while driver is marked Available
  useEffect(() => {
    if (driver?.availability !== "available" || !socket) return;

    let watchId: number | null = null;
    if ("geolocation" in navigator) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          socket.emit("location_update", {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            heading: pos.coords.heading || 0,
          });
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
      );
    }

    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, [driver?.availability, socket]);

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      try {
        const [statsRes, bookingsRes, walletRes, shiftsRes] = await Promise.all([
          api.get("/bookings/driver/stats"),
          api.get("/bookings/driver?limit=5"),
          api.get("/drivers/wallet"),
          api.get("/corporate/driver/shifts").catch(() => ({ data: { shifts: [] } })),
        ]);
        if (!active) return;
        setStats(statsRes.data);
        setRecentBookings(bookingsRes.data.bookings || []);
        setWallet({
          balance: walletRes.data.walletBalance || 0,
          transactions: walletRes.data.transactions || [],
        });
        setShifts(shiftsRes.data?.shifts || []);
      } catch {
        // Non-blocking fallback
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchData();

    const onShiftEvent = () => {
      api
        .get("/corporate/driver/shifts")
        .then(({ data }) => {
          if (active) setShifts(data?.shifts || []);
        })
        .catch(() => {});
    };
    window.addEventListener("mymate:shift_event", onShiftEvent);

    return () => {
      active = false;
      window.removeEventListener("mymate:shift_event", onShiftEvent);
    };
  }, []);

  const handleToggleAvailability = async () => {
    if (updatingStatus) return;
    setUpdatingStatus(true);
    const newStatus = driver?.availability === "available" ? "offline" : "available";
    try {
      await api.put("/drivers/profile", { availability: newStatus });
      await loadUser();
      toast.success(`Radar status set to ${newStatus}`);
    } catch {
      toast.error("Failed to update availability");
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) {
    return (
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mb-6">
          Partner Dashboard
        </h1>
        <SkeletonDashboard />
      </div>
    );
  }

  const isAvailable = driver?.availability === "available";

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Partner Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Monitor trip dispatches, radar availability, corporate shifts, and wallet settlements.
          </p>
        </div>

        <div className="flex items-center gap-3 bg-white dark:bg-slate-900 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Dispatch Radar:
          </span>
          <button
            type="button"
            onClick={handleToggleAvailability}
            disabled={updatingStatus}
            aria-label="Toggle dispatch availability"
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
              isAvailable ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
            } disabled:opacity-50`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                isAvailable ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
          <span
            className={`text-xs font-bold min-w-[54px] ${
              isAvailable
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {isAvailable ? "Online" : "Offline"}
          </span>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={<HiClipboardList />}
          label="Total Bookings"
          value={stats.totalBookings}
          sub={`${stats.pendingBookings} pending`}
        />
        <StatCard
          icon={<HiCheck />}
          label="Completed Trips"
          value={stats.completedBookings}
          sub="Verified deliveries"
        />
        <StatCard
          icon={<HiCurrencyRupee />}
          label="Wallet Balance"
          value={formatINR(wallet.balance)}
          sub="Available for payout"
        />
        <StatCard
          icon={<HiClock />}
          label="Net Earnings"
          value={formatINR(stats.earnings)}
          sub="After platform fee"
        />
      </div>

      <HeatmapDisplay />

      {/* Corporate Shifts Section */}
      {shifts.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <HiOfficeBuilding className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Assigned Corporate Shifts
              </h2>
            </div>
            <Link
              to="/driver/bookings"
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              View Schedule →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {shifts.slice(0, 4).map((sh) => (
              <div
                key={sh.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 flex items-start justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{sh.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {sh.organizationName} • {sh.dailyStartTime}–{sh.dailyEndTime}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {sh.pickupLocation}
                  </p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <StatusBadge status={sh.status} kind="neutral" />
                  <p className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatINR(sh.totalAmount)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Bookings */}
      <div>
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Recent Bookings</h2>
          <Link
            to="/driver/bookings"
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            View All →
          </Link>
        </div>
        {recentBookings.length === 0 ? (
          <EmptyState
            icon={<HiClipboardList className="w-6 h-6" />}
            title="No bookings yet"
            description="Keep your Dispatch Radar enabled so nearby customers can book you."
          />
        ) : (
          <div className="space-y-3">
            {recentBookings.map((booking) => (
              <Link
                key={booking._id}
                to={`/bookings/${booking._id}`}
                className="block bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 card-hover"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar
                      src={booking.user?.avatar}
                      name={booking.user?.name || "U"}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {booking.user?.name || "Customer"}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {booking.pickupLocation} •{" "}
                        <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                          {formatINR(booking.totalAmount)}
                        </span>
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={booking.status} kind="booking" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Recent Wallet Transactions */}
      <div>
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Recent Ledger Entries</h2>
          <Link
            to="/driver/wallet"
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Manage Payouts →
          </Link>
        </div>
        {wallet.transactions.length === 0 ? (
          <EmptyState
            icon={<HiCurrencyRupee className="w-6 h-6" />}
            title="No wallet activity yet"
            description="Completed paid bookings appear in your ledger automatically."
          />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {wallet.transactions.slice(0, 5).map((txn) => (
              <div key={txn._id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                    {txn.description}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {new Date(txn.createdAt).toLocaleString()}
                  </p>
                </div>
                <span
                  className={`font-bold text-sm shrink-0 tabular-nums ${
                    txn.type === "credit"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {txn.type === "credit" ? "+" : "-"}
                  {formatINR(txn.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub: string;
}) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
      <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3 text-lg">
        {icon}
      </div>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
        {value}
      </p>
      <p className="text-[11px] text-slate-400 mt-1">{sub}</p>
    </div>
  );
}
