import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios";
import { useSocket } from "../context/SocketContext";
import { formatINR } from "../utils/constants";
import toast from "react-hot-toast";
import {
  HiExclamation,
  HiCash,
  HiCheckCircle,
  HiXCircle,
  HiRefresh,
  HiLocationMarker,
  HiPhone,
  HiShieldCheck,
} from "react-icons/hi";

interface Incident {
  id: string;
  bookingId: string;
  triggeredByModel: "User" | "Driver";
  riderName?: string;
  riderPhone?: string;
  driverName?: string;
  driverPhone?: string;
  vehicleNumber?: string;
  vehicleModel?: string;
  coordinates?: [number, number];
  locality?: string;
  reason: string;
  status: "triggered" | "acknowledged" | "dispatched" | "resolved";
  adminNotes?: string;
  createdAt: string;
  resolvedAt?: string;
}

interface PayoutRequest {
  id: string;
  driverId: string;
  driverName?: string;
  driverPhone?: string;
  amount: number;
  method: "upi" | "bank_transfer";
  upiId?: string;
  accountNumber?: string;
  ifscCode?: string;
  accountHolder?: string;
  referenceId: string;
  status: "pending" | "processing" | "processed" | "rejected" | "failed";
  failureReason?: string;
  netDisbursed: number;
  createdAt: string;
  processedAt?: string;
}

export default function AdminOperationsPage() {
  const { socket, isConnected } = useSocket() || {};
  const [activeTab, setActiveTab] = useState<"sos" | "payouts">("sos");

  // Incidents state
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [incidentFilter, setIncidentFilter] = useState<string>("");
  const [loadingIncidents, setLoadingIncidents] = useState(true);
  const [notesByIncident, setNotesByIncident] = useState<Record<string, string>>({});
  const [updatingIncidentId, setUpdatingIncidentId] = useState<string | null>(null);

  // Payouts state
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [payoutFilter, setPayoutFilter] = useState<string>("");
  const [loadingPayouts, setLoadingPayouts] = useState(true);
  const [rejectReasonByPayout, setRejectReasonByPayout] = useState<Record<string, string>>({});
  const [updatingPayoutId, setUpdatingPayoutId] = useState<string | null>(null);

  const fetchIncidents = useCallback(async () => {
    setLoadingIncidents(true);
    try {
      const qs = incidentFilter ? `?status=${encodeURIComponent(incidentFilter)}&limit=50` : "?limit=50";
      const { data } = await api.get(`/admin/incidents${qs}`);
      setIncidents(data.incidents || []);
    } catch {
      toast.error("Failed to fetch emergency SOS incidents");
    } finally {
      setLoadingIncidents(false);
    }
  }, [incidentFilter]);

  const fetchPayouts = useCallback(async () => {
    setLoadingPayouts(true);
    try {
      const qs = payoutFilter ? `?status=${encodeURIComponent(payoutFilter)}&limit=50` : "?limit=50";
      const { data } = await api.get(`/admin/payouts${qs}`);
      setPayouts(data.payouts || []);
    } catch {
      toast.error("Failed to fetch driver payout queue");
    } finally {
      setLoadingPayouts(false);
    }
  }, [payoutFilter]);

  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  useEffect(() => {
    fetchPayouts();
  }, [fetchPayouts]);

  // Real-time SOS Emergency Stream subscribed to admin_incidents room
  useEffect(() => {
    if (!socket) return;

    const handleEmergencyAlert = (payload: any) => {
      toast.error(
        `SOS ALERT: ${payload.reason || "Emergency"} (${payload.riderName || "Trip"})`,
        { duration: 10000 }
      );
      setActiveTab("sos");
      fetchIncidents();
    };

    socket.on("emergency_sos_alert", handleEmergencyAlert);
    return () => {
      socket.off("emergency_sos_alert", handleEmergencyAlert);
    };
  }, [socket, fetchIncidents]);

  const handleUpdateIncident = async (
    incidentId: string,
    status: "acknowledged" | "dispatched" | "resolved"
  ) => {
    setUpdatingIncidentId(incidentId);
    try {
      const adminNotes = notesByIncident[incidentId] || "";
      await api.put(`/admin/incidents/${incidentId}/resolve`, { status, adminNotes });
      toast.success(`Incident marked as ${status}`);
      fetchIncidents();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update incident");
    } finally {
      setUpdatingIncidentId(null);
    }
  };

  const handleUpdatePayout = async (payoutId: string, status: "processed" | "rejected") => {
    setUpdatingPayoutId(payoutId);
    try {
      const failureReason =
        status === "rejected"
          ? rejectReasonByPayout[payoutId]?.trim() || "Rejected by administrator review"
          : undefined;
      await api.put(`/admin/payouts/${payoutId}/status`, { status, failureReason });
      toast.success(
        status === "processed"
          ? "Payout approved & disbursed"
          : "Payout rejected & amount refunded to driver wallet"
      );
      fetchPayouts();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update payout status");
    } finally {
      setUpdatingPayoutId(null);
    }
  };

  const activeSosCount = incidents.filter((i) => i.status !== "resolved").length;
  const pendingPayoutCount = payouts.filter((p) => p.status === "pending" || p.status === "processing").length;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-gray-900 dark:text-white tracking-tight">
            <span className="text-purple-600">Operations</span> & Safety Desk
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Real-time in-ride SOS incident dispatch and high-value driver payout approvals.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
              isConnected
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                : "bg-amber-50 text-amber-700 border-amber-200"
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${isConnected ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
            {isConnected ? "Live SOS Stream Active" : "Socket Reconnecting"}
          </span>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap gap-2 bg-white dark:bg-gray-900 p-1.5 rounded-2xl border border-gray-100 dark:border-gray-800 w-fit shadow-sm">
        <button
          onClick={() => setActiveTab("sos")}
          className={`px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === "sos"
              ? "bg-red-600 text-white shadow-md shadow-red-600/20"
              : "text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
          }`}
        >
          <HiExclamation className="w-4 h-4" />
          Live SOS Incidents
          {activeSosCount > 0 && (
            <span className="px-2 py-0.5 text-xs rounded-full bg-white/20 font-black">
              {activeSosCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("payouts")}
          className={`px-4 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
            activeTab === "payouts"
              ? "bg-purple-600 text-white shadow-md shadow-purple-600/20"
              : "text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
          }`}
        >
          <HiCash className="w-4 h-4" />
          Driver Payout Queue
          {pendingPayoutCount > 0 && (
            <span className="px-2 py-0.5 text-xs rounded-full bg-amber-400 text-gray-900 font-black">
              {pendingPayoutCount}
            </span>
          )}
        </button>
      </div>

      {/* Tab 1: Live SOS Incident Queue */}
      {activeTab === "sos" && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {[
                { val: "", label: "All Incidents" },
                { val: "triggered", label: "Triggered" },
                { val: "acknowledged", label: "Acknowledged" },
                { val: "dispatched", label: "Dispatched" },
                { val: "resolved", label: "Resolved" },
              ].map((opt) => (
                <button
                  key={opt.val}
                  onClick={() => setIncidentFilter(opt.val)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    incidentFilter === opt.val
                      ? "bg-gray-900 text-white dark:bg-purple-600"
                      : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 hover:bg-gray-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              onClick={fetchIncidents}
              className="px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5 cursor-pointer"
            >
              <HiRefresh className={`w-4 h-4 ${loadingIncidents ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {loadingIncidents ? (
            <div className="py-12 text-center text-gray-400 animate-pulse">Loading SOS incidents...</div>
          ) : incidents.length === 0 ? (
            <div className="py-14 text-center bg-gray-50 dark:bg-gray-800/40 rounded-2xl">
              <HiShieldCheck className="w-12 h-12 text-emerald-500 mx-auto mb-2" />
              <p className="font-bold text-gray-800 dark:text-white">No SOS incidents in this queue</p>
              <p className="text-xs text-gray-500 mt-1">All active trips are operating safely.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {incidents.map((inc) => {
                const lng = inc.coordinates?.[0] ?? 0;
                const lat = inc.coordinates?.[1] ?? 0;
                const hasCoords = lat !== 0 || lng !== 0;

                return (
                  <div
                    key={inc.id}
                    className={`rounded-2xl border p-5 space-y-4 ${
                      inc.status === "triggered"
                        ? "border-red-300 bg-red-50/50 dark:bg-red-950/20 dark:border-red-900/60"
                        : "border-gray-200 dark:border-gray-800 bg-gray-50/40 dark:bg-gray-800/30"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-black uppercase ${
                              inc.status === "triggered"
                                ? "bg-red-600 text-white animate-pulse"
                                : inc.status === "dispatched"
                                ? "bg-amber-500 text-white"
                                : inc.status === "acknowledged"
                                ? "bg-blue-600 text-white"
                                : "bg-emerald-600 text-white"
                            }`}
                          >
                            {inc.status}
                          </span>
                          <span className="text-xs font-semibold text-gray-500">
                            Triggered by {inc.triggeredByModel} &middot; {new Date(inc.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <h3 className="text-lg font-extrabold text-gray-900 dark:text-white mt-1.5">
                          {inc.reason}
                        </h3>
                      </div>

                      <Link
                        to={`/bookings/${inc.bookingId}`}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        Inspect Trip #{inc.bookingId.slice(-6)}
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-white dark:bg-gray-900 p-3.5 rounded-xl border border-gray-100 dark:border-gray-800">
                      <div>
                        <span className="text-gray-400 block">Rider</span>
                        <strong className="text-gray-900 dark:text-white">{inc.riderName || "N/A"}</strong>
                        {inc.riderPhone && (
                          <a href={`tel:${inc.riderPhone}`} className="flex items-center gap-1 text-blue-600 mt-0.5">
                            <HiPhone className="w-3.5 h-3.5" /> {inc.riderPhone}
                          </a>
                        )}
                      </div>
                      <div>
                        <span className="text-gray-400 block">Chauffeur / Vehicle</span>
                        <strong className="text-gray-900 dark:text-white">{inc.driverName || "N/A"}</strong>
                        <p className="text-gray-500">
                          {inc.driverPhone || ""} {inc.vehicleNumber ? `• ${inc.vehicleNumber}` : ""}
                        </p>
                      </div>
                      <div>
                        <span className="text-gray-400 block">GPS Telemetry</span>
                        <p className="text-gray-700 dark:text-gray-300 truncate">{inc.locality || "Live Pin"}</p>
                        {hasCoords && (
                          <a
                            href={`https://maps.google.com/?q=${lat},${lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-red-600 font-bold hover:underline mt-0.5"
                          >
                            <HiLocationMarker className="w-3.5 h-3.5" /> {lat.toFixed(4)}, {lng.toFixed(4)} ↗
                          </a>
                        )}
                      </div>
                    </div>

                    {inc.status !== "resolved" ? (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={notesByIncident[inc.id] ?? inc.adminNotes ?? ""}
                          onChange={(e) =>
                            setNotesByIncident((prev) => ({ ...prev, [inc.id]: e.target.value }))
                          }
                          placeholder="Add security dispatch or resolution notes..."
                          className="flex-1 px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <div className="flex gap-2 flex-wrap">
                          {inc.status === "triggered" && (
                            <button
                              disabled={updatingIncidentId === inc.id}
                              onClick={() => handleUpdateIncident(inc.id, "acknowledged")}
                              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              Acknowledge
                            </button>
                          )}
                          {inc.status !== "dispatched" && (
                            <button
                              disabled={updatingIncidentId === inc.id}
                              onClick={() => handleUpdateIncident(inc.id, "dispatched")}
                              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              Dispatch Team
                            </button>
                          )}
                          <button
                            disabled={updatingIncidentId === inc.id}
                            onClick={() => handleUpdateIncident(inc.id, "resolved")}
                            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Mark Resolved
                          </button>
                        </div>
                      </div>
                    ) : (
                      inc.adminNotes && (
                        <p className="text-xs text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-900 px-3 py-2 rounded-xl border border-gray-100 dark:border-gray-800">
                          <strong>Resolution Note:</strong> {inc.adminNotes}
                        </p>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Driver Payout Approval Queue */}
      {activeTab === "payouts" && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {[
                { val: "", label: "All Payouts" },
                { val: "pending", label: "Pending Review (> ₹10k)" },
                { val: "processed", label: "Processed" },
                { val: "rejected", label: "Rejected / Refunded" },
              ].map((opt) => (
                <button
                  key={opt.val}
                  onClick={() => setPayoutFilter(opt.val)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    payoutFilter === opt.val
                      ? "bg-gray-900 text-white dark:bg-purple-600"
                      : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 hover:bg-gray-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              onClick={fetchPayouts}
              className="px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5 cursor-pointer"
            >
              <HiRefresh className={`w-4 h-4 ${loadingPayouts ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {loadingPayouts ? (
            <div className="py-12 text-center text-gray-400 animate-pulse">Loading payout requests...</div>
          ) : payouts.length === 0 ? (
            <div className="py-14 text-center bg-gray-50 dark:bg-gray-800/40 rounded-2xl">
              <HiCash className="w-12 h-12 text-purple-400 mx-auto mb-2" />
              <p className="font-bold text-gray-800 dark:text-white">No payout records found</p>
              <p className="text-xs text-gray-500 mt-1">
                Withdrawals over ₹10,000 appear here for administrative authorization.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {payouts.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-gray-200 dark:border-gray-800 p-5 flex flex-col gap-4 bg-gray-50/40 dark:bg-gray-800/30"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                            p.status === "processed"
                              ? "bg-emerald-100 text-emerald-700"
                              : p.status === "rejected" || p.status === "failed"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {p.status}
                        </span>
                        <span className="font-mono text-xs text-gray-500">{p.referenceId}</span>
                      </div>
                      <h3 className="text-base font-extrabold text-gray-900 dark:text-white mt-1">
                        {p.driverName || "Driver"} &middot;{" "}
                        <span className="text-emerald-600 dark:text-emerald-400">{formatINR(p.amount)}</span>
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {p.method === "upi"
                          ? `UPI VPA: ${p.upiId}`
                          : `Bank A/C: ${p.accountNumber} (${p.ifscCode}) • ${p.accountHolder}`}{" "}
                        &middot; Requested {new Date(p.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {(p.status === "pending" || p.status === "processing") && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-gray-200/70 dark:border-gray-700">
                      <input
                        type="text"
                        value={rejectReasonByPayout[p.id] || ""}
                        onChange={(e) =>
                          setRejectReasonByPayout((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder="Rejection / refund reason (required only if rejecting)..."
                        className="flex-1 px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white outline-none"
                      />
                      <div className="flex gap-2">
                        <button
                          disabled={updatingPayoutId === p.id}
                          onClick={() => handleUpdatePayout(p.id, "processed")}
                          className="inline-flex items-center gap-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <HiCheckCircle className="w-4 h-4" /> Approve Payout
                        </button>
                        <button
                          disabled={updatingPayoutId === p.id}
                          onClick={() => handleUpdatePayout(p.id, "rejected")}
                          className="inline-flex items-center gap-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <HiXCircle className="w-4 h-4" /> Reject & Refund
                        </button>
                      </div>
                    </div>
                  )}

                  {p.failureReason && (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      <strong>Note:</strong> {p.failureReason}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
