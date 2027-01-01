import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { vehicleTypes } from "../utils/constants";
import AuthShell from "../components/AuthShell";
import toast from "react-hot-toast";

interface FormState {
  name: string;
  nationality: string;
  locality: string;
  licenseNumber: string;
  experienceYears: string | number;
  hourlyRate: string | number;
  dailyRate: string | number;
  languages: string;
  bio: string;
  vehicleTypes: string[];
}

export default function CompleteDriverProfile() {
  const { user, completeProfile } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>({
    name: user?.name || "",
    nationality: user?.nationality || "",
    locality: user?.locality || "",
    licenseNumber: user?.licenseNumber || "",
    experienceYears: user?.experienceYears || "",
    hourlyRate: user?.hourlyRate || "",
    dailyRate: user?.dailyRate || "",
    languages: (user?.languages || []).join(", "),
    bio: user?.bio || "",
    vehicleTypes: user?.vehicleTypes || [],
  });
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  if (user?.profileCompleted) {
    return <Navigate to="/driver/dashboard" replace />;
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleVehicleToggle = (type: string) => {
    setForm((prev) => ({
      ...prev,
      vehicleTypes: prev.vehicleTypes.includes(type)
        ? prev.vehicleTypes.filter((t) => t !== type)
        : [...prev.vehicleTypes, type],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.vehicleTypes.length === 0) {
      toast.error("Please select at least one vehicle type you drive");
      return;
    }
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
      if (licenseFile) formData.append("licenseImage", licenseFile);

      await completeProfile("/auth/driver/complete-profile", formData);
      toast.success("Profile submitted for KYC review");
      navigate("/driver/dashboard");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to submit profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell
      badge="Step 2 of 2 — KYC Onboarding"
      title="Complete your partner profile"
      subtitle="Upload your valid driving license and set transparent hourly & daily chauffeur rates."
      accent="emerald"
      asideTitle="Verified partners unlock priority hourly & corporate shift dispatches."
      asideBody="Our KYC engine verifies license consistency against your uploaded document before enabling dispatch radar visibility."
    >
      <form onSubmit={handleSubmit} encType="multipart/form-data" className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Full Name" name="name" value={form.name} onChange={handleChange} required />
          <Field label="Nationality" name="nationality" value={form.nationality} onChange={handleChange} required />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Service City / Locality" name="locality" value={form.locality} onChange={handleChange} required />
          <Field label="Driving License Number" name="licenseNumber" value={form.licenseNumber} onChange={handleChange} required />
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Driving License Image / PDF {!user?.licenseImage?.url && <span className="text-rose-500">*</span>}
          </label>
          <input
            type="file"
            accept="image/*,.pdf"
            required={!user?.licenseImage?.url}
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              if (file && file.size > 5 * 1024 * 1024) {
                toast.error("License document must be under 5MB");
                e.target.value = "";
                setLicenseFile(null);
                return;
              }
              setLicenseFile(file);
            }}
            className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-700 dark:text-slate-200 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 dark:file:bg-emerald-950/60 dark:file:text-emerald-300 cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Exp (yrs)" name="experienceYears" type="number" value={form.experienceYears} onChange={handleChange} required />
          <Field label="Hourly (₹)" name="hourlyRate" type="number" value={form.hourlyRate} onChange={handleChange} required />
          <Field label="Daily (₹)" name="dailyRate" type="number" value={form.dailyRate} onChange={handleChange} required />
        </div>

        <Field label="Languages (comma-separated)" name="languages" value={form.languages} onChange={handleChange} />

        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
            Vehicle Expertise
          </label>
          <div className="flex flex-wrap gap-2">
            {vehicleTypes.map((type) => {
              const selected = form.vehicleTypes.includes(type);
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleVehicleToggle(type)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    selected
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {type}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Short Bio
          </label>
          <textarea
            name="bio"
            value={form.bio}
            onChange={handleChange}
            maxLength={500}
            rows={3}
            placeholder="Summarize transmission comfort, highway experience, and routes..."
            className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-emerald-500 resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
        >
          {saving ? (licenseFile ? "Uploading & Inspecting Document..." : "Submitting...") : "Submit for KYC Review"}
        </button>
      </form>
    </AuthShell>
  );
}

function Field({
  label,
  name,
  type = "text",
  value,
  onChange,
  required,
}: {
  label: string;
  name: string;
  type?: string;
  value: string | number;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  required?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
        {label}
      </label>
      <input
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        required={required}
        min={type === "number" ? 0 : undefined}
        className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-emerald-500"
      />
    </div>
  );
}
