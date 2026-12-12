import { useState, FormEvent } from "react";
import { Link } from "react-router-dom";
import api from "../api/axios";
import { HiMail, HiCheckCircle } from "react-icons/hi";
import AuthShell from "../components/AuthShell";
import toast from "react-hot-toast";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"user" | "driver">("user");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const loginPath = role === "driver" ? "/driver/login" : "/user/login";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post("/auth/forgot-password", { email, role });
      setSent(true);
      toast.success("If an account matches, a reset link has been sent");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to send reset email");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      badge="Account Recovery"
      title={sent ? "Check your inbox" : "Reset your password"}
      subtitle={
        sent
          ? `We sent reset instructions to ${email} if a ${role} account exists.`
          : "Select your account type and enter the email associated with your profile."
      }
      accent={role === "driver" ? "emerald" : "blue"}
      footer={
        <Link to={loginPath} className="text-blue-600 dark:text-blue-400 font-semibold hover:underline">
          ← Back to sign in
        </Link>
      }
    >
      {sent ? (
        <div className="p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-3">
          <HiCheckCircle className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-sm text-emerald-900 dark:text-emerald-200">
            <p className="font-semibold">Reset email queued</p>
            <p className="text-xs mt-1 opacity-80">
              Follow the time-limited link inside the message to choose a new password.
            </p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setRole("user")}
              className={`py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                role === "user"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              Customer
            </button>
            <button
              type="button"
              onClick={() => setRole("driver")}
              className={`py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                role === "driver"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              Driver Partner
            </button>
          </div>

          <div>
            <label htmlFor="recover-email" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <HiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                id="recover-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
          >
            {loading ? "Sending..." : "Send Reset Link"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
