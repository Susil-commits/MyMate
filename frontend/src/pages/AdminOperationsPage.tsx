import { useState, useEffect, useCallback, useRef, FormEvent } from "react";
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
  HiTag,
  HiClipboardList,
  HiPlus,
  HiSearch,
} from "react-icons/hi";
import StatusBadge from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";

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

interface PromoCode {
  _id: string;
  code: string;
  discountPercentage: number;
  maxDiscount: number;
  expiryDate: string;
  usageLimit?: number | null;
  usedCount: number;
  isActive: boolean;
  createdAt: string;
}

interface AuditLogEntry {
  _id: string;
  user?: string;
  userType: string;
  action: string;
  details?: unknown;
  ipAddress?: string;
  createdAt: string;
}

type OpsTab = "sos" | "payouts" | "promos" | "audit";

const formatLocalDateInput = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export default function AdminOperationsPage() {
  const { socket, isConnected } = useSocket() || {};
  const [activeTab, setActiveTab] = useState<OpsTab>("sos");
  const incidentSeqRef = useRef(0);
  const payoutSeqRef = useRef(0);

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

  // Promo codes state
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [loadingPromos, setLoadingPromos] = useState(false);
  const [creatingPromo, setCreatingPromo] = useState(false);
  const [promoForm, setPromoForm] = useState({
    code: "",
    discountPercentage: "15",
    maxDiscount: "250",
    expiryDate: formatLocalDateInput(new Date(Date.now() + 30 * 86400000)),
    usageLimit: "",
  });

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditQuery, setAuditQuery] = useState("");

  const fetchIncidents = useCallback(async () => {
    const seq = ++incidentSeqRef.current;
    setLoadingIncidents(true);
    try {
      const qs = incidentFilter
        ? `?status=${encodeURIComponent(incidentFilter)}&limit=50`
        : "?limit=50";
      const { data } = await api.get(`/admin/incidents${qs}`);
      if (seq === incidentSeqRef.current) {
        setIncidents(data.incidents || []);
      }
    } catch {
      if (seq === incidentSeqRef.current) {
        toast.error("Failed to fetch emergency SOS incidents");
      }
    } finally {
      if (seq === incidentSeqRef.current) {
        setLoadingIncidents(false);
      }
    }
  }, [incidentFilter]);

  const fetchPayouts = useCallback(async () => {
    const seq = ++payoutSeqRef.current;
    setLoadingPayouts(true);
    try {
      const qs = payoutFilter
        ? `?status=${encodeURIComponent(payoutFilter)}&limit=50`
        : "?limit=50";
      const { data } = await api.get(`/admin/payouts${qs}`);
      if (seq === payoutSeqRef.current) {
        setPayouts(data.payouts || []);
      }
    } catch {
      if (seq === payoutSeqRef.current) {
        toast.error("Failed to fetch driver payout queue");
      }
    } finally {
      if (seq === payoutSeqRef.current) {
        setLoadingPayouts(false);
      }
    }
  }, [payoutFilter]);

  const fetchPromos = useCallback(async () => {
    setLoadingPromos(true);
    try {
      const { data } = await api.get("/promos");
      setPromos(data.promos || []);
    } catch {
      toast.error("Failed to fetch promo codes");
    } finally {
      setLoadingPromos(false);
    }
  }, []);

  const fetchAuditLogs = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const { data } = await api.get("/admin/audit-logs");
      setAuditLogs(data?.data?.logs || data?.logs || []);
    } catch {
      toast.error("Failed to fetch administrative audit logs");
    } finally {
      setLoadingAudit(false);
    }
  }, []);

  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  useEffect(() => {
    fetchPayouts();
  }, [fetchPayouts]);

  useEffect(() => {
    if (activeTab === "promos") {
      fetchPromos();
    } else if (activeTab === "audit") {
      fetchAuditLogs();
    }
  }, [activeTab, fetchPromos, fetchAuditLogs]);

  // Real-time SOS Emergency Stream subscribed via WebSocket hub
  useEffect(() => {
    if (!socket) return;

    const handleEmergencyAlert = (payload: { reason?: string; riderName?: string }) => {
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
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to update incident";
      toast.error(msg);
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
          ? "Payout approved and disbursed"
          : "Payout rejected and amount refunded to driver wallet"
      );
      fetchPayouts();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to update payout status";
      toast.error(msg);
    } finally {
      setUpdatingPayoutId(null);
    }
  };

  const handleCreatePromo = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = promoForm.code.trim().toUpperCase();
    const discountPct = Number(promoForm.discountPercentage);
    const maxDisc = Number(promoForm.maxDiscount);
    const expiryObj = new Date(`${promoForm.expiryDate}T23:59:59Z`);
    if (!promoForm.expiryDate || Number.isNaN(expiryObj.getTime())) {
      toast.error("Please select a valid expiry date");
      return;
    }
    const expiryIso = expiryObj.toISOString();

    if (!cleanCode) {
      toast.error("Promo code is required");
      return;
    }
    if (!Number.isFinite(discountPct) || discountPct <= 0 || discountPct > 100) {
      toast.error("Discount percentage must be between 1 and 100");
      return;
    }
    if (!Number.isFinite(maxDisc) || maxDisc < 0) {
      toast.error("Max discount must be 0 or greater");
      return;
    }

    let parsedLimit: number | null = null;
    if (promoForm.usageLimit.trim()) {
      const n = Number(promoForm.usageLimit.trim());
      if (!Number.isInteger(n) || n < 1) {
        toast.error("Usage limit must be a positive whole number");
        return;
      }
      parsedLimit = n;
    }

    setCreatingPromo(true);
    try {
      await api.post("/promos/create", {
        code: cleanCode,
        discountPercentage: discountPct,
        maxDiscount: maxDisc,
        expiryDate: expiryIso,
        usageLimit: parsedLimit,
      });
      toast.success(`Promo code ${cleanCode} created`);
      setPromoForm({
        code: "",
        discountPercentage: "15",
        maxDiscount: "250",
        expiryDate: formatLocalDateInput(new Date(Date.now() + 30 * 86400000)),
        usageLimit: "",
      });
      fetchPromos();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        "Failed to create promo code";
      toast.error(msg);
    } finally {
      setCreatingPromo(false);
    }
  };

  const activeSosCount = incidents.filter((i) => i.status !== "resolved").length;
  const pendingPayoutCount = payouts.filter(
    (p) => p.status === "pending" || p.status === "processing"
  ).length;

  const filteredAuditLogs = auditLogs.filter((entry) => {
    const q = auditQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.action?.toLowerCase().includes(q) ||
      entry.userType?.toLowerCase().includes(q) ||
      entry.user?.toLowerCase().includes(q) ||
      entry.ipAddress?.toLowerCase().includes(q) ||
      JSON.stringify(entry.details ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Operations &amp; Safety Desk
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Live SOS incident dispatch, payout approvals, promotional campaigns, and security audit logs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
              isConnected
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isConnected ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {isConnected ? "Live SOS Stream Active" : "Socket Reconnecting"}
          </span>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 w-fit shadow-xs">
        <button
          onClick={() => setActiveTab("sos")}
          className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
            activeTab === "sos"
              ? "bg-red-600 text-white shadow-xs"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <HiExclamation className="w-4 h-4" />
          SOS Incidents
          {activeSosCount > 0 && (
            <span className="px-2 py-0.5 text-xs rounded-full bg-white/20 font-bold tabular-nums">
              {activeSosCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("payouts")}
          className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
            activeTab === "payouts"
              ? "bg-slate-900 dark:bg-blue-600 text-white shadow-xs"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <HiCash className="w-4 h-4" />
          Payout Queue
          {pendingPayoutCount > 0 && (
            <span className="px-2 py-0.5 text-xs rounded-full bg-amber-400 text-slate-900 font-bold tabular-nums">
              {pendingPayoutCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("promos")}
          className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
            activeTab === "promos"
              ? "bg-slate-900 dark:bg-blue-600 text-white shadow-xs"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <HiTag className="w-4 h-4" />
          Promo Codes
        </button>

        <button
          onClick={() => setActiveTab("audit")}
          className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
            activeTab === "audit"
              ? "bg-slate-900 dark:bg-blue-600 text-white shadow-xs"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          <HiClipboardList className="w-4 h-4" />
          Audit Logs
        </button>
      </div>

      {/* Tab 1: Live SOS Incident Queue */}
      {activeTab === "sos" && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-5">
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    incidentFilter === opt.val
                      ? "bg-slate-900 text-white dark:bg-blue-600"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              onClick={fetchIncidents}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <HiRefresh className={`w-4 h-4 ${loadingIncidents ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {loadingIncidents ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading SOS incidents...
            </div>
          ) : incidents.length === 0 ? (
            <EmptyState
              icon={<HiShieldCheck className="w-6 h-6 text-emerald-500" />}
              title="No SOS incidents in this queue"
              description="All active trips are operating within normal safety parameters."
            />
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
                        : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <StatusBadge status={inc.status} />
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            Triggered by {inc.triggeredByModel} &middot;{" "}
                            {new Date(inc.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-1.5">
                          {inc.reason}
                        </h3>
                      </div>

                      <Link
                        to={`/bookings/${inc.bookingId}`}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Inspect Trip #{(inc.bookingId || "").slice(-6)}
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200/70 dark:border-slate-800">
                      <div>
                        <span className="text-slate-400 block">Rider</span>
                        <strong className="text-slate-900 dark:text-white">
                          {inc.riderName || "N/A"}
                        </strong>
                        {inc.riderPhone && (
                          <a
                            href={`tel:${inc.riderPhone}`}
                            className="flex items-center gap-1 text-blue-600 dark:text-blue-400 mt-0.5"
                          >
                            <HiPhone className="w-3.5 h-3.5" /> {inc.riderPhone}
                          </a>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-400 block">Chauffeur / Vehicle</span>
                        <strong className="text-slate-900 dark:text-white">
                          {inc.driverName || "N/A"}
                        </strong>
                        <p className="text-slate-500 dark:text-slate-400">
                          {inc.driverPhone || ""} {inc.vehicleNumber ? `• ${inc.vehicleNumber}` : ""}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-400 block">GPS Telemetry</span>
                        <p className="text-slate-700 dark:text-slate-300 truncate">
                          {inc.locality || "Live Pin"}
                        </p>
                        {hasCoords && (
                          <a
                            href={`https://maps.google.com/?q=${lat},${lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-semibold hover:underline mt-0.5"
                          >
                            <HiLocationMarker className="w-3.5 h-3.5" /> {lat.toFixed(4)},{" "}
                            {lng.toFixed(4)}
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
                          className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <div className="flex gap-2 flex-wrap">
                          {inc.status === "triggered" && (
                            <button
                              disabled={updatingIncidentId === inc.id}
                              onClick={() => handleUpdateIncident(inc.id, "acknowledged")}
                              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Acknowledge
                            </button>
                          )}
                          {inc.status !== "dispatched" && (
                            <button
                              disabled={updatingIncidentId === inc.id}
                              onClick={() => handleUpdateIncident(inc.id, "dispatched")}
                              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Dispatch Team
                            </button>
                          )}
                          <button
                            disabled={updatingIncidentId === inc.id}
                            onClick={() => handleUpdateIncident(inc.id, "resolved")}
                            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Mark Resolved
                          </button>
                        </div>
                      </div>
                    ) : (
                      inc.adminNotes && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-800">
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
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-5">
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    payoutFilter === opt.val
                      ? "bg-slate-900 text-white dark:bg-blue-600"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              onClick={fetchPayouts}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
            >
              <HiRefresh className={`w-4 h-4 ${loadingPayouts ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {loadingPayouts ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading payout requests...
            </div>
          ) : payouts.length === 0 ? (
            <EmptyState
              icon={<HiCash className="w-6 h-6 text-slate-400" />}
              title="No payout records found"
              description="Driver withdrawals over ₹10,000 appear here for administrative authorization."
            />
          ) : (
            <div className="space-y-4">
              {payouts.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-4 bg-slate-50/50 dark:bg-slate-800/30"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <StatusBadge status={p.status} />
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {p.referenceId}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1">
                        {p.driverName || "Driver"} &middot;{" "}
                        <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {formatINR(p.amount)}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {p.method === "upi"
                          ? `UPI VPA: ${p.upiId}`
                          : `Bank A/C: ${p.accountNumber} (${p.ifscCode}) • ${p.accountHolder}`}{" "}
                        &middot; Requested {new Date(p.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {(p.status === "pending" || p.status === "processing") && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700">
                      <input
                        type="text"
                        value={rejectReasonByPayout[p.id] || ""}
                        onChange={(e) =>
                          setRejectReasonByPayout((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder="Rejection / refund reason (required only if rejecting)..."
                        className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <div className="flex gap-2">
                        <button
                          disabled={updatingPayoutId === p.id}
                          onClick={() => handleUpdatePayout(p.id, "processed")}
                          className="inline-flex items-center gap-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <HiCheckCircle className="w-4 h-4" /> Approve Payout
                        </button>
                        <button
                          disabled={updatingPayoutId === p.id}
                          onClick={() => handleUpdatePayout(p.id, "rejected")}
                          className="inline-flex items-center gap-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <HiXCircle className="w-4 h-4" /> Reject &amp; Refund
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

      {/* Tab 3: Promotional Campaigns */}
      {activeTab === "promos" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleCreatePromo}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <HiTag className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Create Promo Code
              </h2>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Code *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. WELCOME20"
                value={promoForm.code}
                onChange={(e) => setPromoForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono uppercase text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Discount (%) *
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={promoForm.discountPercentage}
                  onChange={(e) =>
                    setPromoForm((p) => ({ ...p, discountPercentage: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Max Cap (₹) *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={promoForm.maxDiscount}
                  onChange={(e) => setPromoForm((p) => ({ ...p, maxDiscount: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Expiry Date *
                </label>
                <input
                  type="date"
                  required
                  min={formatLocalDateInput(new Date(Date.now() + 86400000))}
                  value={promoForm.expiryDate}
                  onChange={(e) => setPromoForm((p) => ({ ...p, expiryDate: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Usage Limit
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="Unlimited"
                  value={promoForm.usageLimit}
                  onChange={(e) => setPromoForm((p) => ({ ...p, usageLimit: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingPromo}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition disabled:opacity-50 cursor-pointer"
            >
              <HiPlus className="w-4 h-4" />
              {creatingPromo ? "Creating..." : "Publish Promo Code"}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Active Campaigns ({promos.length})
              </h2>
              <button
                onClick={fetchPromos}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <HiRefresh className={`w-4 h-4 ${loadingPromos ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {loadingPromos ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Loading active promo codes...
              </div>
            ) : promos.length === 0 ? (
              <EmptyState
                icon={<HiTag className="w-6 h-6 text-blue-500" />}
                title="No active promo codes"
                description="Publish a campaign using the form to offer ride discounts."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {promos.map((promo) => (
                  <div
                    key={promo._id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-sm px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                        {promo.code}
                      </span>
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        {promo.discountPercentage}% OFF (max {formatINR(promo.maxDiscount)})
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
                      <span className="tabular-nums">
                        Used: {promo.usedCount}
                        {promo.usageLimit ? ` / ${promo.usageLimit}` : " (no cap)"}
                      </span>
                      <span>
                        Expires {new Date(promo.expiryDate).toLocaleDateString("en-IN")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Audit Logs */}
      {activeTab === "audit" && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <HiSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Filter audit logs by action, actor, IP, or payload..."
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              onClick={fetchAuditLogs}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <HiRefresh className={`w-4 h-4 ${loadingAudit ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {loadingAudit ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading recent security &amp; operational events...
            </div>
          ) : filteredAuditLogs.length === 0 ? (
            <EmptyState
              icon={<HiClipboardList className="w-6 h-6 text-slate-400" />}
              title="No matching audit events"
              description="Sensitive administrative and compliance actions will appear here."
            />
          ) : (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">IP Address</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAuditLogs.map((log) => (
                    <tr
                      key={log._id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400 tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {log.action}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        <span className="capitalize font-medium">{log.userType}</span>
                        {log.user && (
                          <span className="block font-mono text-[11px] text-slate-400">
                            {log.user.slice(-8)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">
                        {log.ipAddress || "—"}
                      </td>
                      <td className="py-3 px-4 max-w-md truncate font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {log.details ? JSON.stringify(log.details) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
