import { useState, FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { HiMail, HiKey } from "react-icons/hi";
import PasswordField from "../components/PasswordField";
import AuthShell from "../components/AuthShell";
import toast from "react-hot-toast";

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || !code.trim()) {
      toast.error("Email, password, and admin security code are required");
      return;
    }
    setSubmitting(true);
    try {
      await login("/auth/admin/login", {
        email: email.trim().toLowerCase(),
        password,
        code: code.trim(),
      });
      toast.success("Admin session authenticated");
      navigate("/admin/dashboard");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Invalid admin credentials");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      badge="Operations & Compliance"
      title="Admin Console Sign In"
      subtitle="Restricted access for KYC adjudication, SOS response, payouts, and audit governance."
      accent="slate"
      asideTitle="Full operational visibility with immutable audit logs."
      asideBody="Every KYC decision, payout release, refund, and incident update is logged with operator attribution."
      highlights={[
        { label: "AI OCR KYC Review", detail: "Inspect uploaded license images against claimed IDs" },
        { label: "Live SOS Dispatch Desk", detail: "Track active incidents and coordinate responses" },
        { label: "Payout & CSV Controls", detail: "Approve disbursements and export ledger audits" },
      ]}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="admin-email" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Admin Email
          </label>
          <div className="relative">
            <HiMail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              id="admin-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@mymate.com"
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500 outline-none"
            />
          </div>
        </div>

        <PasswordField
          id="admin-password"
          label="Password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          accentColor="gray"
        />

        <div>
          <label htmlFor="admin-code" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Admin Security Code
          </label>
          <div className="relative">
            <HiKey className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              id="admin-code"
              type="password"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Enter operations security code"
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500 outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
        >
          {submitting ? "Authenticating..." : "Enter Admin Console"}
        </button>
      </form>
    </AuthShell>
  );
}
