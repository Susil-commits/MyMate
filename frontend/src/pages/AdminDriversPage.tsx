import { useState, useEffect } from "react";
import api from "../api/axios";
import toast from "react-hot-toast";
import { HiX, HiCheck, HiEye, HiTrash, HiSparkles } from "react-icons/hi";
import Avatar from "../components/Avatar";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import { WindowedPagination } from "../components/WindowedPagination";
import ConfirmDialog from "../components/ConfirmDialog";
import { SkeletonTable } from "../components/SkeletonLoader";
import { formatINR, resolveAssetUrl } from "../utils/constants";

interface DriverRow {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  locality?: string;
  nationality?: string;
  kycStatus: "pending" | "approved" | "rejected" | string;
  isActive: boolean;
  avatar?: string | { url?: string };
  experienceYears?: number;
  licenseNumber?: string;
  hourlyRate?: number;
  dailyRate?: number;
  averageRating?: number;
  totalReviews?: number;
  vehicleTypes?: string[];
  languages?: string[];
  bio?: string;
  licenseImage?: { url: string };
}

interface PaginationData {
  page: number;
  pages: number;
  total: number;
}

interface OcrResult {
  extractedLicenseNumber?: string;
  confidence?: number;
  isValid?: boolean;
  licenseMatch?: boolean | null;
  recommendation?: string;
  flags?: string[];
}

export default function AdminDriversPage() {
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [pagination, setPagination] = useState<PaginationData>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [kycFilter, setKycFilter] = useState("");
  const [page, setPage] = useState(1);
  const [toggling, setToggling] = useState<string | null>(null);
  const [selected, setSelected] = useState<DriverRow | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [verifyTarget, setVerifyTarget] = useState<string | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<"approved" | "rejected" | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);

  useEffect(() => {
    let active = true;
    const run = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), limit: "20" });
        if (kycFilter) params.set("kycStatus", kycFilter);
        const { data } = await api.get(`/admin/drivers?${params}`);
        if (!active) return;
        const payload = data?.data || data;
        setDrivers(payload?.drivers || []);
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
    run();
    return () => {
      active = false;
    };
  }, [kycFilter, page]);

  const handleToggleActive = async (driverId: string) => {
    setToggling(driverId);
    try {
      const { data } = await api.put(`/admin/drivers/${driverId}/toggle-active`);
      const updated = data?.data?.driver || data?.driver;
      if (updated) {
        setDrivers((prev) => prev.map((d) => (d._id === driverId ? updated : d)));
        toast.success(`Driver ${updated.isActive ? "activated" : "deactivated"}`);
      }
    } catch {
      toast.error("Failed to update driver status");
    } finally {
      setToggling(null);
    }
  };

  const openDetail = async (driverId: string) => {
    setSelected({ _id: driverId } as DriverRow);
    setOcrResult(null);
    setDetailLoading(true);
    try {
      const { data } = await api.get(`/admin/drivers/${driverId}`);
      setSelected(data?.data?.driver || data?.driver || null);
    } catch {
      toast.error("Failed to load driver details");
      setSelected(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleInspectKyc = async () => {
    if (!selected?.licenseImage?.url) return;
    setOcrLoading(true);
    try {
      const { data } = await api.post("/ai/verify-kyc", {
        imageUrl: selected.licenseImage.url,
        driverId: selected._id,
      });
      setOcrResult(data);
    } catch {
      toast.error("Document inspection failed");
    } finally {
      setOcrLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!verifyTarget || !verifyStatus) return;
    setVerifying(true);
    try {
      const { data } = await api.put(`/admin/drivers/${verifyTarget}/verify`, {
        status: verifyStatus,
      });
      const updated = data?.data?.driver || data?.driver;
      if (updated) {
        setDrivers((prev) => prev.map((d) => (d._id === verifyTarget ? updated : d)));
        if (selected?._id === verifyTarget) setSelected(updated);
      }
      toast.success(`Driver ${verifyStatus}`);
      setVerifyTarget(null);
      setVerifyStatus(null);
    } catch {
      toast.error("Failed to update KYC decision");
    } finally {
      setVerifying(false);
    }
  };

  const handleDeleteDriver = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/drivers/${deleteTarget}`);
      setDrivers((prev) => prev.filter((d) => d._id !== deleteTarget));
      if (selected?._id === deleteTarget) setSelected(null);
      toast.success("Driver archived");
      setDeleteTarget(null);
    } catch {
      toast.error("Failed to archive driver");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div>
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Driver Roster & KYC
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Loading drivers...</p>
        </div>
        <SkeletonTable rows={5} />
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Driver Roster & KYC
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {pagination.total} registered partner{pagination.total === 1 ? "" : "s"}
          </p>
        </div>
        <select
          value={kycFilter}
          onChange={(e) => {
            setKycFilter(e.target.value);
            setPage(1);
          }}
          className="px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500"
        >
          <option value="">All KYC Status</option>
          <option value="pending">Pending KYC</option>
          <option value="approved">Approved KYC</option>
          <option value="rejected">Rejected KYC</option>
        </select>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">Driver</th>
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">Locality</th>
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">KYC</th>
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">Status</th>
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {drivers.map((d) => (
              <tr
                key={d._id}
                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <Avatar src={d.avatar} name={d.name} size="sm" />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{d.name || "—"}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{d.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                  {d.locality || "—"}
                </td>
                <td className="px-5 py-3.5">
                  <StatusBadge status={d.kycStatus} kind="kyc" />
                </td>
                <td className="px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(d._id)}
                    disabled={toggling === d._id}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                      d.isActive
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60"
                        : "bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                    }`}
                  >
                    {d.isActive ? <HiCheck className="w-3.5 h-3.5" /> : <HiX className="w-3.5 h-3.5" />}
                    {d.isActive ? "Active" : "Suspended"}
                  </button>
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openDetail(d._id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <HiEye className="w-3.5 h-3.5" /> Review
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(d._id)}
                      aria-label={`Archive ${d.name}`}
                      className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg cursor-pointer"
                    >
                      <HiTrash className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <WindowedPagination
        page={pagination.page}
        pages={pagination.pages}
        onChange={setPage}
        accent="purple"
      />

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.name || "Driver Details"}
        subtitle={selected?.email}
        maxWidthClass="max-w-lg"
      >
        {detailLoading || !selected ? (
          <div className="flex justify-center py-12">
            <div className="w-7 h-7 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-blue-600 animate-spin" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Info label="Locality" value={selected.locality} />
              <Info label="Nationality" value={selected.nationality} />
              <Info label="Experience" value={`${selected.experienceYears ?? 0} yrs`} />
              <Info label="License Number" value={selected.licenseNumber} mono />
              <Info label="Hourly Rate" value={formatINR(selected.hourlyRate)} />
              <Info label="Daily Rate" value={formatINR(selected.dailyRate)} />
              <Info label="Rating" value={`${selected.averageRating ?? 0} (${selected.totalReviews ?? 0})`} />
              <Info label="KYC Status" value={selected.kycStatus} />
            </div>

            {selected.bio && (
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl text-xs text-slate-600 dark:text-slate-300">
                <p className="font-bold uppercase text-slate-400 mb-1">Bio</p>
                {selected.bio}
              </div>
            )}

            {selected.licenseImage?.url && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-500 uppercase">License Document</p>
                  <button
                    type="button"
                    onClick={handleInspectKyc}
                    disabled={ocrLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <HiSparkles className="w-3.5 h-3.5" />
                    {ocrLoading ? "Inspecting..." : "Run AI OCR Check"}
                  </button>
                </div>

                {ocrResult && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Extracted ID: <code className="font-mono">{ocrResult.extractedLicenseNumber || "N/A"}</code>
                      </span>
                      <span
                        className={`font-bold uppercase ${
                          ocrResult.licenseMatch === true
                            ? "text-emerald-600 dark:text-emerald-400"
                            : ocrResult.licenseMatch === false
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {ocrResult.licenseMatch === true
                          ? "Exact Match"
                          : ocrResult.licenseMatch === false
                          ? "Mismatch"
                          : `Confidence ${Math.round((ocrResult.confidence || 0) * 100)}%`}
                      </span>
                    </div>
                    {ocrResult.flags && ocrResult.flags.length > 0 && (
                      <p className="text-slate-500 dark:text-slate-400">
                        Signals: {ocrResult.flags.join(" • ")}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewImage(resolveAssetUrl(selected.licenseImage))}
                  className="block w-full text-left cursor-pointer"
                >
                  <img
                    src={resolveAssetUrl(selected.licenseImage)}
                    loading="lazy"
                    alt="Driver License"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 object-cover max-h-56"
                  />
                </button>
              </div>
            )}

            {selected.kycStatus === "pending" && (
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setVerifyTarget(selected._id);
                    setVerifyStatus("approved");
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold cursor-pointer"
                >
                  <HiCheck className="w-4 h-4" /> Approve KYC
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyTarget(selected._id);
                    setVerifyStatus("rejected");
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold cursor-pointer"
                >
                  <HiX className="w-4 h-4" /> Reject KYC
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!verifyTarget}
        title="Confirm KYC Decision"
        message={`Mark this driver KYC submission as ${verifyStatus}?`}
        confirmLabel={verifyStatus === "approved" ? "Approve Driver" : "Reject Driver"}
        variant={verifyStatus === "approved" ? "success" : "danger"}
        loading={verifying}
        onConfirm={handleVerify}
        onCancel={() => {
          setVerifyTarget(null);
          setVerifyStatus(null);
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Archive Driver Account"
        message="This soft-deletes the driver and revokes dispatch visibility. Audit logs remain intact."
        confirmLabel="Archive Driver"
        variant="danger"
        loading={deleting}
        onConfirm={handleDeleteDriver}
        onCancel={() => setDeleteTarget(null)}
      />

      {previewImage && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/85"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            className="absolute top-4 right-4 text-white p-2 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <HiX className="w-6 h-6" />
          </button>
          <img
            src={previewImage}
            alt="Full license preview"
            className="max-w-full max-h-[90vh] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

function Info({
  label,
  value,
  mono = false,
}: {
  label: string;
  value?: string | number;
  mono?: boolean;
}) {
  return (
    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 rounded-xl">
      <p className="text-[11px] font-semibold text-slate-400 uppercase">{label}</p>
      <p
        className={`font-semibold text-slate-900 dark:text-white mt-0.5 truncate ${
          mono ? "font-mono text-xs" : "capitalize text-sm"
        }`}
      >
        {value || "—"}
      </p>
    </div>
  );
}
