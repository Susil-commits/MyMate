import React, { useEffect, useState } from "react";
import { HiStatusOffline, HiCheckCircle } from "react-icons/hi";

export default function NetworkStatusBanner(): React.ReactElement | null {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const handleOffline = () => {
      setIsOnline(false);
      setJustReconnected(false);
      if (timer) clearTimeout(timer);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      timer = setTimeout(() => setJustReconnected(false), 3500);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (isOnline && !justReconnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 left-4 z-50 px-4 py-2.5 rounded-xl border shadow-lg text-xs font-semibold flex items-center gap-2 ${
        isOnline
          ? "bg-emerald-600 border-emerald-500 text-white"
          : "bg-amber-500 border-amber-400 text-slate-950"
      }`}
    >
      {isOnline ? (
        <>
          <HiCheckCircle className="w-4 h-4 shrink-0" />
          Connection restored
        </>
      ) : (
        <>
          <HiStatusOffline className="w-4 h-4 shrink-0" />
          You are offline — live dispatch and updates paused
        </>
      )}
    </div>
  );
}
