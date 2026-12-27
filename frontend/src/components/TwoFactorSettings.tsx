import { useState, FormEvent } from "react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import toast from "react-hot-toast";

interface SetupData {
  qrCodeUrl: string;
  secret: string;
}

export default function TwoFactorSettings() {
  const { user, loadUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [setupData, setSetupData] = useState<SetupData | null>(null);
  const [token, setToken] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [showDisableForm, setShowDisableForm] = useState(false);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const { data } = await api.post("/2fa/generate");
      setSetupData(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to initiate 2FA setup");
    } finally {
      setLoading(false);
    }
  };

  const handleEnable = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || token.trim().length < 6) {
      toast.error("Please enter a valid 6-digit code");
      return;
    }
    setLoading(true);
    try {
      await api.post("/2fa/enable", { token: token.trim() });
      toast.success("Two-Factor Authentication enabled");
      setSetupData(null);
      setToken("");
      await loadUser();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to verify token");
    } finally {
      setLoading(false);
    }
  };

  const handleDisable = async (e: FormEvent) => {
    e.preventDefault();
    if (!disablePassword) {
      toast.error("Please enter your account password to disable 2FA");
      return;
    }
    if (!disableCode || disableCode.trim().length < 6) {
      toast.error("Please enter your current 6-digit authenticator code");
      return;
    }
    setLoading(true);
    try {
      await api.post("/2fa/disable", {
        password: disablePassword,
        token: disableCode.trim(),
      });
      toast.success("Two-Factor Authentication disabled");
      setDisableCode("");
      setDisablePassword("");
      setShowDisableForm(false);
      await loadUser();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to disable 2FA");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Two-Factor Authentication
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Protect sign-ins with an authenticator app time-based OTP.
          </p>
        </div>
        {user?.isTwoFactorEnabled ? (
          <span className="px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60 text-xs font-semibold rounded-md">
            Enabled
          </span>
        ) : (
          <span className="px-3 py-1 bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 text-xs font-semibold rounded-md">
            Disabled
          </span>
        )}
      </div>

      {!user?.isTwoFactorEnabled && !setupData && (
        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="px-5 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {loading ? "Generating..." : "Set up 2FA"}
        </button>
      )}

      {user?.isTwoFactorEnabled && !showDisableForm && (
        <button
          type="button"
          onClick={() => setShowDisableForm(true)}
          className="px-4 py-2 border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
        >
          Disable 2FA
        </button>
      )}

      {user?.isTwoFactorEnabled && showDisableForm && (
        <form
          onSubmit={handleDisable}
          className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3 max-w-sm"
        >
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Confirm your password and current 6-digit authenticator code to disable 2FA
          </p>
          <input
            type="password"
            value={disablePassword}
            onChange={(e) => setDisablePassword(e.target.value)}
            placeholder="Account password"
            autoComplete="current-password"
            className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-rose-500"
          />
          <input
            type="text"
            value={disableCode}
            onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, ""))}
            placeholder="000000"
            maxLength={6}
            className="w-full px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-center tracking-[0.4em] font-mono text-base font-bold text-slate-900 dark:text-white outline-none focus:border-rose-500"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Disabling..." : "Confirm Disable"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDisableForm(false);
                setDisableCode("");
                setDisablePassword("");
              }}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {setupData && (
        <div className="p-6 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800/50 space-y-6">
          <div className="text-center">
            <h3 className="font-semibold text-slate-900 dark:text-white mb-2">
              Scan this QR Code
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
              Open your authenticator app (Google Authenticator, 1Password, Authy) and scan below.
            </p>
            <div className="bg-white p-3 inline-block rounded-xl border border-slate-200 mb-4">
              <img src={setupData.qrCodeUrl} alt="2FA QR Code" className="w-44 h-44 mx-auto" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manual setup key:{" "}
              <strong className="font-mono text-slate-900 dark:text-white block mt-1 tracking-wider">
                {setupData.secret}
              </strong>
            </p>
          </div>

          <form onSubmit={handleEnable} className="max-w-xs mx-auto space-y-3">
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 text-center">
              Verify 6-digit Setup Code
            </label>
            <input
              type="text"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="000000"
              maxLength={6}
              className="w-full px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-center tracking-[0.45em] font-mono text-lg font-bold text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2.5 bg-slate-900 dark:bg-blue-600 text-white rounded-xl text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {loading ? "Verifying..." : "Verify & Enable"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSetupData(null);
                  setToken("");
                }}
                className="px-4 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
