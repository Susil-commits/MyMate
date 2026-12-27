import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { HiClipboardList, HiOfficeBuilding } from "react-icons/hi";
import BackButton from "../components/BackButton";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import Avatar from "../components/Avatar";
import { WindowedPagination } from "../components/WindowedPagination";
import { SkeletonList } from "../components/SkeletonLoader";
import api from "../api/axios";
import { formatINR } from "../utils/constants";
import toast from "react-hot-toast";

interface DriverBookingItem {
  _id: string;
  user?: {
    name?: string;
    phone?: string;
    avatar?: { url?: string };
  };
  hireType: "temporary" | "permanent" | "monthly";
  startDate: string;
  pickupLocation: string;
  purpose?: string;
  totalAmount: number;
  status: "pending" | "accepted" | "ongoing" | "completed" | "cancelled" | "rejected";
  paymentStatus?: string;
}

interface DriverShift {
  id: string;
  organizationName: string;
  title: string;
  costCenter: string;
  startDate: string;
  endDate: string;
  dailyStartTime: string;
  dailyEndTime: string;
  daysOfWeek: string[];
  totalAmount: number;
  status: string;
  pickupLocation: string;
}

export default function DriverBookingsPage() {
  const [bookings, setBookings] = useState<DriverBookingItem[]>([]);
  const [shifts, setShifts] = useState<DriverShift[]>([]);
  const [tab, setTab] = useState<"bookings" | "shifts">("bookings");
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ pages: 1, total: 0 });
  const [otpTargetId, setOtpTargetId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [submittingOtp, setSubmittingOtp] = useState(false);

  useEffect(() => {
    const fetchAll = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), limit: "10" });
        if (statusFilter) params.set("status", statusFilter);
        const [bRes, sRes] = await Promise.all([
          api.get(`/bookings/driver?${params.toString()}`),
          api.get("/drivers/shifts").catch(() => ({ data: { shifts: [] } })),
        ]);
        setBookings(bRes.data.bookings || []);
        const pg = bRes.data.pagination;
        setPagination({
          pages: pg?.totalPages ?? pg?.pages ?? 1,
          total: pg?.total ?? 0,
        });
        setShifts(sRes.data?.shifts || []);
      } catch (err) {
        console.error("Failed to load driver bookings:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchAll();
  }, [statusFilter, page]);

  const handleAction = async (bookingId: string, status: string, otp?: string) => {
    if (status === "ongoing" && !otp) {
      setOtpTargetId(bookingId);
      setOtpCode("");
      return;
    }
    try {
      const { data } = await api.put(`/bookings/${bookingId}/status`, { status, otp });
      setBookings((prev) =>
        prev.map((b) =>
          b._id === bookingId
            ? { ...b, ...data.booking, user: data.booking?.user ?? b.user }
            : b
        )
      );
      toast.success(`Booking marked ${status}`);
      if (status === "ongoing") {
        setOtpTargetId(null);
        setOtpCode("");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update booking");
    }
  };

  const handleSubmitStartOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpTargetId || otpCode.length < 4) return;
    setSubmittingOtp(true);
    await handleAction(otpTargetId, "ongoing", otpCode);
    setSubmittingOtp(false);
  };

  return (
    <div>
      <BackButton to="/driver/dashboard" label="Back to Dashboard" />

      <div className="flex flex-wrap items-center justify-between gap-4 my-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Assignments & Requests
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Respond to passenger requests, verify 4-digit Start OTPs, and track enterprise shifts.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setTab("bookings")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === "bookings"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              Bookings ({pagination.total})
            </button>
            <button
              type="button"
              onClick={() => setTab("shifts")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${
                tab === "shifts"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <HiOfficeBuilding className="w-3.5 h-3.5" />
              Corporate Shifts ({shifts.length})
            </button>
          </div>

          {tab === "bookings" && (
            <select
              aria-label="Filter bookings by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 outline-none"
            >
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="accepted">Accepted</option>
              <option value="ongoing">Ongoing</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
              <option value="rejected">Rejected</option>
            </select>
          )}
        </div>
      </div>

      {loading ? (
        <SkeletonList count={3} />
      ) : tab === "shifts" ? (
        shifts.length === 0 ? (
          <EmptyState
            icon={<HiOfficeBuilding className="w-6 h-6" />}
            title="No corporate fleet shifts assigned"
            description="Enterprise shift rosters assigned by corporate administrators appear here."
          />
        ) : (
          <div className="space-y-3.5">
            {shifts.map((shift) => (
              <div
                key={shift.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {shift.title}
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {shift.costCenter}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {shift.organizationName} • {new Date(shift.startDate).toLocaleDateString()} →{" "}
                    {new Date(shift.endDate).toLocaleDateString()} ({shift.dailyStartTime}–
                    {shift.dailyEndTime})
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Pickup: {shift.pickupLocation} • Days: {shift.daysOfWeek?.join(", ")}
                  </p>
                </div>
                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2">
                  <StatusBadge status={shift.status} kind="neutral" />
                  <span className="font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                    {formatINR(shift.totalAmount)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={<HiClipboardList className="w-6 h-6" />}
          title="No booking requests match this filter"
          description="Incoming trip bookings from customers will show up here."
        />
      ) : (
        <>
          <div className="space-y-3.5">
            {bookings.map((booking) => (
              <div
                key={booking._id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <Avatar
                      src={booking.user?.avatar}
                      name={booking.user?.name || "Rider"}
                      size="md"
                    />
                    <div>
                      <p className="text-base font-bold text-slate-900 dark:text-white">
                        {booking.user?.name || "Passenger"}
                      </p>
                      {booking.user?.phone && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {booking.user.phone}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {booking.hireType === "temporary" ? "Hourly / On-Demand" : "Daily / Monthly"}{" "}
                        • {new Date(booking.startDate).toLocaleString()}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {booking.pickupLocation}
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
                        {formatINR(booking.totalAmount)}
                      </p>
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-end justify-between gap-2.5">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={booking.status} kind="booking" />
                      {booking.paymentStatus && (
                        <StatusBadge status={booking.paymentStatus} kind="payment" />
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {booking.status === "pending" && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleAction(booking._id, "accepted")}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAction(booking._id, "rejected")}
                            className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Decline
                          </button>
                        </>
                      )}
                      {booking.status === "accepted" && (
                        <button
                          type="button"
                          onClick={() => handleAction(booking._id, "ongoing")}
                          className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Verify OTP & Start
                        </button>
                      )}
                      {booking.status === "ongoing" && (
                        <button
                          type="button"
                          onClick={() => handleAction(booking._id, "completed")}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Complete Trip
                        </button>
                      )}
                    </div>

                    <Link
                      to={`/bookings/${booking._id}`}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      View Details →
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <WindowedPagination
            page={page}
            pages={pagination.pages}
            onChange={setPage}
            accent="green"
          />
        </>
      )}

      <Modal
        open={!!otpTargetId}
        onClose={() => setOtpTargetId(null)}
        title="Verify Passenger Start OTP"
        subtitle="Enter the 4-digit OTP from the passenger's booking screen to begin the trip."
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleSubmitStartOtp} className="space-y-4">
          <input
            type="text"
            maxLength={4}
            required
            autoFocus
            value={otpCode}
            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
            placeholder="0000"
            className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-center tracking-[0.5em] font-mono text-2xl font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={submittingOtp || otpCode.length < 4}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {submittingOtp ? "Verifying..." : "Confirm & Start Trip"}
          </button>
        </form>
      </Modal>
    </div>
  );
}
