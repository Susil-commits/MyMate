import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { HiClipboardList } from "react-icons/hi";
import BackButton from "../components/BackButton";
import ConfirmDialog from "../components/ConfirmDialog";
import StatusBadge from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import Avatar from "../components/Avatar";
import { WindowedPagination } from "../components/WindowedPagination";
import { SkeletonList } from "../components/SkeletonLoader";
import api from "../api/axios";
import { formatINR } from "../utils/constants";
import toast from "react-hot-toast";

interface BookingItem {
  _id: string;
  driver?: {
    _id: string;
    name: string;
    avatar?: { url?: string };
  };
  hireType: "temporary" | "permanent" | "monthly";
  startDate: string;
  endDate?: string;
  pickupLocation: string;
  dropLocation?: string;
  totalAmount: number;
  status: "pending" | "accepted" | "ongoing" | "completed" | "cancelled" | "rejected";
  paymentStatus?: string;
}

export default function BookingsPage() {
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ pages: 1, total: 0 });
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchBookings = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), limit: "10" });
        if (statusFilter) params.set("status", statusFilter);
        const { data } = await api.get(`/bookings/user?${params.toString()}`);
        if (!active) return;
        setBookings(data.bookings || []);
        const pg = data.pagination;
        setPagination({
          pages: pg?.totalPages ?? pg?.pages ?? 1,
          total: pg?.total ?? 0,
        });
      } catch (err) {
        if (active) console.error("Failed to load bookings:", err);
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchBookings();
    return () => {
      active = false;
    };
  }, [statusFilter, page]);

  const handleConfirmCancel = async () => {
    if (!confirmCancel) return;
    setCancelling(true);
    try {
      await api.put(`/bookings/${confirmCancel}/status`, { status: "cancelled" });
      setBookings((prev) =>
        prev.map((b) => (b._id === confirmCancel ? { ...b, status: "cancelled" } : b))
      );
      toast.success("Booking cancelled");
      setConfirmCancel(null);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to cancel");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div>
      <BackButton to="/drivers" label="Back to Drivers" />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 mt-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            My Bookings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Track trip status, payment escrow, Start OTP, and downloadable invoices.
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500"
        >
          <option value="">All Status</option>
          <option value="pending">Pending</option>
          <option value="accepted">Accepted</option>
          <option value="ongoing">Ongoing</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {loading ? (
        <SkeletonList count={3} />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={<HiClipboardList className="w-6 h-6" />}
          title="No bookings found"
          description="Browse verified drivers to request your first hourly or monthly trip."
          action={
            <Link
              to="/drivers"
              className="inline-flex px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold"
            >
              Find a Driver
            </Link>
          }
        />
      ) : (
        <div className="space-y-3.5">
          {bookings.map((booking) => (
            <div
              key={booking._id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <Avatar
                    src={booking.driver?.avatar}
                    name={booking.driver?.name || "Driver"}
                    size="md"
                  />
                  <div>
                    <Link
                      to={`/drivers/${booking.driver?._id}`}
                      className="text-base font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      {booking.driver?.name || "Assigned Chauffeur"}
                    </Link>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {booking.hireType === "temporary" ? "Hourly / On-Demand" : "Daily / Monthly"} •{" "}
                      {new Date(booking.startDate).toLocaleDateString()}
                      {booking.endDate && ` → ${new Date(booking.endDate).toLocaleDateString()}`}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      {booking.pickupLocation} {booking.dropLocation && `→ ${booking.dropLocation}`}
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
                      {formatINR(booking.totalAmount)}
                    </p>
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={booking.status} kind="booking" />
                    {booking.paymentStatus && (
                      <StatusBadge status={booking.paymentStatus} kind="payment" />
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {(booking.status === "pending" || booking.status === "accepted") && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancel(booking._id)}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <Link
                      to={`/bookings/${booking._id}`}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      View Details →
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <WindowedPagination
        page={page}
        pages={pagination.pages}
        onChange={setPage}
        accent="blue"
      />

      <ConfirmDialog
        open={!!confirmCancel}
        title="Cancel Booking"
        message="Are you sure you want to cancel this booking? Paid fares refund to your wallet automatically."
        confirmLabel="Yes, Cancel"
        variant="danger"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setConfirmCancel(null)}
      />
    </div>
  );
}
