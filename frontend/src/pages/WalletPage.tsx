import React, { useState, useEffect, useCallback } from "react";
import {
  HiCreditCard,
  HiPlus,
  HiClock,
  HiArrowDown,
  HiArrowUp,
  HiCash,
  HiCheckCircle,
  HiDownload,
} from "react-icons/hi";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import toast from "react-hot-toast";
import BackButton from "../components/BackButton";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import { loadRazorpay } from "../utils/loadRazorpay";
import {
  RAZORPAY_KEY_ID,
  formatINR,
  newIdempotencyKey,
  escapeCSVCell,
} from "../utils/constants";

interface WalletTransaction {
  _id: string;
  type: "credit" | "debit";
  description: string;
  amount: number;
  createdAt: string;
}

interface PayoutItem {
  id?: string;
  _id?: string;
  amount: number;
  method: string;
  referenceId: string;
  status: string;
  upiId?: string;
  accountNumber?: string;
  ifscCode?: string;
  failureReason?: string;
  createdAt: string;
}

export default function WalletPage() {
  const { user, role } = useAuth();
  const isDriver = role === "driver" || user?.role === "driver";

  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [addAmount, setAddAmount] = useState("");
  const [adding, setAdding] = useState(false);

  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState<"upi" | "bank_transfer">("upi");
  const [upiId, setUpiId] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);

  const fetchWallet = useCallback(async () => {
    try {
      if (isDriver) {
        const [wRes, pRes] = await Promise.all([
          api.get("/drivers/wallet"),
          api.get("/drivers/payouts"),
        ]);
        setBalance(wRes.data.walletBalance || 0);
        setTransactions(wRes.data.transactions || []);
        setPayouts(pRes.data.payouts || []);
      } else {
        const { data } = await api.get("/wallet");
        setBalance(data.balance || 0);
        setTransactions(data.transactions || []);
      }
    } catch {
      toast.error("Failed to fetch wallet information");
    } finally {
      setLoading(false);
    }
  }, [isDriver]);

  useEffect(() => {
    fetchWallet();
  }, [fetchWallet]);

  const handleAddMoney = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(addAmount);
    if (!Number.isFinite(amount) || amount < 10 || amount > 100000) {
      toast.error("Wallet recharge amount must be between ₹10 and ₹100,000");
      return;
    }

    setAdding(true);
    try {
      await loadRazorpay();
      if (!window.Razorpay) throw new Error("Razorpay checkout failed to load");

      const { data } = await api.post(
        "/wallet/order",
        { amount },
        { headers: { "Idempotency-Key": newIdempotencyKey() } }
      );

      const checkoutKey = data.keyId || RAZORPAY_KEY_ID;
      if (!checkoutKey) throw new Error("Payment gateway key is not configured");

      const rzp = new window.Razorpay({
        key: checkoutKey,
        amount: Math.round(amount * 100),
        currency: "INR",
        name: "MyMate Wallet",
        description: "Wallet Recharge",
        order_id: data.orderId,
        handler: async (response: any) => {
          try {
            await api.post(
              "/wallet/verify",
              {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                amount,
              },
              { headers: { "Idempotency-Key": newIdempotencyKey() } }
            );
            toast.success("Wallet recharged");
            setAddAmount("");
            setAdding(false);
            fetchWallet();
          } catch (err: any) {
            toast.error(err.response?.data?.message || "Payment verification failed");
            setAdding(false);
          }
        },
        modal: {
          ondismiss: () => {
            setAdding(false);
            toast("Checkout cancelled", { icon: "ℹ️" });
          },
        },
        theme: { color: "#2563eb" },
      });

      rzp.on("payment.failed", (resp: any) => {
        toast.error(resp.error?.description || "Payment failed");
        setAdding(false);
      });
      rzp.open();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Could not initiate payment");
      setAdding(false);
    }
  };

  const handleWithdrawPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(withdrawAmount);

    if (!amount || amount < 100) {
      toast.error("Minimum payout withdrawal is ₹100.00");
      return;
    }
    if (amount > balance) {
      toast.error("Amount exceeds available balance");
      return;
    }

    if (payoutMethod === "upi") {
      if (!/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(upiId.trim())) {
        toast.error("Enter a valid UPI ID (e.g. driver@okhdfcbank)");
        return;
      }
    } else {
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode.trim().toUpperCase())) {
        toast.error("Enter a valid 11-character IFSC code");
        return;
      }
      if (accountNumber.trim().length < 9 || accountNumber.trim().length > 18) {
        toast.error("Account number must be 9 to 18 digits");
        return;
      }
      if (!accountHolder.trim()) {
        toast.error("Account holder name is required");
        return;
      }
    }

    setWithdrawing(true);
    try {
      const payload: any = { amount, method: payoutMethod };
      if (payoutMethod === "upi") {
        payload.upiId = upiId.trim();
      } else {
        payload.accountNumber = accountNumber.trim();
        payload.ifscCode = ifscCode.trim().toUpperCase();
        payload.accountHolder = accountHolder.trim();
      }

      const { data } = await api.post("/drivers/payout/request", payload, {
        headers: { "Idempotency-Key": newIdempotencyKey() },
      });
      toast.success(data.message || "Payout request submitted");
      setShowWithdrawModal(false);
      setWithdrawAmount("");
      setUpiId("");
      setAccountNumber("");
      setIfscCode("");
      setAccountHolder("");
      fetchWallet();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to submit payout request");
    } finally {
      setWithdrawing(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Loading wallet ledger...
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto pb-10">
      <BackButton
        to={isDriver ? "/driver/dashboard" : "/bookings"}
        label={isDriver ? "Back to Partner Dashboard" : "Back to Bookings"}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 my-5">
        <div className="bg-slate-900 dark:bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-7 text-white flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
              <span>{isDriver ? "Partner Earnings Balance" : "Wallet Balance"}</span>
              <HiCreditCard className="w-5 h-5 text-blue-400" />
            </div>
            <h1 className="text-4xl font-extrabold mt-2 tabular-nums">{formatINR(balance)}</h1>
            <p className="text-xs text-slate-400 mt-2">
              {isDriver
                ? "Settled upon trip completion and ready for UPI / IMPS payout."
                : "Instant payment source for bookings with zero checkout friction."}
            </p>
          </div>
          {isDriver && (
            <button
              type="button"
              onClick={() => setShowWithdrawModal(true)}
              disabled={balance < 100}
              className="mt-6 w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
            >
              <HiCash className="w-4 h-4" /> Withdraw Earnings
            </button>
          )}
        </div>

        {!isDriver ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 flex flex-col justify-center">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
              Add Funds to Wallet
            </h2>
            <form onSubmit={handleAddMoney} className="flex gap-2.5">
              <div className="relative flex-1">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-sm">
                  ₹
                </span>
                <input
                  type="number"
                  min="10"
                  max="100000"
                  step="any"
                  value={addAmount}
                  onChange={(e) => setAddAmount(e.target.value)}
                  placeholder="Amount (min 10)"
                  className="w-full pl-8 pr-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl text-sm outline-none focus:border-blue-500"
                />
              </div>
              <button
                type="submit"
                disabled={adding}
                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <HiPlus className="w-4 h-4" /> {adding ? "Wait..." : "Add"}
              </button>
            </form>
            <div className="flex gap-2 mt-3">
              {[500, 1000, 2000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAddAmount(String(amt))}
                  className="flex-1 py-1.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-lg text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer tabular-nums"
                >
                  +{formatINR(amt)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 flex flex-col justify-center">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-2">
              Escrow & Payout Terms
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3 leading-relaxed">
              Completed trips credit <strong className="text-slate-900 dark:text-white">90% net fare</strong> (after 10% platform fee) once the trip finishes.
            </p>
            <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <HiCheckCircle className="text-emerald-500 w-4 h-4 shrink-0" />
                UPI VPA & IMPS bank settlement
              </div>
              <div className="flex items-center gap-2">
                <HiCheckCircle className="text-emerald-500 w-4 h-4 shrink-0" />
                Zero withdrawal gateway fee
              </div>
              <div className="flex items-center gap-2">
                <HiCheckCircle className="text-emerald-500 w-4 h-4 shrink-0" />
                Minimum withdrawal: ₹100.00
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Driver Payout Requests History */}
      {isDriver && payouts.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 mb-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
            Withdrawal & Payout History
          </h2>
          <div className="space-y-2.5">
            {payouts.map((p) => (
              <div
                key={p.id || p._id || p.referenceId}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {p.method === "upi" ? `UPI (${p.upiId})` : `Bank (${p.ifscCode})`}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Ref: {p.referenceId} • {new Date(p.createdAt).toLocaleDateString()}
                  </p>
                  {p.failureReason && (
                    <p className="text-rose-600 dark:text-rose-400 mt-1">{p.failureReason}</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-sm text-slate-900 dark:text-white tabular-nums">
                    {formatINR(p.amount)}
                  </span>
                  <StatusBadge status={p.status} kind="neutral" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Wallet Ledger */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2">
            <HiClock className="w-4 h-4 text-slate-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Ledger History</h2>
          </div>
          {transactions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const header = ["Date", "Type", "Description", "Amount (INR)"].map(escapeCSVCell).join(",");
                const rows = transactions.map((txn) =>
                  [
                    new Date(txn.createdAt).toISOString(),
                    txn.type.toUpperCase(),
                    txn.description,
                    txn.type === "credit" ? txn.amount : -txn.amount,
                  ]
                    .map(escapeCSVCell)
                    .join(",")
                );
                const blob = new Blob([[header, ...rows].join("\n")], {
                  type: "text/csv;charset=utf-8;",
                });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = `mymate-wallet-statement-${new Date().toISOString().slice(0, 10)}.csv`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                URL.revokeObjectURL(url);
                toast.success("Wallet statement exported");
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <HiDownload className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )}
        </div>

        {transactions.length === 0 ? (
          <div className="text-center py-8 text-sm text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
            No transactions recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {transactions.map((txn) => (
              <div key={txn._id} className="py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      txn.type === "credit"
                        ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400"
                        : "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400"
                    }`}
                  >
                    {txn.type === "credit" ? <HiArrowDown /> : <HiArrowUp />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {txn.description}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {new Date(txn.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                <span
                  className={`font-bold text-sm shrink-0 tabular-nums ${
                    txn.type === "credit"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {txn.type === "credit" ? "+" : "-"}
                  {formatINR(txn.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={showWithdrawModal}
        onClose={() => setShowWithdrawModal(false)}
        title="Withdraw Partner Earnings"
        subtitle={`Available balance: ${formatINR(balance)}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleWithdrawPayout} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setPayoutMethod("upi")}
              className={`py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                payoutMethod === "upi"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              UPI VPA Transfer
            </button>
            <button
              type="button"
              onClick={() => setPayoutMethod("bank_transfer")}
              className={`py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                payoutMethod === "bank_transfer"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              Bank Transfer (IMPS)
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Amount (₹)
            </label>
            <input
              type="number"
              min="100"
              max={balance}
              step="1"
              required
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              placeholder="Minimum ₹100"
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:border-emerald-500"
            />
            <div className="flex gap-2 mt-2">
              {[500, 1000, 2000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={preset > balance}
                  onClick={() => setWithdrawAmount(String(preset))}
                  className="px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                >
                  ₹{preset}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setWithdrawAmount(String(Math.floor(balance)))}
                className="px-2.5 py-1 text-xs bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 rounded-lg font-semibold cursor-pointer"
              >
                Max
              </button>
            </div>
          </div>

          {payoutMethod === "upi" ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                UPI ID
              </label>
              <input
                type="text"
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="name@okbank"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none"
              />
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="text"
                required
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value)}
                placeholder="Account Holder Name"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none"
              />
              <input
                type="text"
                required
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="Account Number (9-18 digits)"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none"
              />
              <input
                type="text"
                required
                value={ifscCode}
                onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                placeholder="IFSC Code (e.g. HDFC0001234)"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono uppercase text-slate-900 dark:text-white outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={withdrawing || balance < 100}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {withdrawing ? "Submitting Payout..." : "Confirm Payout Request"}
          </button>
        </form>
      </Modal>
    </div>
  );
}
