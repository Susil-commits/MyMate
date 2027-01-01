import { useState, useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L from "../leaflet-setup.js";
import "leaflet-routing-machine/dist/leaflet-routing-machine.css";

interface StopCoord {
  lat: number;
  lng: number;
  address?: string;
}

interface RoutingMachineProps {
  start: [number, number];
  end: [number, number] | null;
  stops?: StopCoord[];
}

const RoutingMachine = ({ start, end, stops = [] }: RoutingMachineProps) => {
  const map = useMap();
  const [routingLoaded, setRoutingLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    import("leaflet-routing-machine")
      .then(() => {
        if (active) setRoutingLoaded(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!start || !routingLoaded) return;

    const waypoints = [L.latLng(start[0], start[1])];
    stops.forEach((stop) => {
      if (stop && stop.lat !== undefined && stop.lng !== undefined) {
        waypoints.push(L.latLng(stop.lat, stop.lng));
      }
    });
    if (end) {
      waypoints.push(L.latLng(end[0], end[1]));
    }

    const routingControl = (L as any).Routing.control({
      waypoints,
      routeWhileDragging: false,
      addWaypoints: false,
      show: false,
      lineOptions: {
        styles: [{ color: "#2563eb", weight: 5, opacity: 0.85 }],
      },
      createMarker: () => null,
    }).addTo(map);

    return () => {
      try {
        map.removeControl(routingControl);
      } catch {
        // Ignore routing teardown errors
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, start[0], start[1], end?.[0], end?.[1], stops.length, routingLoaded]);

  return null;
};

interface MapDisplayProps {
  pickupLocation: string;
  dropLocation?: string;
  pickupCoordinates?: { lat: number; lng: number } | null;
  dropCoordinates?: { lat: number; lng: number } | null;
  stops?: string[];
}

const isValidLatLng = (coord?: { lat: number; lng: number } | null): coord is { lat: number; lng: number } =>
  Boolean(
    coord &&
      typeof coord.lat === "number" &&
      typeof coord.lng === "number" &&
      Number.isFinite(coord.lat) &&
      Number.isFinite(coord.lng) &&
      coord.lat >= -90 &&
      coord.lat <= 90 &&
      coord.lng >= -180 &&
      coord.lng <= 180
  );

export default function MapDisplay({
  pickupLocation,
  dropLocation,
  pickupCoordinates,
  dropCoordinates,
  stops = [],
}: MapDisplayProps) {
  const [pickupCoords, setPickupCoords] = useState<[number, number] | null>(
    isValidLatLng(pickupCoordinates)
      ? [pickupCoordinates.lat, pickupCoordinates.lng]
      : null
  );
  const [dropCoords, setDropCoords] = useState<[number, number] | null>(
    isValidLatLng(dropCoordinates)
      ? [dropCoordinates.lat, dropCoordinates.lng]
      : null
  );
  const [stopsCoords, setStopsCoords] = useState<StopCoord[]>([]);
  const [loading, setLoading] = useState(!isValidLatLng(pickupCoordinates));

  const stopsKey = JSON.stringify(stops || []);

  useEffect(() => {
    let active = true;
    const parsedStops: string[] = JSON.parse(stopsKey);

    const geocode = async (address: string): Promise<[number, number] | null> => {
      if (!address) return null;
      const coordMatch = address.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (coordMatch) {
        const lat = parseFloat(coordMatch[1]);
        const lng = parseFloat(coordMatch[2]);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          return [lat, lng];
        }
      }

      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`
        );
        const data = await response.json();
        if (data && data.length > 0) {
          const lat = parseFloat(data[0].lat);
          const lng = parseFloat(data[0].lon);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            return [lat, lng];
          }
        }
      } catch {
        // Ignore network error
      }
      return null;
    };

    const fetchCoords = async () => {
      setLoading(true);
      try {
        if (isValidLatLng(pickupCoordinates)) {
          if (active) setPickupCoords([pickupCoordinates.lat, pickupCoordinates.lng]);
        } else if (pickupLocation) {
          const coords = await geocode(pickupLocation);
          if (active) setPickupCoords(coords || [20.5937, 78.9629]);
        }

        const resolvedStops: StopCoord[] = [];
        for (const stop of parsedStops) {
          if (!active) return;
          await new Promise((resolve) => setTimeout(resolve, 750));
          if (!active) return;
          const coords = await geocode(stop);
          if (coords) resolvedStops.push({ lat: coords[0], lng: coords[1], address: stop });
        }
        if (active) setStopsCoords(resolvedStops);

        if (isValidLatLng(dropCoordinates)) {
          if (active) setDropCoords([dropCoordinates.lat, dropCoordinates.lng]);
        } else if (dropLocation) {
          if (!isValidLatLng(pickupCoordinates)) {
            await new Promise((resolve) => setTimeout(resolve, 750));
            if (!active) return;
          }
          const coords = await geocode(dropLocation);
          if (active && coords) setDropCoords(coords);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchCoords();
    return () => {
      active = false;
    };
  }, [
    pickupLocation,
    dropLocation,
    pickupCoordinates?.lat,
    pickupCoordinates?.lng,
    dropCoordinates?.lat,
    dropCoordinates?.lng,
    stopsKey,
  ]);

  if (loading) {
    return (
      <div className="h-[360px] bg-slate-100 dark:bg-slate-800 rounded-xl flex items-center justify-center animate-pulse mt-4 border border-slate-200 dark:border-slate-700">
        <span className="text-slate-500 dark:text-slate-400 text-sm font-medium">
          Resolving route preview...
        </span>
      </div>
    );
  }

  if (!pickupCoords) return null;

  return (
    <div className="h-[360px] w-full mt-4 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 z-0 relative">
      <MapContainer
        center={pickupCoords}
        zoom={dropCoords ? 11 : 13}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker position={pickupCoords}>
          <Popup>Pickup: {pickupLocation}</Popup>
        </Marker>
        {stopsCoords.map((stop, i) => (
          <Marker key={i} position={[stop.lat, stop.lng]}>
            <Popup>
              Stop {i + 1}: {stop.address}
            </Popup>
          </Marker>
        ))}
        {dropCoords && (
          <Marker position={dropCoords}>
            <Popup>Drop: {dropLocation}</Popup>
          </Marker>
        )}
        {pickupCoords && (dropCoords || stopsCoords.length > 0) && (
          <RoutingMachine start={pickupCoords} end={dropCoords} stops={stopsCoords} />
        )}
      </MapContainer>
    </div>
  );
}
