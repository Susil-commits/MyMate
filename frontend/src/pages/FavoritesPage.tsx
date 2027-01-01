import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { FaHeart } from "react-icons/fa";
import { HiLocationMarker } from "react-icons/hi";
import BackButton from "../components/BackButton";
import Avatar from "../components/Avatar";
import StatusBadge from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import { SkeletonList } from "../components/SkeletonLoader";
import api from "../api/axios";
import { formatINR } from "../utils/constants";

interface FavoriteDriver {
  _id: string;
  name: string;
  avatar?: { url?: string };
  locality?: string;
  bio?: string;
  experienceYears?: number;
  hourlyRate?: number;
  availability: "available" | "busy" | "offline";
}

export default function FavoritesPage() {
  const [favorites, setFavorites] = useState<FavoriteDriver[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFavorites = (isActive?: () => boolean) => {
    setLoading(true);
    setError(null);
    api
      .get("/favorites")
      .then(({ data }) => {
        if (!isActive || isActive()) setFavorites(data.favorites || []);
      })
      .catch((err: any) => {
        if (!isActive || isActive()) {
          setError(err?.response?.data?.message || "Failed to load saved chauffeurs");
        }
      })
      .finally(() => {
        if (!isActive || isActive()) setLoading(false);
      });
  };

  useEffect(() => {
    let active = true;
    loadFavorites(() => active);
    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <BackButton to="/drivers" label="Back to Drivers" />
      <div className="flex items-center justify-between mb-6 mt-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Saved Chauffeurs
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {favorites.length} bookmarked driver{favorites.length === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      {loading ? (
        <SkeletonList count={6} />
      ) : error ? (
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">{error}</p>
          <button
            type="button"
            onClick={() => loadFavorites()}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : favorites.length === 0 ? (
        <EmptyState
          icon={<FaHeart className="w-6 h-6 text-rose-500" />}
          title="No saved chauffeurs yet"
          description="Bookmark drivers you trust while browsing to re-book quickly anytime."
          action={
            <Link
              to="/drivers"
              className="inline-flex px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold"
            >
              Browse Drivers
            </Link>
          }
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {favorites.map((driver) => (
            <Link
              key={driver._id}
              to={`/drivers/${driver._id}`}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 card-hover flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start gap-3.5">
                  <Avatar src={driver.avatar} name={driver.name} size="md" />
                  <div className="flex-1 min-w-0">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                      {driver.name}
                    </h3>
                    <div className="flex items-center gap-1 mt-0.5 text-slate-500 dark:text-slate-400 text-xs">
                      <HiLocationMarker className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{driver.locality || "Verified Area"}</span>
                    </div>
                  </div>
                  <FaHeart className="w-4 h-4 text-rose-500 shrink-0 mt-1" />
                </div>

                {driver.bio && (
                  <p className="mt-3.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {driver.bio}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  {driver.experienceYears || 0} yrs exp
                  {driver.hourlyRate ? ` • ${formatINR(driver.hourlyRate)}/hr` : ""}
                </span>
                <StatusBadge status={driver.availability} kind="neutral" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
