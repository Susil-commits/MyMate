import { useState, FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthShell from "../components/AuthShell";
import toast from "react-hot-toast";

export default function CompleteUserProfile() {
  const { user, completeProfile } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: user?.name || "",
    locality: user?.locality || "",
  });
  const [saving, setSaving] = useState(false);

  if (user?.profileCompleted) {
    return <Navigate to="/drivers" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await completeProfile("/auth/user/complete-profile", form);
      toast.success("Profile completed");
      navigate("/drivers");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to complete profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell
      badge="Step 2 of 2"
      title="Complete your customer profile"
      subtitle="Add your name and primary city so chauffeurs know where you book from."
      accent="blue"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Full Name
          </label>
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Aarav Mehta"
            className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Primary Locality / City
          </label>
          <input
            type="text"
            required
            value={form.locality}
            onChange={(e) => setForm({ ...form, locality: e.target.value })}
            placeholder="e.g. Bandra West, Mumbai"
            className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
        >
          {saving ? "Saving..." : "Save & Browse Drivers"}
        </button>
      </form>
    </AuthShell>
  );
}
