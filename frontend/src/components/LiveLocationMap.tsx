import { useEffect, useState, useRef } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "../leaflet-setup.js";
import { useSocket } from "../context/SocketContext";

const customDriverIcon = L.divIcon({
  className: "live-driver-beacon",
  html: `
    <div style="
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: #2563eb;
      border: 3px solid #ffffff;
      box-shadow: 0 6px 16px rgba(37,99,235,0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
    ">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" style="width:16px;height:16px">
        <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/>
      </svg>
    </div>
  `,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  popupAnchor: [0, -18],
});

function MapAutoPan({ position, shouldPan }: { position: [number, number]; shouldPan: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (shouldPan && position) {
      map.panTo(position, { animate: true });
    }
  }, [position, shouldPan, map]);
  return null;
}

interface LiveLocationMapProps {
  bookingId?: string;
  initialLat?: number;
  initialLng?: number;
}

export default function LiveLocationMap({
  bookingId,
  initialLat,
  initialLng,
}: LiveLocationMapProps) {
  const { socket, isConnected } = useSocket() || {};
  const hasValidInitial =
    typeof initialLat === "number" &&
    typeof initialLng === "number" &&
    Number.isFinite(initialLat) &&
    Number.isFinite(initialLng);
  const initialCoord: [number, number] = hasValidInitial
    ? [initialLat, initialLng]
    : [20.5937, 78.9629];

  const [driverLocation, setDriverLocation] = useState<[number, number]>(initialCoord);
  const [targetLocation, setTargetLocation] = useState<[number, number]>(initialCoord);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const markerRef = useRef<L.Marker | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const tick = () => {
      if (!document.hidden) {
        setNow(Date.now());
      }
    };
    const timer = setInterval(tick, 5000);
    const onVisibility = () => {
      if (!document.hidden) setNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const isLive = Boolean(isConnected && lastUpdate && now - lastUpdate.getTime() < 30000);

  useEffect(() => {
    if (!socket || !bookingId) return;

    socket.emit("join_booking", { bookingId });

    const handleLocationUpdate = (data: {
      lat: number;
      lng: number;
      timestamp?: string | number;
    }) => {
      if (
        typeof data?.lat === "number" &&
        typeof data?.lng === "number" &&
        Number.isFinite(data.lat) &&
        Number.isFinite(data.lng) &&
        data.lat >= -90 &&
        data.lat <= 90 &&
        data.lng >= -180 &&
        data.lng <= 180
      ) {
        setTargetLocation([data.lat, data.lng]);
        setLastUpdate(data.timestamp ? new Date(data.timestamp) : new Date());
      }
    };

    socket.on("location_update", handleLocationUpdate);

    return () => {
      socket.emit("leave_booking", { bookingId });
      socket.off("location_update", handleLocationUpdate);
    };
  }, [socket, bookingId]);

  useEffect(() => {
    if (!markerRef.current) return;
    const marker = markerRef.current;
    const startLatLng = marker.getLatLng();
    const targetLatLng = L.latLng(targetLocation[0], targetLocation[1]);

    if (startLatLng.equals(targetLatLng)) return;

    let start: number | null = null;
    const duration = 900;

    const step = (timestamp: number) => {
      if (!start) start = timestamp;
      const progress = Math.min((timestamp - start) / duration, 1);
      const lat = startLatLng.lat + (targetLatLng.lat - startLatLng.lat) * progress;
      const lng = startLatLng.lng + (targetLatLng.lng - startLatLng.lng) * progress;

      marker.setLatLng([lat, lng]);

      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        setDriverLocation([targetLatLng.lat, targetLatLng.lng]);
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [targetLocation]);

  return (
    <div className="relative w-full h-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 z-0">
      <MapContainer
        center={driverLocation}
        zoom={14}
        scrollWheelZoom={true}
        className="w-full h-full min-h-[300px] z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker position={driverLocation} icon={customDriverIcon} ref={markerRef}>
          <Popup>
            <div className="text-center font-semibold text-slate-900 text-xs">
              Driver Location
              {lastUpdate && (
                <div className="text-slate-500 mt-1 font-normal">
                  Updated {lastUpdate.toLocaleTimeString()}
                </div>
              )}
            </div>
          </Popup>
        </Marker>
        <MapAutoPan position={driverLocation} shouldPan={Boolean(lastUpdate)} />
      </MapContainer>

      <div
        className={`absolute top-3 right-3 z-[400] bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-3 py-1 rounded-lg shadow-sm flex items-center gap-2 border ${
          isLive
            ? "border-emerald-200 dark:border-emerald-800"
            : "border-slate-200 dark:border-slate-700"
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full ${isLive ? "bg-emerald-500" : "bg-slate-400"}`}
        />
        <span
          className={`text-[11px] font-bold tracking-wide uppercase ${
            isLive ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400"
          }`}
        >
          {isLive ? "Live Telemetry" : isConnected ? "Standby" : "Connecting"}
        </span>
      </div>
    </div>
  );
}
