import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useInView } from "react-intersection-observer";
import {
  HiStar,
  HiLocationMarker,
  HiClock,
  HiSearch,
  HiX,
  HiViewGrid,
  HiMap,
  HiSparkles,
} from "react-icons/hi";
import api from "../api/axios";
import { useDebounce } from "../hooks/useDebounce";
import { hireTypes, vehicleTypes, formatINR, resolveAssetUrl } from "../utils/constants";
import { SkeletonList } from "../components/SkeletonLoader";
import DriverQuickViewModal from "../components/DriverQuickViewModal";
import DriverRadarMap from "../components/DriverRadarMap";
import Avatar from "../components/Avatar";
import EmptyState from "../components/EmptyState";
import toast from "react-hot-toast";

const sortOptions = [
  { value: "rating", label: "Top Rated" },
  { value: "experience", label: "Most Experienced" },
  { value: "price_low", label: "Price: Low to High" },
  { value: "price_high", label: "Price: High to Low" },
  { value: "newest", label: "Newest" },
];

const inputClass =
  "w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none";

interface SearchDriver {
  _id: string;
  name: string;
  avatar?: { url?: string };
  locality?: string;
  averageRating?: number;
  totalReviews?: number;
  vehicleTypes?: string[];
  aiScore?: number;
  experienceYears?: number;
  hourlyRate?: number;
}

interface FilterState {
  locality: string;
  minExperience: string;
  minRating: string;
  vehicleType: string;
  hireType: string;
  languages: string;
  minRate: string;
  maxRate: string;
  sort: string;
  [key: string]: string;
}

export default function DriverSearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [drivers, setDrivers] = useState<SearchDriver[]>([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"list" | "radar">("list");
  const [smartMatchActive, setSmartMatchActive] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const { ref: observerRef, inView } = useInView({ threshold: 0.1 });

  const [filters, setFilters] = useState<FilterState>({
    locality: searchParams.get("locality") || "",
    minExperience: searchParams.get("minExperience") || "",
    minRating: searchParams.get("minRating") || "",
    vehicleType: searchParams.get("vehicleType") || "",
    hireType: searchParams.get("hireType") || "",
    languages: searchParams.get("languages") || "",
    minRate: searchParams.get("minRate") || "",
    maxRate: searchParams.get("maxRate") || "",
    sort: searchParams.get("sort") || "rating",
  });

  const debouncedLocality = useDebounce(filters.locality, 350);
  const debouncedLanguages = useDebounce(filters.languages, 350);
  const debouncedMinRate = useDebounce(filters.minRate, 350);
  const debouncedMaxRate = useDebounce(filters.maxRate, 350);

  useEffect(() => {
    if (!smartMatchActive && inView && !loading && !loadingMore && page < pagination.pages) {
      setPage((prev) => prev + 1);
    }
  }, [smartMatchActive, inView, loading, loadingMore, page, pagination.pages]);

  useEffect(() => {
    if (smartMatchActive) return;
    let active = true;
    const run = async () => {
      if (page === 1) setLoading(true);
      else setLoadingMore(true);

      try {
        const params = new URLSearchParams();
        const queryFilters: Record<string, string> = {
          minExperience: filters.minExperience,
          minRating: filters.minRating,
          vehicleType: filters.vehicleType,
          hireType: filters.hireType,
          locality: debouncedLocality,
          languages: debouncedLanguages,
          minRate: debouncedMinRate,
          maxRate: debouncedMaxRate,
          sort: filters.sort !== "rating" ? filters.sort : "",
        };
        Object.entries({ ...queryFilters, page: String(page), limit: "12" }).forEach(
          ([key, val]) => {
            if (val) params.append(key, String(val));
          }
        );
        const { data } = await api.get(`/drivers?${params}`);
        if (!active) return;

        setDrivers((prev) => (page === 1 ? data.drivers || [] : [...prev, ...(data.drivers || [])]));
        setPagination({
          pages: data.pagination?.totalPages ?? data.pagination?.pages ?? 1,
          total: data.pagination?.total || 0,
        });
      } catch (err) {
        if (active) console.error("Failed to fetch drivers:", err);
      } finally {
        if (active) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    };
    run();
    return () => {
      active = false;
    };
  }, [
    smartMatchActive,
    reloadNonce,
    debouncedLocality,
    debouncedLanguages,
    debouncedMinRate,
    debouncedMaxRate,
    filters.minExperience,
    filters.minRating,
    filters.vehicleType,
    filters.hireType,
    filters.sort,
    page,
  ]);

  const syncUrl = (newFilters: FilterState) => {
    const params = new URLSearchParams();
    Object.entries(newFilters).forEach(([k, v]) => {
      if (v) params.append(k, v);
    });
    setSearchParams(params);
  };

  const handleFilterChange = (key: string, value: string) => {
    setSmartMatchActive(false);
    const newFilters = { ...filters, [key]: value };
    setFilters(newFilters);
    setPage(1);
    syncUrl(newFilters);
  };

  const clearFilters = () => {
    const cleared: FilterState = {
      locality: "",
      minExperience: "",
      minRating: "",
      vehicleType: "",
      hireType: "",
      languages: "",
      minRate: "",
      maxRate: "",
      sort: "rating",
    };
    setSmartMatchActive(false);
    setFilters(cleared);
    setPage(1);
    setReloadNonce((n) => n + 1);
    syncUrl(cleared);
  };

  const runSmartMatch = async () => {
    setLoading(true);
    let coords = { lat: 19.076, lng: 72.8777 };
    if ("geolocation" in navigator) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            timeout: 4000,
            enableHighAccuracy: false,
          });
        });
        coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      } catch {
        // Fallback coordinates if geolocation permission declined
      }
    }

    try {
      const qs = new URLSearchParams({
        hireType: filters.hireType,
        vehicleType: filters.vehicleType,
        lat: String(coords.lat),
        lng: String(coords.lng),
      });
      const { data } = await api.get(`/ai/recommend?${qs.toString()}`);
      setSmartMatchActive(true);
      setDrivers(data.recommended || []);
      setPagination({ pages: 1, total: (data.recommended || []).length });
      toast.success("Top matched chauffeurs ranked for your request");
    } catch {
      toast.error("Could not run Smart Match right now");
    } finally {
      setLoading(false);
    }
  };

  const exitSmartMatch = () => {
    setSmartMatchActive(false);
    setPage(1);
    setReloadNonce((n) => n + 1);
  };

  const activeFilterCount = useMemo(
    () =>
      [
        "locality",
        "minExperience",
        "minRating",
        "vehicleType",
        "hireType",
        "languages",
        "minRate",
        "maxRate",
      ].filter((k) => filters[k]).length,
    [filters]
  );

  return (
    <>
      <div>
        <div className="flex items-start sm:items-center justify-between mb-6 flex-wrap gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Verified Chauffeurs
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {smartMatchActive
                ? `${drivers.length} top AI-matched candidates`
                : `${pagination.total} background-checked drivers available`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "list"
                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <HiViewGrid className="w-4 h-4" />
                Directory
              </button>
              <button
                type="button"
                onClick={() => setViewMode("radar")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "radar"
                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <HiMap className="w-4 h-4" />
                Live Radar
              </button>
            </div>

            {smartMatchActive ? (
              <button
                type="button"
                onClick={exitSmartMatch}
                className="px-3.5 py-2 bg-slate-900 dark:bg-slate-800 text-white rounded-xl text-xs font-semibold border border-slate-700 hover:opacity-90 flex items-center gap-1.5 cursor-pointer"
              >
                <HiX className="w-4 h-4" />
                Exit Smart Match
              </button>
            ) : (
              <button
                type="button"
                onClick={runSmartMatch}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <HiSparkles className="w-4 h-4" />
                Smart Match
              </button>
            )}

            {viewMode === "list" && (
              <select
                value={filters.sort}
                onChange={(e) => handleFilterChange("sort", e.target.value)}
                aria-label="Sort drivers"
                className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-blue-500"
              >
                {sortOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {viewMode === "radar" ? (
          <DriverRadarMap onSelectDriver={(id) => setSelectedDriverId(id)} />
        ) : (
          <>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <HiSearch className="w-4 h-4 text-slate-400" />
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    Filter Criteria
                  </span>
                  {activeFilterCount > 0 && (
                    <span className="px-2 py-0.5 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs rounded-md font-semibold">
                      {activeFilterCount} active
                    </span>
                  )}
                </div>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 cursor-pointer"
                  >
                    <HiX className="w-4 h-4" /> Reset
                  </button>
                )}
              </div>

              <form onSubmit={(e) => e.preventDefault()}>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
                  <div>
                    <label htmlFor="locality" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Locality
                    </label>
                    <input
                      id="locality"
                      type="text"
                      placeholder="City or area"
                      value={filters.locality}
                      onChange={(e) => handleFilterChange("locality", e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="minExperience" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Min Exp (yrs)
                    </label>
                    <input
                      id="minExperience"
                      type="number"
                      min="0"
                      value={filters.minExperience}
                      onChange={(e) => handleFilterChange("minExperience", e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="minRating" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Min Rating
                    </label>
                    <select
                      id="minRating"
                      value={filters.minRating}
                      onChange={(e) => handleFilterChange("minRating", e.target.value)}
                      className={inputClass}
                    >
                      <option value="">Any</option>
                      <option value="3">3.0+</option>
                      <option value="3.5">3.5+</option>
                      <option value="4">4.0+</option>
                      <option value="4.5">4.5+</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="vehicleType" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Vehicle
                    </label>
                    <select
                      id="vehicleType"
                      value={filters.vehicleType}
                      onChange={(e) => handleFilterChange("vehicleType", e.target.value)}
                      className={inputClass}
                    >
                      <option value="">All</option>
                      {vehicleTypes.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="hireType" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Hire Type
                    </label>
                    <select
                      id="hireType"
                      value={filters.hireType}
                      onChange={(e) => handleFilterChange("hireType", e.target.value)}
                      className={inputClass}
                    >
                      <option value="">All</option>
                      {hireTypes.map((h) => (
                        <option key={h.value} value={h.value}>
                          {h.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="languages" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Languages
                    </label>
                    <input
                      id="languages"
                      type="text"
                      placeholder="English, Hindi"
                      value={filters.languages}
                      onChange={(e) => handleFilterChange("languages", e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>

                {filters.hireType && (
                  <div className="mt-3.5 pt-3.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-3.5 max-w-md">
                    <div>
                      <label htmlFor="minRate" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Min Rate ({filters.hireType === "temporary" ? "₹/hr" : "₹/day"})
                      </label>
                      <input
                        id="minRate"
                        type="number"
                        min="0"
                        placeholder="0"
                        value={filters.minRate}
                        onChange={(e) => handleFilterChange("minRate", e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="maxRate" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Max Rate ({filters.hireType === "temporary" ? "₹/hr" : "₹/day"})
                      </label>
                      <input
                        id="maxRate"
                        type="number"
                        min="0"
                        placeholder="No limit"
                        value={filters.maxRate}
                        onChange={(e) => handleFilterChange("maxRate", e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                )}
              </form>
            </div>

            {loading ? (
              <div className="mt-6">
                <SkeletonList count={6} />
              </div>
            ) : drivers.length === 0 ? (
              <div className="mt-8">
                <EmptyState
                  icon={<HiSearch className="w-6 h-6" />}
                  title="No drivers matched your filters"
                  description="Try clearing locality constraints or switching vehicle type."
                  action={
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  }
                />
              </div>
            ) : (
              <>
                <div className="mt-6 grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {drivers.map((driver) => (
                    <button
                      type="button"
                      key={driver._id}
                      onClick={() => setSelectedDriverId(driver._id)}
                      className="w-full text-left bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 card-hover cursor-pointer flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start gap-3.5">
                          <Avatar
                            src={resolveAssetUrl(driver.avatar)}
                            name={driver.name}
                            size="md"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                                {driver.name}
                              </h3>
                              <div className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 dark:text-white shrink-0 tabular-nums">
                                <HiStar className="w-4 h-4 text-amber-500" />
                                {driver.averageRating ? driver.averageRating.toFixed(1) : "New"}
                                <span className="text-slate-400 font-normal">
                                  ({driver.totalReviews || 0})
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 mt-0.5 text-slate-500 dark:text-slate-400 text-xs">
                              <HiLocationMarker className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{driver.locality || "Metro Area"}</span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {driver.vehicleTypes?.slice(0, 3).map((v) => (
                            <span
                              key={v}
                              className="px-2.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs rounded-md font-medium"
                            >
                              {v}
                            </span>
                          ))}
                          {(driver.vehicleTypes?.length || 0) > 3 && (
                            <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-500 text-xs rounded-md">
                              +{(driver.vehicleTypes?.length || 0) - 3}
                            </span>
                          )}
                        </div>

                        {driver.aiScore !== undefined && (
                          <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-xs rounded-md font-semibold">
                            Match Score: <span className="tabular-nums">{driver.aiScore}%</span>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
                          <HiClock className="w-4 h-4" />
                          {driver.experienceYears || 0} yrs exp
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white text-sm tabular-nums">
                          {formatINR(driver.hourlyRate)}
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/hr</span>
                        </span>
                      </div>
                    </button>
                  ))}
                </div>

                {!smartMatchActive && page < pagination.pages && (
                  <div ref={observerRef} className="mt-8 py-4 flex justify-center w-full">
                    {loadingMore && (
                      <div className="flex items-center gap-2 text-sm text-blue-600 font-medium">
                        <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                        Loading more drivers...
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {selectedDriverId && (
        <DriverQuickViewModal
          driverId={selectedDriverId}
          onClose={() => setSelectedDriverId(null)}
        />
      )}
    </>
  );
}
