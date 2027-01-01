import { useState, useEffect, ReactNode } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios";
import {
  HiUserGroup,
  HiClipboardList,
  HiExclamation,
  HiTrendingUp,
  HiCheck,
  HiX,
  HiChartBar,
} from "react-icons/hi";
import toast from "react-hot-toast";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { SkeletonDashboard } from "../components/SkeletonLoader";
import HeatmapDisplay from "../components/HeatmapDisplay";
import StatusBadge from "../components/StatusBadge";
import { formatINR } from "../utils/constants";

interface AdminStats {
  totalDrivers: number;
  activeDrivers: number;
  totalUsers: number;
  totalBookings: number;
  pendingKyc: number;
  completedBookings: number;
  cancelledBookings: number;
  revenue: number;
}

interface RevenueWeekItem {
  year: number;
  week: number;
  revenue: number;
  count: number;
}

interface StatusBreakdownItem {
  status: string;
  count: number;
  totalAmount?: number;
}

interface AdminMetrics {
  bookingsByStatus?: Record<string, number>;
  bookingsBreakdown?: StatusBreakdownItem[];
  revenueByWeek?: RevenueWeekItem[];
  activeDriverCount?: number;
}

interface PendingDriver {
  _id: string;
  name: string;
  email: string;
  phone: string;
  locality?: string;
  licenseNumber: string;
  experienceYears: number;
  hourlyRate: number;
  dailyRate: number;
}

interface RecentBooking {
  _id: string;
  user?: { name: string };
  driver?: { name: string };
  totalAmount: number;
  status: string;
}

const STATUS_CHART_COLORS: Record<string, string> = {
  completed: "#10b981",
  ongoing: "#6366f1",
  accepted: "#2563eb",
  pending: "#f59e0b",
  cancelled: "#ef4444",
  rejected: "#f43f5e",
};

export default function AdminDashboard() {
  const [stats, setStats] = useState<AdminStats>({
    totalDrivers: 0,
    activeDrivers: 0,
    totalUsers: 0,
    totalBookings: 0,
    pendingKyc: 0,
    completedBookings: 0,
    cancelledBookings: 0,
    revenue: 0,
  });
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [pendingDrivers, setPendingDrivers] = useState<PendingDriver[]>([]);
  const [recentBookings, setRecentBookings] = useState<RecentBooking[]>([]);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      try {
        const [statsRes, metricsRes, pendingRes, bookingsRes] = await Promise.all([
          api.get("/admin/stats"),
          api.get("/admin/metrics").catch(() => ({ data: { data: null } })),
          api.get("/admin/drivers/pending"),
          api.get("/admin/bookings?limit=5"),
        ]);
        if (!active) return;

        setStats(statsRes.data?.data || statsRes.data || {});
        setMetrics(metricsRes.data?.data || metricsRes.data || null);
        setPendingDrivers(pendingRes.data?.data?.drivers || pendingRes.data?.drivers || []);
        setRecentBookings(bookingsRes.data?.data?.bookings || bookingsRes.data?.bookings || []);
      } catch {
        if (active) toast.error("Failed to load admin overview");
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchData();
    return () => {
      active = false;
    };
  }, []);

  const handleVerify = async (driverId: string, status: "approved" | "rejected") => {
    if (verifyingId) return;
    setVerifyingId(driverId);
    try {
      await api.put(`/admin/drivers/${driverId}/verify`, { status });
      setPendingDrivers((prev) => prev.filter((d) => d._id !== driverId));
      setStats((prev) => ({ ...prev, pendingKyc: Math.max(0, prev.pendingKyc - 1) }));
      toast.success(`Driver ${status}`);
    } catch {
      toast.error("Failed to update KYC decision");
    } finally {
      setVerifyingId(null);
    }
  };

  if (loading) {
    return (
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mb-6">
          Operations Overview
        </h1>
        <SkeletonDashboard />
      </div>
    );
  }

  const revenueChartData = [...(metrics?.revenueByWeek || [])]
    .reverse()
    .map((r) => ({
      label: `${r.year}-W${String(r.week).padStart(2, "0")}`,
      revenue: Number(r.revenue || 0),
      bookings: Number(r.count || 0),
    }));

  const breakdownData = Array.isArray(metrics?.bookingsBreakdown)
    ? metrics!.bookingsBreakdown
        .filter((item) => item.count > 0)
        .map((item) => ({
          name: item.status.charAt(0).toUpperCase() + item.status.slice(1),
          value: item.count,
          color: STATUS_CHART_COLORS[item.status] || "#64748b",
        }))
    : [
        { name: "Completed", value: stats.completedBookings, color: "#10b981" },
        { name: "Cancelled", value: stats.cancelledBookings, color: "#ef4444" },
        {
          name: "Open",
          value: Math.max(0, stats.totalBookings - stats.completedBookings - stats.cancelledBookings),
          color: "#2563eb",
        },
      ].filter((d) => d.value > 0);

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Operations Overview
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Platform throughput, KYC verification queue, and weekly gross revenue.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to="/admin/operations"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-950"
          >
            <HiExclamation className="w-4 h-4" />
            SOS, Payouts & Promos →
          </Link>
          <Link
            to="/admin/drivers"
            className="inline-flex items-center px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            All Drivers
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat
          icon={<HiUserGroup />}
          label="Total Drivers"
          value={stats.totalDrivers}
          sub={`${metrics?.activeDriverCount ?? stats.activeDrivers} KYC approved`}
        />
        <Stat
          icon={<HiUserGroup />}
          label="Registered Users"
          value={stats.totalUsers}
          sub="Customer accounts"
        />
        <Stat
          icon={<HiClipboardList />}
          label="Total Bookings"
          value={stats.totalBookings}
          sub={`${stats.completedBookings} completed`}
        />
        <Stat
          icon={<HiExclamation />}
          label="Pending KYC"
          value={stats.pendingKyc}
          sub={stats.pendingKyc > 0 ? "Needs review" : "Queue clear"}
          highlight={stats.pendingKyc > 0}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 lg:col-span-2 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <HiTrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Weekly Payment Volume
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rolling 12-week settled revenue
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Gross Volume
              </span>
              <span className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {formatINR(stats.revenue)}
              </span>
            </div>
          </div>

          {revenueChartData.length === 0 ? (
            <div className="h-56 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              No completed weekly payment settlements recorded yet.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueChartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#334155" opacity={0.18} />
                  <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} tickLine={false} />
                  <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-white dark:bg-slate-900 p-3 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                          <p className="font-bold text-slate-900 dark:text-white">{d.label}</p>
                          <p className="text-blue-600 dark:text-blue-400 font-semibold tabular-nums">
                            {formatINR(d.revenue)}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400">
                            {d.bookings} completed payments
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#revGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between">
          <div className="flex items-center gap-2 mb-3">
            <HiChartBar className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Booking Distribution
            </h2>
          </div>

          {breakdownData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              No bookings recorded yet.
            </div>
          ) : (
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={breakdownData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={72}
                    paddingAngle={3}
                  >
                    {breakdownData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            {breakdownData.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.name}
                </span>
                <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Heatmap */}
      <HeatmapDisplay endpoint="/admin/heatmap" />

      {/* Pending KYC Queue */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Pending Driver KYC Queue ({pendingDrivers.length})
          </h2>
          <Link
            to="/admin/drivers"
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Inspect All Drivers →
          </Link>
        </div>

        {pendingDrivers.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
            No pending KYC submissions right now.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingDrivers.map((d) => (
              <div
                key={d._id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-sm text-slate-900 dark:text-white">{d.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {d.email} • {d.locality || "Unspecified"} • License:{" "}
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                      {d.licenseNumber}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={verifyingId === d._id}
                    onClick={() => handleVerify(d._id, "approved")}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <HiCheck className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={verifyingId === d._id}
                    onClick={() => handleVerify(d._id, "rejected")}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <HiX className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Bookings */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Recent Bookings</h2>
          <Link
            to="/admin/bookings"
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            View All Bookings →
          </Link>
        </div>

        {recentBookings.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">No bookings yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentBookings.map((b) => (
              <div key={b._id} className="py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {b.user?.name || "Customer"} → {b.driver?.name || "Chauffeur"}
                  </p>
                  <p className="font-mono text-xs text-slate-400">#{(b._id || "").slice(-8)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatINR(b.totalAmount)}
                  </span>
                  <StatusBadge status={b.status} kind="booking" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  sub,
  highlight = false,
}: {
  icon: ReactNode;
  label: string;
  value: string | number;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-2xl border p-5 ${
        highlight
          ? "border-amber-300 dark:border-amber-700"
          : "border-slate-200 dark:border-slate-800"
      }`}
    >
      <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center mb-3 text-lg">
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
