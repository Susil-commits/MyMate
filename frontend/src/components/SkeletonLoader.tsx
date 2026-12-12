export const SkeletonCard = () => {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 animate-pulse">
      <div className="flex gap-4">
        <div className="w-12 h-12 rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="flex-1 space-y-2.5">
          <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
          <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-1/2" />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-5/6" />
      </div>
      <div className="mt-5 flex justify-between items-center">
        <div className="h-7 bg-slate-200 dark:bg-slate-800 rounded w-20" />
        <div className="h-7 bg-slate-200 dark:bg-slate-800 rounded w-24" />
      </div>
    </div>
  );
};

export const SkeletonProfile = () => {
  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-pulse">
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 flex flex-col md:flex-row gap-6 border border-slate-200 dark:border-slate-800">
        <div className="w-24 h-24 rounded-2xl bg-slate-200 dark:bg-slate-800" />
        <div className="flex-1 space-y-3 py-1">
          <div className="h-7 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
          <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/4" />
          <div className="flex gap-2 mt-3">
            <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded-md w-20" />
            <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded-md w-20" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 h-44" />
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 h-56" />
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 h-56" />
      </div>
    </div>
  );
};

export const SkeletonList = ({ count = 4 }: { count?: number }) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
};

export const SkeletonTable = ({ rows = 5 }: { rows?: number }) => {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 animate-pulse overflow-hidden">
      <div className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4">
        <div className="flex gap-4">
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/4" />
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/4" />
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/4" />
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/4 hidden md:block" />
        </div>
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="p-4 flex gap-4 items-center">
            <div className="h-9 w-9 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0" />
            <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/4 shrink-0" />
            <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/4 shrink-0" />
            <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded-md w-20 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
};

export const SkeletonDetail = () => {
  return (
    <div className="animate-pulse">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 mt-4">
        <div className="mb-8 flex items-center justify-between">
          <div className="h-7 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
          <div className="flex gap-2">
            <div className="h-7 w-20 bg-slate-200 dark:bg-slate-800 rounded-md" />
            <div className="h-7 w-20 bg-slate-200 dark:bg-slate-800 rounded-md" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-4">
            <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/4" />
            <div className="h-16 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
            <div className="h-24 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
          </div>
          <div className="space-y-4">
            <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/4" />
            <div className="h-44 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
};

export const SkeletonDashboard = () => {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-24 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <div className="h-3 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
            <div className="h-7 w-20 bg-slate-200 dark:bg-slate-800 rounded" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-64 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800" />
        <div className="h-64 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800" />
      </div>
    </div>
  );
};
