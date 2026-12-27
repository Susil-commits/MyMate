import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios";
import { formatINR } from "../utils/constants";
import { WindowedPagination } from "../components/WindowedPagination";
import ConfirmDialog from "../components/ConfirmDialog";
import StatusBadge from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import { SkeletonTable } from "../components/SkeletonLoader";
import { HiDownload, HiClipboardList } from "react-icons/hi";
import toast from "react-hot-toast";

interface BookingItem {
  _id: string;
  user?: { name: string };
  driver?: { name: string };
  hireType: "temporary" | "permanent" | string;
  startDate: string;
  totalAmount: number;
  pickupLocation: string;
  dropLocation?: string;
  purpose?: string;
  status: string;
  paymentStatus: string;
}

interface PaginationData {
  page: number;
  pages: number;
  total: number;
}

export default function AdminBookingsPage() {
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [pagination, setPagination] = useState<PaginationData>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [refundTarget, setRefundTarget] = useState<string | null>(null);
  const [refunding, setRefunding] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchBookings = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), limit: "20" });
        if (statusFilter) params.set("status", statusFilter);
        const { data } = await api.get(`/admin/bookings?${params}`);
        if (!active) return;
        const payload = data?.data || data;
        setBookings(payload?.bookings || []);
        const pg = payload?.pagination;
        setPagination({
          page: pg?.page ?? page,
          pages: pg?.totalPages ?? pg?.pages ?? 1,
          total: pg?.total ?? 0,
        });
      } catch (err) {
        if (active) console.error(err);
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchBookings();
    return () => {
      active = false;
    };
  }, [page, statusFilter]);

  const handleStatus = async (bookingId: string, status: string) => {
    setActionLoading(`${bookingId}-${status}`);
    try {
      const { data } = await api.put(`/bookings/${bookingId}/status`, { status });
      setBookings((prev) =>
        prev.map((b) =>
          b._id === bookingId
            ? {
                ...b,
                ...data.booking,
                user: data.booking?.user ?? b.user,
                driver: data.booking?.driver ?? b.driver,
              }
            : b
        )
      );
      toast.success(`Booking marked ${status}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update");
    } finally {
      setActionLoading(null);
    }
  };

  const handleRefund = async () => {
    if (!refundTarget) return;
    setRefunding(true);
    try {
      await api.post("/payments/refund", { bookingId: refundTarget });
      setBookings((prev) =>
        prev.map((b) => (b._id === refundTarget ? { ...b, paymentStatus: "refunded" } : b))
      );
      toast.success("Refund processed cleanly");
      setRefundTarget(null);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Refund failed");
    } finally {
      setRefunding(false);
    }
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const response = await api.get("/admin/bookings/export", { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `mymate-bookings-${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);
      window.URL.revokeObjectURL(url);
      toast.success("Bookings CSV exported");
    } catch {
      toast.error("Failed to export bookings CSV");
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mb-6">
          All Bookings
        </h1>
        <SkeletonTable rows={5} />
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            All Bookings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {pagination.total} platform trip{pagination.total === 1 ? "" : "s"}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <HiDownload className="w-4 h-4" />
            {exporting ? "Exporting..." : "Export CSV"}
          </button>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500"
          >
            <option value="">All Status</option>
            <option value="pending">Pending</option>
            <option value="accepted">Accepted</option>
            <option value="ongoing">Ongoing</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </div>

      {bookings.length === 0 ? (
        <EmptyState
          icon={<HiClipboardList className="w-6 h-6" />}
          title="No bookings match this filter"
          description="Try clearing the status filter or waiting for new customer requests."
        />
      ) : (
        <div className="space-y-3.5">
          {bookings.map((b) => (
            <div
              key={b._id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5"
            >
              <div className="flex items-start justify-between flex-wrap gap-3">
                <div className="min-w-0">
                  <Link
                    to={`/bookings/${b._id}`}
                    className="font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    {b.user?.name || "Customer"} → {b.driver?.name || "Chauffeur"}
                  </Link>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {b.hireType === "temporary" ? "Hourly" : "Daily / Monthly"} •{" "}
                    {new Date(b.startDate).toLocaleDateString()} • {formatINR(b.totalAmount)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {b.pickupLocation}
                    {b.dropLocation ? ` → ${b.dropLocation}` : ""}
                    {b.purpose ? ` • ${b.purpose}` : ""}
                  </p>
                  <div className="flex items-center gap-2 mt-2.5">
                    <StatusBadge status={b.status} kind="booking" />
                    <StatusBadge status={b.paymentStatus} kind="payment" />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  {b.status === "pending" && (
                    <>
                      <button
                        type="button"
                        disabled={actionLoading === `${b._id}-accepted`}
                        onClick={() => handleStatus(b._id, "accepted")}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading === `${b._id}-rejected`}
                        onClick={() => handleStatus(b._id, "rejected")}
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {b.status === "accepted" && (
                    <button
                      type="button"
                      disabled={actionLoading === `${b._id}-ongoing`}
                      onClick={() => handleStatus(b._id, "ongoing")}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Force Start
                    </button>
                  )}
                  {b.status === "ongoing" && (
                    <button
                      type="button"
                      disabled={actionLoading === `${b._id}-completed`}
                      onClick={() => handleStatus(b._id, "completed")}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Complete
                    </button>
                  )}
                  {["pending", "accepted", "ongoing"].includes(b.status) && (
                    <button
                      type="button"
                      disabled={actionLoading === `${b._id}-cancelled`}
                      onClick={() => handleStatus(b._id, "cancelled")}
                      className="px-3 py-1.5 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  {b.paymentStatus === "paid" && (
                    <button
                      type="button"
                      disabled={actionLoading === `${b._id}-refund`}
                      onClick={() => setRefundTarget(b._id)}
                      className="px-3 py-1.5 bg-slate-900 dark:bg-slate-800 text-white rounded-lg text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      Refund
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <WindowedPagination
        page={pagination.page}
        pages={pagination.pages}
        onChange={setPage}
        accent="purple"
      />

      <ConfirmDialog
        open={!!refundTarget}
        title="Process Booking Refund"
        message="This refunds Razorpay/wallet charges to the customer and reverses any settled driver wallet credit."
        confirmLabel="Yes, Process Refund"
        variant="warning"
        loading={refunding}
        onConfirm={handleRefund}
        onCancel={() => setRefundTarget(null)}
      />
    </div>
  );
}
