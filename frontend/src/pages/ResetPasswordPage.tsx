import { useState, FormEvent } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import PasswordField from "../components/PasswordField";
import AuthShell from "../components/AuthShell";
import toast from "react-hot-toast";

export default function ResetPasswordPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { loadUser } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<"user" | "driver">("user");
  const [loading, setLoading] = useState(false);

  const isConfirmTouched = confirmPassword.length > 0;
  const passwordsMatch = password === confirmPassword;
  const confirmError = isConfirmTouched && !passwordsMatch ? "Passwords do not match" : undefined;
  const matchSuccess = isConfirmTouched && passwordsMatch && password.length >= 6;
  const loginPath = role === "driver" ? "/driver/login" : "/user/login";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) {
      toast.error("Reset token is missing from this link");
      return;
    }
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (!passwordsMatch) {
      toast.error("Passwords do not match");
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/reset-password", { token, password, role });
      await loadUser();
      toast.success("Password updated");
      navigate(role === "driver" ? "/driver/dashboard" : "/drivers");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Invalid or expired reset token");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      badge="Set New Password"
      title="Choose a new password"
      subtitle="Updating your password rotates session tokens across other devices."
      accent={role === "driver" ? "emerald" : "blue"}
      footer={
        <Link to={loginPath} className="text-blue-600 dark:text-blue-400 font-semibold hover:underline">
          ← Back to sign in
        </Link>
      }
    >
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

        <PasswordField
          id="new-password"
          label="New Password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Minimum 6 characters"
          accentColor={role === "driver" ? "green" : "blue"}
        />

        <PasswordField
          id="confirm-password"
          label="Confirm New Password"
          required
          minLength={6}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Re-enter new password"
          error={confirmError}
          matchSuccess={matchSuccess}
          accentColor={role === "driver" ? "green" : "blue"}
        />

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
        >
          {loading ? "Saving..." : "Save Password & Sign In"}
        </button>
      </form>
    </AuthShell>
  );
}
