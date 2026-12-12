import { Link } from "react-router-dom";
import { FaCar } from "react-icons/fa";

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#090d16] px-4">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-10 text-center">
        <div className="w-12 h-12 mx-auto rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-5">
          <FaCar className="w-5 h-5" />
        </div>
        <p className="font-mono text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
          Error 404
        </p>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">
          Route not found
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
          The page you requested does not exist or has been relocated.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 mt-7">
          <Link
            to="/"
            className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors"
          >
            Back to Home
          </Link>
          <Link
            to="/drivers"
            className="flex-1 py-2.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-sm font-semibold transition-colors"
          >
            Browse Drivers
          </Link>
        </div>
      </div>
    </div>
  );
}
