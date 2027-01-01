import { ReactNode } from "react";
import { ErrorBoundary as ReactErrorBoundary, FallbackProps } from "react-error-boundary";
import { HiExclamationCircle } from "react-icons/hi";

function isChunkLoadError(message: string): boolean {
  return (
    message.includes("Failed to fetch dynamically imported module") ||
    message.includes("Expected a JavaScript-or-Wasm module script") ||
    message.includes("Importing a module script failed") ||
    message.includes("error loading dynamically imported module")
  );
}

function reloadAfterServiceWorkerUpdate(): void {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.allSettled(registrations.map((r) => r.update())))
      .catch(() => {})
      .finally(() => window.location.reload());
    return;
  }
  window.location.reload();
}

function ErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
  const errorMsg = (error as any)?.message || String(error);
  const isChunkError = isChunkLoadError(errorMsg);

  if (isChunkError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 transition-colors">
        <div className="text-center p-10 max-w-md w-full">
          <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
            <HiExclamationCircle className="w-10 h-10 text-blue-600 dark:text-blue-400" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Update Available</h1>
          <p className="text-gray-500 dark:text-gray-400 mb-6">
            A new version of MyMate was deployed. Please refresh to load the latest version.
          </p>
          <button
            onClick={reloadAfterServiceWorkerUpdate}
            className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 transition-all duration-200 cursor-pointer"
          >
            Refresh Now
          </button>
        </div>
      </div>
    );
  }

  const isProd = Boolean((import.meta as { env?: { PROD?: boolean } }).env?.PROD);
  const displayMessage = isProd
    ? "An unexpected error occurred. Please try again or return home."
    : errorMsg || "An unexpected error occurred";

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 transition-colors">
      <div className="text-center p-10 max-w-md w-full">
        <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
          <HiExclamationCircle className="w-10 h-10 text-red-500 dark:text-red-400" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Something went wrong</h1>
        <p className="text-gray-500 dark:text-gray-400 mb-6 break-words">{displayMessage}</p>
        <button
          onClick={() => {
            resetErrorBoundary();
            window.location.href = "/";
          }}
          className="px-6 py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 transition-all duration-200 cursor-pointer"
        >
          Go Home
        </button>
      </div>
    </div>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

export default function ErrorBoundary({ children }: ErrorBoundaryProps) {
  return (
    <ReactErrorBoundary
      FallbackComponent={ErrorFallback}
      onError={(error) => {
        const msg = (error as any)?.message || String(error);
        if (isChunkLoadError(msg)) {
          try {
            const hasRetried = window.sessionStorage.getItem("chunk_load_failed_retry");
            if (!hasRetried) {
              window.sessionStorage.setItem("chunk_load_failed_retry", "true");
              reloadAfterServiceWorkerUpdate();
            }
          } catch {
            // sessionStorage may be unavailable in strict private-browsing/iframe contexts
          }
        }
      }}
      onReset={() => {
        // Reset state here if needed
      }}
    >
      {children}
    </ReactErrorBoundary>
  );
}
