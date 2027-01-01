import { useState, FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { HiMail } from "react-icons/hi";
import PasswordField from "../components/PasswordField";
import AuthShell from "../components/AuthShell";
import toast from "react-hot-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";

const loginSchema = z.object({
  email: z.string().min(1, "Email is required").email("Invalid email format"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginFormData = z.infer<typeof loginSchema>;

export default function UserLoginPage() {
  const [submitting, setSubmitting] = useState(false);
  const { login, verify2FA } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2>(1);
  const [challengeToken, setChallengeToken] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [twoFactorToken, setTwoFactorToken] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginFormData) => {
    setSubmitting(true);
    try {
      const result = await login("/auth/user/login", data);
      if ("requires2FA" in result && result.requires2FA) {
        setLoginEmail(result.email);
        setChallengeToken(result.challengeToken || "");
        setStep(2);
        toast("Enter the 6-digit code from your authenticator app", { icon: "🔒" });
      } else {
        toast.success("Welcome back");
        navigate("/drivers");
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Invalid email or password");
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
        role: "user",
      });
      toast.success("Signed in successfully");
      navigate("/drivers");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Invalid verification code");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      badge="Customer Account"
      title={step === 1 ? "Sign in to MyMate" : "Two-Factor Verification"}
      subtitle={
        step === 1
          ? "Book verified chauffeurs, manage corporate rosters, and track trips in real time."
          : `Enter the 6-digit code generated for ${loginEmail}.`
      }
      accent="blue"
      footer={
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            New here?{" "}
            <Link to="/user/register" className="text-blue-600 dark:text-blue-400 font-semibold hover:underline">
              Create customer account
            </Link>
          </span>
          <Link to="/driver/login" className="text-slate-600 dark:text-slate-300 font-medium hover:underline">
            Sign in as Driver →
          </Link>
        </div>
      }
    >
      {step === 1 ? (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <HiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                id="email"
                type="email"
                {...register("email")}
                placeholder="you@company.com"
                className={`w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border ${
                  errors.email
                    ? "border-rose-500"
                    : "border-slate-200 dark:border-slate-700 focus:border-blue-500"
                } rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 outline-none`}
              />
            </div>
            {errors.email && <p className="text-rose-500 text-xs mt-1">{errors.email.message}</p>}
          </div>

          <PasswordField
            id="password"
            label="Password"
            placeholder="••••••••"
            accentColor="blue"
            error={errors.password?.message}
            {...register("password")}
          />

          <div className="flex justify-end">
            <Link
              to="/forgot-password"
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? "Signing in..." : "Sign In"}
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
              className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-center tracking-[0.45em] font-mono text-xl font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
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
            Use a different account
          </button>
        </form>
      )}
    </AuthShell>
  );
}
