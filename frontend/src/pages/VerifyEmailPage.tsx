import { useState, useEffect, FormEvent } from "react";
import { useSearchParams, useParams, Link } from "react-router-dom";
import api from "../api/axios";
import AuthShell from "../components/AuthShell";
import { HiCheckCircle, HiExclamationCircle, HiMail } from "react-icons/hi";
import toast from "react-hot-toast";

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const params = useParams<{ token?: string }>();
  const token = searchParams.get("token") || params.token || "";
  const initialRole = (searchParams.get("role") === "driver" ? "driver" : "user") as "user" | "driver";

  const [status, setStatus] = useState<"verifying" | "missing" | "success" | "error">(
    token ? "verifying" : "missing"
  );
  const [resendEmail, setResendEmail] = useState("");
  const [resendRole, setResendRole] = useState<"user" | "driver">(initialRole);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const verify = async () => {
      try {
        await api.post("/auth/verify-email", { token, role: initialRole });
        if (active) {
          setStatus("success");
          toast.success("Email verified successfully");
        }
      } catch (err: any) {
        if (active) {
          setStatus("error");
          toast.error(err.response?.data?.message || "Verification link expired or invalid");
        }
      }
    };
    verify();
    return () => {
      active = false;
    };
  }, [token, initialRole]);

  const handleResend = async (e: FormEvent) => {
    e.preventDefault();
    if (!resendEmail.trim()) return;
    setResending(true);
    try {
      await api.post("/auth/resend-verification", {
        email: resendEmail.trim(),
        role: resendRole,
      });
      toast.success("Verification email resent if account is unverified");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not resend verification email");
    } finally {
      setResending(false);
    }
  };

  const loginPath = initialRole === "driver" ? "/driver/login" : "/user/login";

  return (
    <AuthShell
      badge="Email Verification"
      title={
        status === "verifying"
          ? "Verifying your email..."
          : status === "success"
          ? "Email verified"
          : "Verify your email address"
      }
      subtitle="Confirming email ownership secures receipts, recovery links, and trip alerts."
      footer={
        <Link to={loginPath} className="text-blue-600 dark:text-blue-400 font-semibold hover:underline">
          Proceed to Sign In →
        </Link>
      }
    >
      {status === "verifying" && (
        <div className="py-6 flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
          <div className="w-5 h-5 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-blue-600 animate-spin" />
          Validating verification token...
        </div>
      )}

      {status === "success" && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-3">
            <HiCheckCircle className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="text-sm text-emerald-900 dark:text-emerald-200">
              <p className="font-semibold">Account email confirmed</p>
              <p className="text-xs mt-1 opacity-85">You can now sign in and manage bookings normally.</p>
            </div>
          </div>
          <Link
            to={loginPath}
            className="inline-flex justify-center w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors"
          >
            Go to Login
          </Link>
        </div>
      )}

      {(status === "error" || status === "missing") && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3">
            <HiExclamationCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              {status === "error"
                ? "This verification token has expired or was already used. Request a fresh verification link below."
                : "No verification token was detected in the URL. Request a new link below."}
            </p>
          </div>

          <form onSubmit={handleResend} className="space-y-3">
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {(["user", "driver"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setResendRole(r)}
                  className={`py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    resendRole === r
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <div className="relative">
              <HiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="email"
                required
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
                placeholder="Enter your account email"
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={resending}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
            >
              {resending ? "Sending..." : "Resend Verification Link"}
            </button>
          </form>
        </div>
      )}
    </AuthShell>
  );
}
