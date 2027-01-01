import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  HiStar,
  HiLocationMarker,
  HiClock,
  HiCurrencyRupee,
  HiBadgeCheck,
  HiCalendar,
  HiChat,
} from "react-icons/hi";
import { FaCar, FaLanguage } from "react-icons/fa";
import BackButton from "../components/BackButton";
import FavoriteButton from "../components/FavoriteButton";
import MapSelector, { LatLng } from "../components/MapSelector";
import Modal from "../components/Modal";
import Avatar from "../components/Avatar";
import { SkeletonProfile } from "../components/SkeletonLoader";
import api from "../api/axios";
import { hireTypes, formatINR, newIdempotencyKey, resolveAssetUrl } from "../utils/constants";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";

interface DriverReview {
  _id: string;
  rating: number;
  comment?: string;
  createdAt: string;
  user?: {
    name?: string;
  };
}

interface DriverData {
  _id: string;
  name: string;
  avatar?: { url?: string };
  locality?: string;
  nationality?: string;
  availability: "available" | "busy" | "offline";
  averageRating?: number;
  totalReviews?: number;
  experienceYears?: number;
  documentsVerified?: boolean;
  hourlyRate?: number;
  dailyRate?: number;
  vehicleTypes?: string[];
  languages?: string[];
  bio?: string;
}

interface PromoData {
  code: string;
  discountPercentage: number;
  maxDiscount: number;
}

export default function DriverProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [driver, setDriver] = useState<DriverData | null>(null);
  const [reviews, setReviews] = useState<DriverReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBooking, setShowBooking] = useState(false);
  const [bookingForm, setBookingForm] = useState({
    hireType: "temporary",
    startDate: "",
    endDate: "",
    pickupLocation: "",
    pickupCoordinates: null as LatLng | null,
    dropLocation: "",
    dropCoordinates: null as LatLng | null,
    stops: [] as string[],
    purpose: "",
    promoCode: "",
    isRecurring: false,
    recurringPattern: "none",
    recurringEndDate: "",
  });
  const [promoData, setPromoData] = useState<PromoData | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [messaging, setMessaging] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    const fetchData = async () => {
      setLoading(true);
      try {
        const [driverRes, reviewsRes] = await Promise.all([
          api.get(`/drivers/${id}`),
          api.get(`/reviews/driver/${id}`),
        ]);
        if (!active) return;
        setDriver(driverRes.data.driver);
        setReviews(reviewsRes.data.reviews || []);
      } catch {
        if (active) toast.error("Failed to load driver profile");
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchData();
    return () => {
      active = false;
    };
  }, [id]);

  const handleBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post(
        "/bookings",
        {
          driverId: id,
          ...bookingForm,
          startDate: bookingForm.startDate ? new Date(bookingForm.startDate).toISOString() : "",
          endDate: bookingForm.endDate ? new Date(bookingForm.endDate).toISOString() : "",
          recurringPattern: bookingForm.isRecurring ? bookingForm.recurringPattern : "none",
          recurringEndDate:
            bookingForm.isRecurring && bookingForm.recurringEndDate
              ? new Date(bookingForm.recurringEndDate).toISOString()
              : "",
          promoCode: promoData?.code || bookingForm.promoCode,
        },
        { headers: { "Idempotency-Key": newIdempotencyKey() } }
      );
      toast.success("Booking request sent");
      setShowBooking(false);
      navigate("/bookings");
    } catch (err: any) {
      if (err.response?.status === 409 && err.response?.data?.bookingId) {
        toast("You already have an active booking with this driver", { icon: "ℹ️" });
        navigate(`/bookings/${err.response.data.bookingId}`);
      } else {
        toast.error(err.response?.data?.message || "Booking failed");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const validatePromo = async () => {
    if (!bookingForm.promoCode) return;
    setValidatingPromo(true);
    try {
      const { data } = await api.post("/promos/validate", { code: bookingForm.promoCode });
      setPromoData(data.promo);
      toast.success("Promo applied");
    } catch (err: any) {
      setPromoData(null);
      toast.error(err.response?.data?.message || "Invalid promo code");
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleStartConversation = async () => {
    if (!user) {
      toast("Please sign in to message drivers", { icon: "🔒" });
      navigate("/user/login");
      return;
    }
    setMessaging(true);
    try {
      const { data } = await api.post("/messages/conversations", { recipientId: id });
      navigate(`/messages/${data.conversation._id}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not start conversation");
    } finally {
      setMessaging(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <BackButton to="/drivers" label="Back to Drivers" />
        <SkeletonProfile />
      </div>
    );
  }

  if (!driver) {
    return (
      <div className="max-w-4xl mx-auto">
        <BackButton to="/drivers" label="Back to Drivers" />
        <p className="text-center py-20 text-slate-500">Driver not found.</p>
      </div>
    );
  }

  const availabilityStyles: Record<string, string> = {
    available:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60",
    busy: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60",
    offline:
      "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700",
  };

  const billingUnits = (() => {
    if (!bookingForm.startDate) return { count: 0, label: "" };
    const start = new Date(bookingForm.startDate);
    const end = bookingForm.endDate ? new Date(bookingForm.endDate) : null;
    if (isNaN(start.getTime()) || (end && isNaN(end.getTime()))) return { count: 0, label: "" };
    if (end && end < start) return { count: 0, label: "" };
    if (bookingForm.hireType === "temporary") {
      const hours = end
        ? Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60)))
        : 1;
      return { count: hours, label: `${hours} hour(s) × ${formatINR(driver.hourlyRate)}/hr` };
    }
    const days = end
      ? Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)))
      : 30;
    return { count: days, label: `${days} day(s) × ${formatINR(driver.dailyRate)}/day` };
  })();

  const estimatedAmount =
    bookingForm.hireType === "temporary"
      ? billingUnits.count * (driver.hourlyRate || 0)
      : billingUnits.count * (driver.dailyRate || 0);

  const surgeMultiplier = (() => {
    if (!bookingForm.startDate) return 1;
    const hour = new Date(bookingForm.startDate).getHours();
    if ((hour >= 8 && hour <= 10) || (hour >= 17 && hour <= 19)) return 1.5;
    if (hour >= 23 || hour < 5) return 1.25;
    return 1;
  })();

  const estimatedWithSurge = estimatedAmount * surgeMultiplier;

  const finalEstimate = (() => {
    if (!promoData || estimatedWithSurge <= 0) return estimatedWithSurge;
    const rawDiscount = (estimatedWithSurge * promoData.discountPercentage) / 100;
    const cap = promoData.maxDiscount > 0 ? Math.min(rawDiscount, promoData.maxDiscount) : rawDiscount;
    return Math.max(0, estimatedWithSurge - cap);
  })();

  return (
    <div className="max-w-4xl mx-auto">
      <BackButton to="/drivers" label="Back to Drivers" />

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden mt-3">
        <div className="h-28 bg-slate-900 dark:bg-slate-950 border-b border-slate-800" />
        <div className="p-6 sm:p-8 -mt-12">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <Avatar
                src={resolveAssetUrl(driver.avatar)}
                name={driver.name}
                size="xl"
                className="ring-4 ring-white dark:ring-slate-900"
              />
              <div className="pb-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                    {driver.name}
                  </h1>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-semibold capitalize border ${
                      availabilityStyles[driver.availability] || availabilityStyles.available
                    }`}
                  >
                    {driver.availability}
                  </span>
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1">
                  <HiLocationMarker className="w-4 h-4" />
                  {driver.locality} {driver.nationality ? `• ${driver.nationality}` : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <FavoriteButton driverId={driver._id} />
              <button
                type="button"
                onClick={handleStartConversation}
                disabled={messaging}
                className="px-4 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer"
              >
                <HiChat className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Message
              </button>
              <button
                type="button"
                disabled={driver.availability !== "available"}
                onClick={() => {
                  if (!user) {
                    toast("Please sign in to create a booking", { icon: "🔒" });
                    navigate("/user/login");
                    return;
                  }
                  setShowBooking(true);
                }}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                <HiCalendar className="w-4 h-4" />
                {driver.availability === "available" ? "Book Chauffeur" : "Unavailable"}
              </button>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <Stat
              icon={<HiStar className="text-amber-500" />}
              label="Rating"
              value={`${driver.averageRating ? driver.averageRating.toFixed(1) : "New"} (${driver.totalReviews || 0})`}
            />
            <Stat
              icon={<HiClock />}
              label="Experience"
              value={`${driver.experienceYears || 0} yrs`}
            />
            <Stat
              icon={<HiBadgeCheck />}
              label="KYC Status"
              value={driver.documentsVerified ? "Verified" : "Pending"}
            />
            <Stat
              icon={<HiCurrencyRupee />}
              label="Rates"
              value={`${formatINR(driver.hourlyRate)}/hr • ${formatINR(driver.dailyRate)}/day`}
            />
          </div>

          <div className="mt-5 flex flex-wrap gap-2.5">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold">
              <FaCar className="text-blue-600 dark:text-blue-400" />
              {driver.vehicleTypes?.join(", ") || "All cars"}
            </span>
            <span className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold">
              <FaLanguage className="text-blue-600 dark:text-blue-400" />
              {driver.languages?.join(", ") || "English, Hindi"}
            </span>
          </div>

          {driver.bio && (
            <p className="mt-5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800 pt-5">
              {driver.bio}
            </p>
          )}
        </div>
      </div>

      {/* Reviews */}
      <div className="mt-8">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">
          Verified Rider Reviews ({reviews.length})
        </h2>
        {reviews.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No customer reviews submitted yet.
          </div>
        ) : (
          <div className="space-y-3">
            {reviews.map((review) => (
              <div
                key={review._id}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={review.user?.name || "Rider"} size="sm" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {review.user?.name || "Verified Rider"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <HiStar
                        key={i}
                        className={`w-4 h-4 ${
                          i < review.rating ? "text-amber-500" : "text-slate-200 dark:text-slate-700"
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {review.comment && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-2.5">
                    {review.comment}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Booking Modal */}
      <Modal
        open={showBooking}
        onClose={() => setShowBooking(false)}
        title={`Book ${driver.name}`}
        subtitle="Select schedule window, map pickup pin, and promo code if applicable."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleBooking} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Hire Type
            </label>
            <select
              value={bookingForm.hireType}
              onChange={(e) =>
                setBookingForm({ ...bookingForm, hireType: e.target.value, endDate: "" })
              }
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
            >
              {hireTypes.map((h) => (
                <option key={h.value} value={h.value}>
                  {h.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {bookingForm.hireType === "temporary" ? "Start Date & Time" : "Start Date"}
              </label>
              <input
                type={bookingForm.hireType === "temporary" ? "datetime-local" : "date"}
                required
                value={bookingForm.startDate}
                onChange={(e) => setBookingForm({ ...bookingForm, startDate: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                {bookingForm.hireType === "temporary" ? "End Date & Time" : "End Date (blank = 30d)"}
              </label>
              <input
                type={bookingForm.hireType === "temporary" ? "datetime-local" : "date"}
                min={bookingForm.startDate || undefined}
                value={bookingForm.endDate}
                onChange={(e) => setBookingForm({ ...bookingForm, endDate: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <MapSelector
            label="Pickup Location"
            value={bookingForm.pickupLocation}
            onChange={(v: string) => setBookingForm((prev) => ({ ...prev, pickupLocation: v }))}
            onCoordinatesChange={(coords) =>
              setBookingForm((prev) => ({ ...prev, pickupCoordinates: coords }))
            }
          />

          {bookingForm.stops.map((stop, index) => (
            <div key={index} className="flex items-end gap-2">
              <div className="flex-1">
                <MapSelector
                  label={`Stop ${index + 1}`}
                  value={stop}
                  onChange={(v: string) => {
                    const nextStops = [...bookingForm.stops];
                    nextStops[index] = v;
                    setBookingForm((prev) => ({ ...prev, stops: nextStops }));
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setBookingForm((prev) => ({
                    ...prev,
                    stops: prev.stops.filter((_, i) => i !== index),
                  }))
                }
                className="mb-4 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
              >
                Remove
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={() => setBookingForm((prev) => ({ ...prev, stops: [...prev.stops, ""] }))}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            + Add intermediate stop
          </button>

          <MapSelector
            label="Drop Location (optional)"
            value={bookingForm.dropLocation}
            onChange={(v: string) => setBookingForm((prev) => ({ ...prev, dropLocation: v }))}
            onCoordinatesChange={(coords) =>
              setBookingForm((prev) => ({ ...prev, dropCoordinates: coords }))
            }
          />

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={bookingForm.isRecurring}
                onChange={(e) =>
                  setBookingForm({
                    ...bookingForm,
                    isRecurring: e.target.checked,
                    ...(e.target.checked ? {} : { recurringPattern: "none", recurringEndDate: "" }),
                  })
                }
                className="w-4 h-4 text-blue-600 rounded"
              />
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Repeat this schedule
              </span>
            </label>

            {bookingForm.isRecurring && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Pattern
                  </label>
                  <select
                    value={bookingForm.recurringPattern}
                    onChange={(e) =>
                      setBookingForm({ ...bookingForm, recurringPattern: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none"
                  >
                    <option value="none">Select Pattern</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Until Date
                  </label>
                  <input
                    type="date"
                    required={bookingForm.isRecurring}
                    min={bookingForm.startDate?.slice(0, 10) || undefined}
                    value={bookingForm.recurringEndDate}
                    onChange={(e) =>
                      setBookingForm({ ...bookingForm, recurringEndDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Trip Purpose
            </label>
            <textarea
              required
              rows={2}
              value={bookingForm.purpose}
              onChange={(e) => setBookingForm({ ...bookingForm, purpose: e.target.value })}
              placeholder="e.g. Airport transfer, daily office commute, outstation round-trip"
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500 resize-none"
            />
          </div>

          {bookingForm.startDate && estimatedWithSurge > 0 && (
            <div className="p-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2.5">
              {surgeMultiplier > 1 && (
                <span className="inline-flex px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                  Peak Window Surge ({surgeMultiplier}x)
                </span>
              )}
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Estimated Fare
                  </span>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{billingUnits.label}</p>
                </div>
                <div className="text-right tabular-nums">
                  {promoData && (
                    <span className="text-xs text-slate-400 line-through mr-2">
                      {formatINR(estimatedWithSurge)}
                    </span>
                  )}
                  <span className="text-xl font-extrabold text-slate-900 dark:text-white">
                    {formatINR(finalEstimate)}
                  </span>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Promo code"
                  value={bookingForm.promoCode}
                  onChange={(e) =>
                    setBookingForm({ ...bookingForm, promoCode: e.target.value.toUpperCase() })
                  }
                  className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white outline-none"
                />
                <button
                  type="button"
                  onClick={validatePromo}
                  disabled={validatingPromo || !bookingForm.promoCode}
                  className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {validatingPromo ? "..." : "Apply"}
                </button>
              </div>
              {promoData && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  Applied {promoData.code}: {promoData.discountPercentage}% off (up to{" "}
                  {formatINR(promoData.maxDiscount)})
                </p>
              )}
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowBooking(false)}
              className="flex-1 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Dispatching..." : "Send Booking Request"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl">
      <span className="text-lg text-blue-600 dark:text-blue-400 shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{label}</p>
        <p className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate mt-0.5 tabular-nums">
          {value}
        </p>
      </div>
    </div>
  );
}
