import { useState, ChangeEvent, FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { HiMail, HiPhone } from "react-icons/hi";
import PasswordField from "../components/PasswordField";
import AuthShell from "../components/AuthShell";
import toast from "react-hot-toast";

export default function DriverRegisterPage() {
  const [form, setForm] = useState({
    email: "",
    password: "",
    confirmPassword: "",
    gender: "",
    phone: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  const isConfirmTouched = form.confirmPassword.length > 0;
  const passwordsMatch = form.password === form.confirmPassword;
  const confirmError = isConfirmTouched && !passwordsMatch ? "Passwords do not match" : undefined;
  const matchSuccess = isConfirmTouched && passwordsMatch && form.password.length >= 6;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (!passwordsMatch) {
      toast.error("Passwords do not match");
      return;
    }
    setSubmitting(true);
    try {
      const { confirmPassword: _, ...payload } = form;
      await register("/auth/driver/register", payload);
      toast.success("Partner account created. Sign in to submit your KYC profile.");
      navigate("/driver/login");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      badge="Driver Partner Onboarding"
      title="Apply as a verified chauffeur"
      subtitle="Create your partner credentials now and upload your driver license in step two."
      accent="emerald"
      asideTitle="Build recurring corporate and personal chauffeur income."
      asideBody="Complete your profile after sign-up to get matched with nearby riders and enterprise shift rosters."
      footer={
        <span>
          Already registered?{" "}
          <Link to="/driver/login" className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline">
            Partner Sign In
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Email Address
          </label>
          <div className="relative">
            <HiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              id="email"
              type="email"
              name="email"
              required
              value={form.email}
              onChange={handleChange}
              placeholder="driver@email.com"
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="phone" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Mobile Number
            </label>
            <div className="relative">
              <HiPhone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                id="phone"
                type="tel"
                name="phone"
                required
                value={form.phone}
                onChange={handleChange}
                placeholder="+91 98765 43210"
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="gender" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Gender
            </label>
            <select
              id="gender"
              name="gender"
              required
              value={form.gender}
              onChange={handleChange}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
            >
              <option value="">Select gender</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>

        <PasswordField
          id="password"
          name="password"
          label="Password"
          required
          minLength={6}
          value={form.password}
          onChange={handleChange}
          placeholder="Minimum 6 characters"
          accentColor="green"
        />

        <PasswordField
          id="confirmPassword"
          name="confirmPassword"
          label="Confirm Password"
          required
          minLength={6}
          value={form.confirmPassword}
          onChange={handleChange}
          placeholder="Re-enter password"
          error={confirmError}
          matchSuccess={matchSuccess}
          accentColor="green"
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
        >
          {submitting ? "Creating partner account..." : "Register as Driver"}
        </button>
      </form>
    </AuthShell>
  );
}
