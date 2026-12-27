import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  HiStar,
  HiCalendar,
  HiLocationMarker,
  HiUser,
  HiCash,
  HiCheckCircle,
  HiExclamation,
  HiPhone,
  HiKey,
} from "react-icons/hi";
import BackButton from "../components/BackButton";
import ConfirmDialog from "../components/ConfirmDialog";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import MapDisplay from "../components/MapDisplay";
import LiveLocationMap from "../components/LiveLocationMap";
import { SkeletonDetail } from "../components/SkeletonLoader";
import api from "../api/axios";
import { RAZORPAY_KEY_ID, formatINR, newIdempotencyKey } from "../utils/constants";
import { loadRazorpay } from "../utils/loadRazorpay";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import toast from "react-hot-toast";

interface PaymentFormProps {
  bookingId: string;
  amount: number;
  onSuccess: () => void;
  onCancel: () => void;
}

function PaymentForm({ bookingId, amount, onSuccess, onCancel }: PaymentFormProps) {
  const [processing, setProcessing] = useState(false);
  const [walletBalance, setWalletBalance] = useState(0);

  useEffect(() => {
    api
      .get("/wallet")
      .then((res) => setWalletBalance(res.data.balance || 0))
      .catch(() => {});
  }, []);

  const handleWalletPay = async () => {
    setProcessing(true);
    try {
      await api.post(
        "/payments/wallet-pay",
        { bookingId },
        { headers: { "Idempotency-Key": newIdempotencyKey() } }
      );
      toast.success("Paid using MyMate Wallet");
      onSuccess();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Wallet payment failed");
      setProcessing(false);
    }
  };

  const handlePayOnline = async () => {
    setProcessing(true);
    try {
      const { data } = await api.post(
        "/payments/create-order",
        { bookingId },
        { headers: { "Idempotency-Key": newIdempotencyKey() } }
      );
      const checkoutKey = data.keyId || RAZORPAY_KEY_ID;
      if (!checkoutKey) {
        toast.error("Online Razorpay gateway is not configured on this server. Use Wallet pay instead.");
        setProcessing(false);
        return;
      }

      await loadRazorpay();
      if (!window.Razorpay) throw new Error("Razorpay unavailable");

      const options = {
        key: checkoutKey,
        amount: Math.round(amount * 100),
        currency: "INR",
        name: "MyMate",
        description: "Escrowed Chauffeur Booking Payment",
        order_id: data.orderId,
        handler: async (response: any) => {
          try {
            await api.post(
              "/payments/verify",
              {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
              { headers: { "Idempotency-Key": newIdempotencyKey() } }
            );
            toast.success("Payment verified and escrowed");
            onSuccess();
          } catch (err: any) {
            toast.error(err.response?.data?.message || "Payment verification failed");
            setProcessing(false);
          }
        },
        modal: {
          ondismiss: () => {
            setProcessing(false);
            toast("Checkout closed", { icon: "ℹ️" });
          },
        },
        theme: { color: "#2563eb" },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (resp: any) => {
        toast.error(resp.error?.description || "Payment failed");
        setProcessing(false);
      });
      rzp.open();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          "Could not initialize Razorpay checkout"
      );
      setProcessing(false);
    }
  };

  return (
    <div className="mt-6 p-5 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800/60">
      <p className="text-sm text-slate-700 dark:text-slate-200 mb-4">
        Escrow payment of <strong className="tabular-nums">{formatINR(amount)}</strong> — funds release to the chauffeur only once your trip completes.
      </p>
      <div className="flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          onClick={handleWalletPay}
          disabled={processing || walletBalance < amount}
          className="flex-1 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-45 transition-colors cursor-pointer"
        >
          {walletBalance >= amount
            ? `Pay via Wallet (${formatINR(walletBalance)})`
            : `Wallet Insufficient (${formatINR(walletBalance)})`}
        </button>
        <button
          type="button"
          onClick={handlePayOnline}
          disabled={processing}
          className="flex-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
        >
          {processing ? "Processing..." : "Pay Online (Razorpay)"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={processing}
          className="px-4 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

const STATUS_FLOW = ["pending", "accepted", "ongoing", "completed"];

function StatusTimeline({ status }: { status: string }) {
  const currentIndex = STATUS_FLOW.indexOf(status);
  const isCancelled = status === "cancelled" || status === "rejected";

  return (
    <div className="flex items-center justify-between">
      {STATUS_FLOW.map((step, i) => {
        const done = !isCancelled && i < currentIndex;
        const active = !isCancelled && i === currentIndex;
        return (
          <div key={step} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                  done
                    ? "bg-emerald-600 text-white"
                    : active
                    ? "bg-blue-600 text-white ring-4 ring-blue-100 dark:ring-blue-950"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-400"
                }`}
              >
                {done ? "✓" : i + 1}
              </div>
              <span
                className={`text-xs mt-1.5 capitalize ${
                  active || done
                    ? "font-semibold text-slate-800 dark:text-slate-200"
                    : "text-slate-400"
                }`}
              >
                {step}
              </span>
            </div>
            {i < STATUS_FLOW.length - 1 && (
              <div
                className={`flex-1 h-0.5 mx-2 -mt-5 ${
                  done ? "bg-emerald-600" : "bg-slate-200 dark:bg-slate-800"
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

interface BookingReview {
  rating: number;
  comment?: string;
}

export default function BookingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { role } = useAuth();
  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [existingReview, setExistingReview] = useState<BookingReview | null>(null);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: "" });
  const [showReview, setShowReview] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [showStartOtpModal, setShowStartOtpModal] = useState(false);
  const [startOtpInput, setStartOtpInput] = useState("");
  const [startingTrip, setStartingTrip] = useState(false);
  const [sosAlert, setSosAlert] = useState<any>(null);
  const [showSosModal, setShowSosModal] = useState(false);
  const [sosReason, setSosReason] = useState("Medical Emergency");
  const [triggeringSos, setTriggeringSos] = useState(false);
  const { socket, isConnected } = useSocket() || {};

  useEffect(() => {
    if (!id || !socket) return;

    socket.emit("join_booking", { bookingId: id });

    const handleUpdate = (updatedBooking: any) => {
      if (updatedBooking?._id === id) {
        setBooking((prev: any) => ({ ...prev, ...updatedBooking }));
      }
    };

    const handleSOS = (alert: any) => {
      if (alert?.bookingId === id) {
        setSosAlert(alert);
        toast.error("EMERGENCY SOS ALERT ACTIVATED FOR THIS TRIP", { duration: 10000 });
      }
    };

    socket.on("booking_update", handleUpdate);
    socket.on("emergency_sos_alert", handleSOS);

    return () => {
      socket.off("booking_update", handleUpdate);
      socket.off("emergency_sos_alert", handleSOS);
      socket.emit("leave_booking", { bookingId: id });
    };
  }, [id, socket]);

  useEffect(() => {
    let watchId: number | null = null;
    if (role === "driver" && booking?.status === "ongoing" && socket) {
      if ("geolocation" in navigator) {
        watchId = navigator.geolocation.watchPosition(
          (position) => {
            socket.emit("location_update", {
              bookingId: id,
              lat: position.coords.latitude,
              lng: position.coords.longitude,
              heading: position.coords.heading || 0,
            });
          },
          () => {},
          { enableHighAccuracy: true, maximumAge: 10000, timeout: 5000 }
        );
      }
    }
    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, [role, booking?.status, socket, id]);

  useEffect(() => {
    let active = true;
    const fetchBooking = async () => {
      try {
        const { data } = await api.get(`/bookings/${id}`);
        if (!active) return;
        setBooking(data.booking);

        if (data.booking.status === "completed" && role === "user") {
          try {
            const { data: reviewData } = await api.get(`/reviews/booking/${id}`);
            if (active) setExistingReview(reviewData.review);
          } catch {
            // Optional check
          }
        }
      } catch {
        if (active) toast.error("Failed to load booking details");
      } finally {
        if (active) setLoading(false);
      }
    };
    if (id) fetchBooking();
    return () => {
      active = false;
    };
  }, [id, role]);

  const handleStatusUpdate = async (status: string, otp?: string) => {
    if (status === "cancelled") {
      setConfirmCancel(true);
      return;
    }
    if (status === "ongoing" && role === "driver" && !otp) {
      setShowStartOtpModal(true);
      return;
    }
    try {
      const { data } = await api.put(`/bookings/${id}/status`, { status, otp });
      setBooking(data.booking);
      toast.success(`Booking marked ${status}`);
      if (status === "ongoing") {
        setShowStartOtpModal(false);
        setStartOtpInput("");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update status");
    }
  };

  const handleStartTripWithOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startOtpInput.trim()) return;
    setStartingTrip(true);
    await handleStatusUpdate("ongoing", startOtpInput.trim());
    setStartingTrip(false);
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      const { data } = await api.put(`/bookings/${id}/status`, { status: "cancelled" });
      setBooking(data.booking);
      toast.success(
        booking?.paymentStatus === "paid"
          ? "Booking cancelled and refunded to your wallet"
          : "Booking cancelled"
      );
      setConfirmCancel(false);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to cancel");
    } finally {
      setCancelling(false);
    }
  };

  const handlePaymentSuccess = () => {
    setShowPayment(false);
    setBooking((prev: any) => ({ ...prev, paymentStatus: "paid" }));
  };

  const handleReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReview(true);
    try {
      const { data } = await api.post("/reviews", {
        bookingId: id,
        driverId: booking.driver?._id || booking.driverId,
        ...reviewForm,
      });
      toast.success("Review submitted");
      setExistingReview(data.review);
      setShowReview(false);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to submit review");
    } finally {
      setSubmittingReview(false);
    }
  };

  const downloadBlobFile = async (endpoint: string, filename: string) => {
    try {
      const response = await api.get(endpoint, { responseType: "blob" });
      const contentType = response.headers?.["content-type"];
      const blob = contentType
        ? new Blob([response.data], { type: String(contentType) })
        : new Blob([response.data]);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", filename);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error(`Failed to download ${filename}`);
    }
  };

  const handleTriggerSos = async () => {
    setTriggeringSos(true);
    let lat = 0;
    let lng = 0;
    if ("geolocation" in navigator) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            timeout: 3000,
            enableHighAccuracy: true,
          });
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } catch {
        // Optional GPS capture
      }
    }

    try {
      const { data } = await api.post(`/bookings/${id}/sos`, {
        reason: sosReason,
        lat,
        lng,
        locality: booking?.pickupLocation || "",
      });
      toast.error("Emergency SOS alert dispatched to Security Desk", { duration: 8000 });
      setSosAlert(data.incident);
      setShowSosModal(false);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to trigger SOS alert");
    } finally {
      setTriggeringSos(false);
    }
  };

  const backTo =
    role === "driver" ? "/driver/bookings" : role === "admin" ? "/admin/bookings" : "/bookings";

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto">
        <BackButton to={backTo} label="Back to Bookings" />
        <SkeletonDetail />
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="max-w-3xl mx-auto">
        <BackButton to={backTo} label="Back to Bookings" />
        <p className="text-center py-20 text-slate-500">Booking not found.</p>
      </div>
    );
  }

  const canReview =
    role === "user" &&
    booking.status === "completed" &&
    booking.paymentStatus === "paid" &&
    !existingReview;

  return (
    <div className="max-w-3xl mx-auto">
      <BackButton to={backTo} label="Back to Bookings" />

      {(sosAlert || booking.sosTriggered) && (
        <div className="mb-6 p-5 bg-rose-600 text-white rounded-2xl border border-rose-500 flex items-start gap-3.5">
          <HiExclamation className="w-6 h-6 shrink-0 mt-0.5" />
          <div className="flex-1 text-sm">
            <p className="font-bold text-base">Emergency SOS Active for This Trip</p>
            <p className="text-rose-100 text-xs mt-1">
              Live telemetry and trip details have been flagged with our 24/7 Operations & Safety Desk.
            </p>
            <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold bg-rose-700/80 px-3 py-2 rounded-lg">
              <span>National Emergency: 112</span>
              <span>Police: 100</span>
              <span>Ambulance: 102</span>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 mb-5 mt-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Booking Details
          </h1>
          <p className="font-mono text-xs text-slate-400 mt-0.5">ID: {booking._id}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {["accepted", "ongoing"].includes(booking.status) && role !== "admin" && (
            <button
              type="button"
              onClick={() => setShowSosModal(true)}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              Emergency SOS
            </button>
          )}
          {!isConnected && booking.status === "ongoing" && (
            <span className="px-2.5 py-1 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-md text-xs font-semibold">
              Reconnecting telemetry...
            </span>
          )}
          <button
            type="button"
            onClick={() => downloadBlobFile(`/bookings/${id}/calendar`, `booking-${id}.ics`)}
            className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            + Calendar
          </button>
          {booking.status === "completed" && booking.paymentStatus === "paid" && (
            <button
              type="button"
              onClick={() => downloadBlobFile(`/bookings/${id}/invoice`, `invoice-${id}.pdf`)}
              className="px-3 py-1.5 border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 rounded-lg text-xs font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
            >
              PDF Invoice
            </button>
          )}
          <StatusBadge status={booking.status} kind="booking" />
          <StatusBadge status={booking.paymentStatus} kind="payment" />
        </div>
      </div>

      {/* Customer Start-Trip OTP Banner */}
      {role === "user" && booking.status === "accepted" && booking.startOtp && (
        <div className="mb-5 p-4 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 rounded-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <HiKey className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Share Start OTP at Pickup
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Give this code to {booking.driver?.name || "your chauffeur"} only when your ride begins.
              </p>
            </div>
          </div>
          <span className="font-mono text-2xl font-extrabold tracking-[0.25em] px-4 py-1.5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-700 rounded-xl text-blue-700 dark:text-blue-300 tabular-nums">
            {booking.startOtp}
          </span>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8">
        <div className="mb-8">
          <StatusTimeline status={booking.status} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Detail
            icon={<HiUser />}
            label={role === "driver" ? "Customer" : "Chauffeur"}
            value={role === "driver" ? booking.user?.name : booking.driver?.name}
          />
          <Detail
            icon={<HiCalendar />}
            label="Hire Type"
            value={booking.hireType === "temporary" ? "Hourly / On-Demand" : "Daily / Monthly"}
          />
          <Detail
            icon={<HiCalendar />}
            label="Start"
            value={new Date(booking.startDate).toLocaleString()}
          />
          {booking.endDate && (
            <Detail
              icon={<HiCalendar />}
              label="End"
              value={new Date(booking.endDate).toLocaleString()}
            />
          )}
          <Detail icon={<HiLocationMarker />} label="Pickup" value={booking.pickupLocation} />
          {booking.dropLocation && (
            <Detail icon={<HiLocationMarker />} label="Drop" value={booking.dropLocation} />
          )}
          <Detail
            icon={<HiCash />}
            label="Total Fare"
            value={<span className="tabular-nums font-bold">{formatINR(booking.totalAmount)}</span>}
          />
          {booking.cancellationReason && (
            <Detail icon={<HiCash />} label="Cancellation Reason" value={booking.cancellationReason} />
          )}
        </div>

        {booking.purpose && (
          <div className="mt-5 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 rounded-xl">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
              Trip Purpose
            </p>
            <p className="text-sm text-slate-800 dark:text-slate-200">{booking.purpose}</p>
          </div>
        )}

        {booking.status === "ongoing" ? (
          <div className="mt-6 h-[380px]">
            <LiveLocationMap
              bookingId={id!}
              initialLat={booking.pickupCoordinates?.lat}
              initialLng={booking.pickupCoordinates?.lng}
            />
          </div>
        ) : (
          <MapDisplay
            pickupLocation={booking.pickupLocation}
            dropLocation={booking.dropLocation}
            pickupCoordinates={booking.pickupCoordinates}
            dropCoordinates={booking.dropCoordinates}
            stops={booking.stops}
          />
        )}

        <div className="mt-7 flex flex-wrap gap-3">
          {role === "driver" && booking.status === "pending" && (
            <>
              <button
                type="button"
                onClick={() => handleStatusUpdate("accepted")}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold cursor-pointer"
              >
                Accept Booking
              </button>
              <button
                type="button"
                onClick={() => handleStatusUpdate("rejected")}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold cursor-pointer"
              >
                Reject
              </button>
            </>
          )}
          {role === "driver" && booking.status === "accepted" && (
            <button
              type="button"
              onClick={() => handleStatusUpdate("ongoing")}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold cursor-pointer"
            >
              Verify OTP & Start Trip
            </button>
          )}
          {role === "driver" && booking.status === "ongoing" && (
            <button
              type="button"
              onClick={() => handleStatusUpdate("completed")}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold cursor-pointer"
            >
              Complete Trip
            </button>
          )}
          {(role === "user" || role === "driver") &&
            (booking.status === "pending" || booking.status === "accepted") && (
              <button
                type="button"
                onClick={() => handleStatusUpdate("cancelled")}
                className="px-5 py-2.5 border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl text-sm font-semibold cursor-pointer"
              >
                Cancel Booking
              </button>
            )}
          {role === "user" &&
            ["accepted", "ongoing", "completed"].includes(booking.status) &&
            booking.paymentStatus === "pending" && (
              <button
                type="button"
                onClick={() => setShowPayment(true)}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold cursor-pointer tabular-nums"
              >
                Pay {formatINR(booking.totalAmount)}
              </button>
            )}
          {canReview && !showReview && (
            <button
              type="button"
              onClick={() => setShowReview(true)}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-semibold cursor-pointer"
            >
              Rate & Review
            </button>
          )}
          {(role === "user" || role === "driver") && (
            <button
              type="button"
              onClick={() => {
                const recipientId = role === "user" ? booking.driver?._id : booking.user?._id;
                if (!recipientId) return;
                api
                  .post("/messages/conversations", { recipientId })
                  .then(({ data }) => navigate(`/messages/${data.conversation._id}`))
                  .catch((err) =>
                    toast.error(err.response?.data?.message || "Could not start conversation")
                  );
              }}
              className="px-5 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Open Chat
            </button>
          )}
        </div>

        {showPayment && (
          <PaymentForm
            bookingId={id!}
            amount={booking.totalAmount}
            onSuccess={handlePaymentSuccess}
            onCancel={() => setShowPayment(false)}
          />
        )}
      </div>

      {existingReview && !showReview && (
        <div className="mt-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
          <div className="flex items-center gap-2 mb-3">
            <HiCheckCircle className="w-5 h-5 text-emerald-500" />
            <h3 className="font-bold text-slate-900 dark:text-white">Your Review</h3>
          </div>
          <div className="flex items-center gap-1 mb-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <HiStar
                key={i}
                className={`w-5 h-5 ${
                  i < existingReview.rating ? "text-amber-500" : "text-slate-200 dark:text-slate-700"
                }`}
              />
            ))}
          </div>
          {existingReview.comment && (
            <p className="text-slate-600 dark:text-slate-300 text-sm">{existingReview.comment}</p>
          )}
        </div>
      )}

      {showReview && (
        <form
          onSubmit={handleReview}
          className="mt-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6"
        >
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-4">
            Rate Your Trip
          </h3>
          <div className="flex items-center gap-1 mb-4">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setReviewForm({ ...reviewForm, rating: star })}
                className="cursor-pointer"
              >
                <HiStar
                  className={`w-7 h-7 ${
                    star <= reviewForm.rating
                      ? "text-amber-500"
                      : "text-slate-300 dark:text-slate-700"
                  }`}
                />
              </button>
            ))}
          </div>
          <textarea
            value={reviewForm.comment}
            onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
            placeholder="Share feedback on punctuality, driving smoothness, and professionalism..."
            rows={3}
            className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500 resize-none"
          />
          <div className="flex gap-3 mt-3">
            <button
              type="button"
              onClick={() => setShowReview(false)}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingReview}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submittingReview ? "Submitting..." : "Submit Review"}
            </button>
          </div>
        </form>
      )}

      {/* Driver Start-Trip OTP Modal */}
      <Modal
        open={showStartOtpModal}
        onClose={() => setShowStartOtpModal(false)}
        title="Verify Passenger Start OTP"
        subtitle="Ask the rider for the 4-digit OTP displayed on their booking page."
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleStartTripWithOtp} className="space-y-4">
          <input
            type="text"
            maxLength={4}
            required
            autoFocus
            value={startOtpInput}
            onChange={(e) => setStartOtpInput(e.target.value.replace(/\D/g, ""))}
            placeholder="0000"
            className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-center tracking-[0.5em] font-mono text-2xl font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={startingTrip || startOtpInput.length < 4}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {startingTrip ? "Starting trip..." : "Start Trip Now"}
          </button>
        </form>
      </Modal>

      {/* Emergency SOS Modal */}
      <Modal
        open={showSosModal}
        onClose={() => setShowSosModal(false)}
        title="Emergency SOS Dispatch"
        subtitle="Alerts our 24/7 Operations Desk with live GPS & trip identity."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Reason for Emergency
            </label>
            <select
              value={sosReason}
              onChange={(e) => setSosReason(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-rose-500"
            >
              <option value="Medical Emergency">Medical Emergency</option>
              <option value="Threat / Hostile Altercation">Threat / Hostile Altercation</option>
              <option value="Suspicious Route / Safety Issue">Suspicious Route / Safety Issue</option>
              <option value="Vehicle Breakdown on Highway">Vehicle Breakdown on Highway</option>
              <option value="Accident / Collision">Accident / Collision</option>
              <option value="Other Emergency">Other Emergency</option>
            </select>
          </div>

          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-800/60 text-xs text-rose-800 dark:text-rose-200 space-y-1">
            <p className="font-bold">Trip Metadata Included</p>
            <p>Driver: {booking.driver?.name || "Assigned Chauffeur"}</p>
            <p>Pickup: {booking.pickupLocation}</p>
            {booking.dropLocation && <p>Drop: {booking.dropLocation}</p>}
          </div>

          <button
            type="button"
            disabled={triggeringSos}
            onClick={handleTriggerSos}
            className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-sm disabled:opacity-50 cursor-pointer"
          >
            {triggeringSos ? "Dispatching SOS..." : "Broadcast Emergency SOS"}
          </button>

          <div className="text-center">
            <a
              href="tel:112"
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <HiPhone className="w-3.5 h-3.5" /> Call National Emergency (112)
            </a>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel Booking"
        message={
          booking?.paymentStatus === "paid"
            ? "Are you sure you want to cancel? Your paid fare will be refunded automatically to your MyMate wallet."
            : "Are you sure you want to cancel this booking?"
        }
        confirmLabel="Yes, Cancel"
        variant="danger"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setConfirmCancel(false)}
      />
    </div>
  );
}

function Detail({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
        <p className="font-semibold text-slate-900 dark:text-white text-sm truncate mt-0.5">
          {value}
        </p>
      </div>
    </div>
  );
}
