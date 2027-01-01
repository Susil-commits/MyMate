import { useState, FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { HiMail } from "react-icons/hi";
import PasswordField from "../components/PasswordField";
import AuthShell from "../components/AuthShell";
import toast from "react-hot-toast";

export default function DriverLoginPage() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [submitting, setSubmitting] = useState(false);
  const { login, verify2FA } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2>(1);
  const [challengeToken, setChallengeToken] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [twoFactorToken, setTwoFactorToken] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result = await login("/auth/driver/login", form);
      if ("requires2FA" in result && result.requires2FA) {
        setLoginEmail(result.email);
        setChallengeToken(result.challengeToken || "");
        setStep(2);
        toast("Enter your 2FA code", { icon: "🔒" });
      } else {
        toast.success("Signed in to Driver Partner Console");
        navigate("/driver/dashboard");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Invalid credentials");
    } finally {
      setSubmitting(false);
    }
  };

  const onVerify2FA = async (e: FormEvent) => {
    e.preventDefault();
    if (!twoFactorToken || twoFactorToken.trim().length < 6) {
      toast.error("Please enter a valid 6-digit 2FA code");
      return;
    }
    setSubmitting(true);
    try {
      await verify2FA("/2fa/verify-login", {
        challengeToken,
        email: loginEmail,
        token: twoFactorToken.trim(),
        role: "driver",
      });
      toast.success("Signed in successfully");
      navigate("/driver/dashboard");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Verification failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      badge="Chauffeur Partner Portal"
      title={step === 1 ? "Driver Partner Sign In" : "Two-Factor Verification"}
      subtitle={
        step === 1
          ? "Manage trip requests, toggle dispatch radar availability, and withdraw UPI payouts."
          : `Enter the 6-digit code for ${loginEmail}.`
      }
      accent="emerald"
      asideTitle="Keep 90% of every completed trip with instant ledger settlement."
      asideBody="Once a rider finishes their trip, your escrowed share moves straight into your payout-ready MyMate wallet."
      highlights={[
        { label: "Live Dispatch Radar", detail: "Toggle availability anytime from your dashboard" },
        { label: "OTP-Verified Handshake", detail: "Zero trip disputes with start-PIN verification" },
        { label: "Direct UPI & Bank Payouts", detail: "Fast withdrawals with clear fee ledgers" },
      ]}
      footer={
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            New partner?{" "}
            <Link to="/driver/register" className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline">
              Apply to drive
            </Link>
          </span>
          <Link to="/user/login" className="text-slate-600 dark:text-slate-300 font-medium hover:underline">
            Customer Sign In →
          </Link>
        </div>
      }
    >
      {step === 1 ? (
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
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="partner@mymate.in"
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
              />
            </div>
          </div>

          <PasswordField
            id="password"
            label="Password"
            required
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="••••••••"
            accentColor="green"
          />

          <div className="flex justify-end">
            <Link
              to="/forgot-password"
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? "Signing in..." : "Sign In to Partner Console"}
          </button>
        </form>
      ) : (
        <form onSubmit={onVerify2FA} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Authenticator Code
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={twoFactorToken}
              onChange={(e) => setTwoFactorToken(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              maxLength={6}
              autoFocus
              className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-center tracking-[0.45em] font-mono text-xl font-bold text-slate-900 dark:text-white outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? "Verifying..." : "Verify & Continue"}
          </button>
          <button
            type="button"
            onClick={() => {
              setStep(1);
              setTwoFactorToken("");
              setChallengeToken("");
            }}
            className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            Back to login
          </button>
        </form>
      )}
    </AuthShell>
  );
}
