import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import BackButton from "../components/BackButton";
import Avatar from "../components/Avatar";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { vehicleTypes } from "../utils/constants";
import toast from "react-hot-toast";
import TwoFactorSettings from "../components/TwoFactorSettings";
import PasswordField from "../components/PasswordField";

interface DriverEditForm {
  name: string;
  phone: string;
  nationality: string;
  locality: string;
  experienceYears: string | number;
  hourlyRate: string | number;
  dailyRate: string | number;
  bio: string;
  availability: "available" | "busy" | "offline";
  vehicleTypes: string[];
  languages: string;
}

export default function DriverProfileEdit() {
  const { user, loadUser, logout } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState<DriverEditForm>({
    name: "",
    phone: "",
    nationality: "",
    locality: "",
    experienceYears: "",
    hourlyRate: "",
    dailyRate: "",
    bio: "",
    availability: "available",
    vehicleTypes: [],
    languages: "",
  });
  const [prevUser, setPrevUser] = useState<any>(user);
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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
      nationality: user?.nationality || "",
      locality: user?.locality || "",
      experienceYears: user?.experienceYears || "",
      hourlyRate: user?.hourlyRate || "",
      dailyRate: user?.dailyRate || "",
      bio: user?.bio || "",
      availability: user?.availability || "available",
      vehicleTypes: user?.vehicleTypes || [],
      languages: (user?.languages || []).join(", "),
    });
  }

  useEffect(() => {
    return () => {
      if (avatarPreview && avatarPreview.startsWith("blob:")) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
  };

  const handleVehicleToggle = (type: string) => {
    setForm((prev) => ({
      ...prev,
      vehicleTypes: prev.vehicleTypes.includes(type)
        ? prev.vehicleTypes.filter((t) => t !== type)
        : [...prev.vehicleTypes, type],
    }));
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const formData = new FormData();
      Object.entries(form).forEach(([key, val]) => {
        if (key === "vehicleTypes") {
          (val as string[]).forEach((v) => formData.append("vehicleTypes", v));
        } else {
          formData.append(key, String(val));
        }
      });
      if (licenseFile) {
        formData.append("licenseImage", licenseFile);
        formData.append("resubmitKyc", "true");
      }
      if (avatarFile) {
        formData.append("avatar", avatarFile);
      }

      await api.put("/drivers/profile", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      await loadUser();
      setAvatarFile(null);
      setAvatarPreview(null);
      setLicenseFile(null);
      toast.success("Partner profile updated");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Update failed");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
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
      toast.success("Password changed");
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
      toast.success("Signed out from all devices");
      await logout();
      navigate("/driver/login");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to revoke sessions");
    } finally {
      setRevokingSessions(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-10">
      <div>
        <BackButton to="/driver/dashboard" label="Back to Dashboard" />
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-3">
          Partner Profile & KYC
        </h1>
      </div>

      {user?.kycStatus === "rejected" && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-2xl p-5">
          <p className="text-sm font-bold text-rose-800 dark:text-rose-200">
            KYC Verification Rejected
          </p>
          <p className="text-xs text-rose-700 dark:text-rose-300 mt-1">
            Upload a clear driving license image and click Save Changes to resubmit your profile for review.
          </p>
        </div>
      )}

      {user?.kycStatus === "pending" && user?.profileCompleted && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-5">
          <p className="text-sm font-bold text-amber-800 dark:text-amber-200">
            KYC Verification Pending Review
          </p>
          <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
            Operations is reviewing your license document. You will receive an instant notification upon approval.
          </p>
        </div>
      )}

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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Name" name="name" value={form.name} onChange={handleChange} />
          <Field label="Phone" name="phone" value={form.phone} onChange={handleChange} />
          <Field
            label="Nationality"
            name="nationality"
            value={form.nationality}
            onChange={handleChange}
          />
          <Field label="Locality" name="locality" value={form.locality} onChange={handleChange} />
          <Field
            label="Experience (years)"
            name="experienceYears"
            type="number"
            min={0}
            max={70}
            value={form.experienceYears}
            onChange={handleChange}
          />
          <Field
            label="Hourly Rate (₹)"
            name="hourlyRate"
            type="number"
            min={0}
            value={form.hourlyRate}
            onChange={handleChange}
          />
          <Field
            label="Daily Rate (₹)"
            name="dailyRate"
            type="number"
            min={0}
            value={form.dailyRate}
            onChange={handleChange}
          />
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Availability
            </label>
            <select
              name="availability"
              value={form.availability}
              onChange={handleChange}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-emerald-500"
            >
              <option value="available">Available</option>
              <option value="busy">Busy</option>
              <option value="offline">Offline</option>
            </select>
          </div>
        </div>

        <Field
          label="Languages (comma-separated)"
          name="languages"
          value={form.languages}
          onChange={handleChange}
        />

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
            Vehicle Types
          </label>
          <div className="flex flex-wrap gap-2">
            {vehicleTypes.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => handleVehicleToggle(type)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  form.vehicleTypes.includes(type)
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Update Driving License Document
          </label>
          <input
            type="file"
            accept="image/*,.pdf"
            onChange={(e) => setLicenseFile(e.target.files?.[0] || null)}
            className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-700 dark:text-slate-200 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 dark:file:bg-emerald-950/60 dark:file:text-emerald-300 cursor-pointer"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Bio
          </label>
          <textarea
            name="bio"
            value={form.bio}
            onChange={handleChange}
            maxLength={500}
            rows={3}
            placeholder="Share transmission comfort and route expertise..."
            className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-emerald-500 resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
        >
          {saving ? "Saving Changes..." : "Save Profile Changes"}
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
          accentColor="green"
        />
        <PasswordField
          label="New Password"
          required
          minLength={6}
          value={pwForm.newPassword}
          onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
          placeholder="Min 6 characters"
          accentColor="green"
        />
        <PasswordField
          label="Confirm New Password"
          required
          minLength={6}
          value={pwForm.confirmPassword}
          onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
          placeholder="Re-enter new password"
          accentColor="green"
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
            Immediately invalidate sessions across all signed-in devices.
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

function Field({
  label,
  name,
  type = "text",
  min,
  max,
  step,
  required,
  value,
  onChange,
}: {
  label: string;
  name: string;
  type?: string;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
  value: string | number;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
        {label}
      </label>
      <input
        type={type}
        name={name}
        min={min}
        max={max}
        step={step}
        required={required}
        value={value}
        onChange={onChange}
        className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-emerald-500"
      />
    </div>
  );
}
