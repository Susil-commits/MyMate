import { useState, useEffect, useRef } from "react";
import { MapContainer, TileLayer, Marker, useMapEvents } from "react-leaflet";
import "../leaflet-setup.js";
import axios from "axios";
import toast from "react-hot-toast";

export interface LatLng {
  lat: number;
  lng: number;
}

interface LocationMarkerProps {
  position: [number, number] | null;
  setPosition: (pos: [number, number]) => void;
  setAddressAndNotify: (addr: string) => void;
  onCoordinatesChange?: (coords: LatLng | null) => void;
  reverseSeqRef: React.MutableRefObject<number>;
  mountedRef: React.MutableRefObject<boolean>;
}

function LocationMarker({
  position,
  setPosition,
  setAddressAndNotify,
  onCoordinatesChange,
  reverseSeqRef,
  mountedRef,
}: LocationMarkerProps) {
  const map = useMapEvents({
    click(e: any) {
      const { lat, lng } = e.latlng;
      const seq = ++reverseSeqRef.current;
      setPosition([lat, lng]);
      onCoordinatesChange?.({ lat, lng });

      axios
        .get(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`
        )
        .then((res) => {
          if (mountedRef.current && seq === reverseSeqRef.current && res.data?.display_name) {
            setAddressAndNotify(res.data.display_name);
          }
        })
        .catch(() => {});
    },
  });

  useEffect(() => {
    if (position) {
      map.flyTo(position, Math.max(map.getZoom(), 14));
    }
  }, [position, map]);

  return position === null ? null : <Marker position={position} />;
}

interface MapSelectorProps {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  onCoordinatesChange?: (coords: LatLng | null) => void;
}

export default function MapSelector({
  label,
  value,
  onChange,
  onCoordinatesChange,
}: MapSelectorProps) {
  const [position, setPosition] = useState<[number, number] | null>(null);
  const [address, setAddress] = useState(value || "");
  const initialGeocodedRef = useRef(false);
  const reverseSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (value !== undefined && value !== address) {
      setAddress(value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const setAddressAndNotify = (nextAddress: string) => {
    setAddress(nextAddress);
    onChange(nextAddress);
  };

  useEffect(() => {
    if (initialGeocodedRef.current || !value || position) return;
    initialGeocodedRef.current = true;
    axios
      .get(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(value)}`)
      .then((res) => {
        if (!mountedRef.current || !res.data || res.data.length === 0) return;
        const lat = parseFloat(res.data[0].lat);
        const lng = parseFloat(res.data[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          setPosition([lat, lng]);
          onCoordinatesChange?.({ lat, lng });
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mb-4">
      <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
        {label}
      </label>
      <div className="flex gap-2 mb-2">
        <input
          type="text"
          value={address}
          onChange={(e) => {
            reverseSeqRef.current++;
            const next = e.target.value;
            setAddress(next);
            onChange(next);
            onCoordinatesChange?.(null);
          }}
          className="flex-1 px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
          placeholder="Enter address or tap map pin"
        />
        <button
          type="button"
          onClick={() => {
            if (!navigator.geolocation) {
              toast.error("Geolocation is not supported in this browser");
              return;
            }
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                if (!mountedRef.current) return;
                const { latitude, longitude } = pos.coords;
                const seq = ++reverseSeqRef.current;
                setPosition([latitude, longitude]);
                onCoordinatesChange?.({ lat: latitude, lng: longitude });
                axios
                  .get(
                    `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`
                  )
                  .then((res) => {
                    if (mountedRef.current && seq === reverseSeqRef.current && res.data?.display_name) {
                      setAddressAndNotify(res.data.display_name);
                    }
                  })
                  .catch(() => {});
              },
              () => {
                if (mountedRef.current) {
                  toast.error("Location permission denied or unavailable");
                }
              },
              { enableHighAccuracy: true, timeout: 8000 }
            );
          }}
          className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
        >
          Locate Me
        </button>
      </div>
      <div className="h-56 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 z-0 relative">
        <MapContainer
          center={position || [20.5937, 78.9629]}
          zoom={position ? 15 : 5}
          scrollWheelZoom={true}
          style={{ height: "100%", width: "100%", zIndex: 0 }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <LocationMarker
            position={position}
            setPosition={setPosition}
            setAddressAndNotify={setAddressAndNotify}
            onCoordinatesChange={onCoordinatesChange}
            reverseSeqRef={reverseSeqRef}
            mountedRef={mountedRef}
          />
        </MapContainer>
      </div>
    </div>
  );
}
