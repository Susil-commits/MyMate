import { useState, useEffect } from "react";
import api from "../api/axios";
import Avatar from "../components/Avatar";
import ConfirmDialog from "../components/ConfirmDialog";
import { WindowedPagination } from "../components/WindowedPagination";
import { SkeletonTable } from "../components/SkeletonLoader";
import { HiTrash } from "react-icons/hi";
import toast from "react-hot-toast";

interface UserRow {
  _id: string;
  name?: string;
  email: string;
  phone?: string;
  locality?: string;
  createdAt: string;
  isActive: boolean;
  avatar?: string | { url?: string };
}

interface PaginationData {
  page: number;
  pages: number;
  total: number;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [pagination, setPagination] = useState<PaginationData>({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [toggling, setToggling] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchUsers = async () => {
      setLoading(true);
      try {
        const { data } = await api.get(`/admin/users?page=${page}&limit=20`);
        if (!active) return;
        const payload = data?.data || data;
        setUsers(payload?.users || []);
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
    fetchUsers();
    return () => {
      active = false;
    };
  }, [page]);

  const handleToggle = async (userId: string) => {
    setToggling(userId);
    try {
      const { data } = await api.put(`/admin/users/${userId}/toggle-active`);
      const updated = data?.data?.user || data?.user;
      if (updated) {
        setUsers((prev) => prev.map((u) => (u._id === userId ? updated : u)));
        toast.success(updated.isActive ? "User activated" : "User suspended");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update user");
    } finally {
      setToggling(null);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/users/${deleteTarget}`);
      setUsers((prev) => prev.filter((u) => u._id !== deleteTarget));
      toast.success("User archived");
      setDeleteTarget(null);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to archive user");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mb-6">
          Customer Directory
        </h1>
        <SkeletonTable rows={5} />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Customer Directory
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
          {pagination.total} registered customer{pagination.total === 1 ? "" : "s"}
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">User</th>
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">Phone</th>
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">Locality</th>
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">Joined</th>
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">Status</th>
              <th className="text-left px-5 py-3 font-semibold text-xs uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {users.map((u) => (
              <tr
                key={u._id}
                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <Avatar src={u.avatar} name={u.name} size="sm" />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{u.name || "—"}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{u.phone || "—"}</td>
                <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{u.locality || "—"}</td>
                <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">
                  {new Date(u.createdAt).toLocaleDateString()}
                </td>
                <td className="px-5 py-3.5">
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${
                      u.isActive
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60"
                        : "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60"
                    }`}
                  >
                    {u.isActive ? "Active" : "Suspended"}
                  </span>
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={toggling === u._id}
                      onClick={() => handleToggle(u._id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer ${
                        u.isActive
                          ? "bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300"
                          : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                      }`}
                    >
                      {toggling === u._id ? "..." : u.isActive ? "Suspend" : "Activate"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(u._id)}
                      aria-label={`Archive ${u.email}`}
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

      <ConfirmDialog
        open={!!deleteTarget}
        title="Archive Customer Account"
        message="This soft-deletes the customer account and blocks sign-in while preserving historical invoices."
        confirmLabel="Archive User"
        variant="danger"
        loading={deleting}
        onConfirm={handleDeleteUser}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
