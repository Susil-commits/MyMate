import { useEffect, useState, useCallback } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import L from "../leaflet-setup.js";
import api from "../api/axios";
import { FiRefreshCw } from "react-icons/fi";

interface HeatmapLayerProps {
  points: Array<[number, number, number]>;
}

function HeatmapLayer({ points }: HeatmapLayerProps) {
  const map = useMap();
  const [heatLoaded, setHeatLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    import("leaflet.heat")
      .then(() => {
        if (active) setHeatLoaded(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!points || points.length === 0 || !heatLoaded) return;

    const heat = (L as any)
      .heatLayer(points, {
        radius: 25,
        blur: 15,
        maxZoom: 17,
        gradient: { 0.4: "#3b82f6", 0.6: "#06b6d4", 0.75: "#84cc16", 0.9: "#f59e0b", 1.0: "#ef4444" },
      })
      .addTo(map);

    return () => {
      try {
        map.removeLayer(heat);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [map, points, heatLoaded]);

  return null;
}

interface HeatmapDisplayProps {
  endpoint?: string;
}

export default function HeatmapDisplay({ endpoint = "/ai/heatmap" }: HeatmapDisplayProps) {
  const [points, setPoints] = useState<Array<[number, number, number]>>([]);
  const [source, setSource] = useState<string>("live");
  const [loading, setLoading] = useState(false);

  const fetchHeatmap = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(endpoint);
      const list = data?.data?.heatPoints || data?.heatPoints || [];
      setPoints(list);
      setSource(data?.data?.source || data?.source || (list.length > 0 ? "live" : "empty"));
    } catch {
      setPoints([]);
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    fetchHeatmap();
  }, [fetchHeatmap]);

  const mapCenter: [number, number] =
    points.length > 0 ? [points[0][0], points[0][1]] : [19.076, 72.8777];

  return (
    <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
      <div className="flex justify-between items-center mb-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Demand Heatmap</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {source === "empty" || points.length === 0
              ? "No booking or active driver coordinates recorded yet."
              : `Active pickup & partner density (${points.length} signals)`}
          </p>
        </div>
        <button
          type="button"
          onClick={fetchHeatmap}
          disabled={loading}
          aria-label="Refresh heatmap"
          className="p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
        >
          <FiRefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="h-64 w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 relative z-0">
        <MapContainer
          center={mapCenter}
          zoom={11}
          style={{ height: "100%", width: "100%" }}
          zoomControl={false}
        >
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          />
          <HeatmapLayer points={points} />
        </MapContainer>
      </div>

      <div className="mt-3.5 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400 px-1">
        <span>Low Density</span>
        <div className="flex-1 mx-4 h-1.5 rounded-full bg-gradient-to-r from-blue-500 via-lime-400 to-rose-500" />
        <span>High Density</span>
      </div>
    </div>
  );
}
