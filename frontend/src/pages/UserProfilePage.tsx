import { useState, useEffect, ChangeEvent, FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import BackButton from "../components/BackButton";
import Avatar from "../components/Avatar";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import toast from "react-hot-toast";
import TwoFactorSettings from "../components/TwoFactorSettings";
import PasswordField from "../components/PasswordField";

export default function UserProfilePage() {
  const { user, loadUser, logout } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", phone: "", locality: "" });
  const [prevUser, setPrevUser] = useState(user);
  const [saving, setSaving] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [savingPw, setSavingPw] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);

  if (user !== prevUser) {
    setPrevUser(user);
    setForm({
      name: user?.name || "",
      phone: user?.phone || "",
      locality: user?.locality || "",
    });
  }

  useEffect(() => {
    return () => {
      if (avatarPreview && avatarPreview.startsWith("blob:")) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  const handleAvatarChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5MB");
      return;
    }
    if (avatarPreview && avatarPreview.startsWith("blob:")) {
      URL.revokeObjectURL(avatarPreview);
    }
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (avatarFile) {
        const fd = new FormData();
        Object.entries(form).forEach(([k, v]) => fd.append(k, v));
        fd.append("avatar", avatarFile);
        await api.put("/users/profile", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else {
        await api.put("/users/profile", form);
      }
      await loadUser();
      setAvatarFile(null);
      setAvatarPreview(null);
      toast.success("Profile updated");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Update failed");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    if (pwForm.newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    setSavingPw(true);
    try {
      await api.put("/users/change-password", {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      await loadUser();
      setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      toast.success("Password updated; active session refreshed");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to change password");
    } finally {
      setSavingPw(false);
    }
  };

  const handleLogoutAllDevices = async () => {
    setRevokingSessions(true);
    try {
      await api.post("/auth/logout-all");
      toast.success("All sessions revoked across devices");
      await logout();
      navigate("/user/login");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not revoke sessions");
    } finally {
      setRevokingSessions(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-6 pb-10">
      <div>
        <BackButton label="Back" />
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-3">
          Account Settings
        </h1>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-5"
      >
        <div className="flex items-center gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <label className="cursor-pointer relative group">
            <Avatar src={avatarPreview || user?.avatar} name={user?.name} size="lg" />
            <div className="absolute inset-0 rounded-xl bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <span className="text-white text-xs font-semibold">Edit</span>
            </div>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatarChange}
              className="hidden"
            />
          </label>
          <div>
            <p className="text-lg font-bold text-slate-900 dark:text-white">{user?.name}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">{user?.email}</p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Email
          </label>
          <input
            type="email"
            value={user?.email || ""}
            disabled
            className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-500 cursor-not-allowed"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Full Name
          </label>
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Phone
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Locality
            </label>
            <input
              type="text"
              value={form.locality}
              onChange={(e) => setForm({ ...form, locality: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
        >
          {saving ? "Saving..." : "Save Profile Changes"}
        </button>
      </form>

      <form
        onSubmit={handlePasswordChange}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-4"
      >
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Change Password</h2>
        <PasswordField
          label="Current Password"
          required
          value={pwForm.currentPassword}
          onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
          placeholder="Enter current password"
          accentColor="blue"
        />
        <PasswordField
          label="New Password"
          required
          minLength={6}
          value={pwForm.newPassword}
          onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
          placeholder="Minimum 6 characters"
          accentColor="blue"
        />
        <PasswordField
          label="Confirm New Password"
          required
          minLength={6}
          value={pwForm.confirmPassword}
          onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
          placeholder="Re-enter new password"
          accentColor="blue"
          error={
            pwForm.confirmPassword && pwForm.newPassword !== pwForm.confirmPassword
              ? "Passwords do not match"
              : undefined
          }
          matchSuccess={
            pwForm.confirmPassword.length > 0 &&
            pwForm.newPassword === pwForm.confirmPassword &&
            pwForm.newPassword.length >= 6
          }
        />
        <button
          type="submit"
          disabled={savingPw}
          className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
        >
          {savingPw ? "Updating..." : "Update Password"}
        </button>
      </form>

      <TwoFactorSettings />

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Active Sessions</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Immediately invalidate authentication cookies across every device.
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogoutAllDevices}
          disabled={revokingSessions}
          className="px-4 py-2 border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
        >
          {revokingSessions ? "Revoking..." : "Sign Out All Devices"}
        </button>
      </div>
    </div>
  );
}
