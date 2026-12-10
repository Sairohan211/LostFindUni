"use client";

import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from "@/lib/config";

interface HotspotPoint {
  lat: number;
  lng: number;
  count: number;
}

interface DashboardHotspotsMapProps {
  hotspots: HotspotPoint[];
}

export function DashboardHotspotsMap({ hotspots }: DashboardHotspotsMapProps) {
  const center =
    hotspots.length > 0
      ? ([hotspots[0].lat, hotspots[0].lng] as [number, number])
      : ([DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng] as [number, number]);

  return (
    <div
      role="region"
      aria-label="Campus lost and found hotspot map"
      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
    >
      <MapContainer
        center={center}
        zoom={DEFAULT_MAP_ZOOM - 1}
        scrollWheelZoom={false}
        className="z-0 h-72 w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {hotspots.map((spot) => {
          const radius = Math.min(28, Math.max(8, 6 + spot.count * 3));
          return (
            <CircleMarker
              key={`${spot.lat}:${spot.lng}`}
              center={[spot.lat, spot.lng]}
              radius={radius}
              pathOptions={{
                color: "#4338ca",
                fillColor: "#4f46e5",
                fillOpacity: 0.45,
                weight: 2,
              }}
            >
              <Popup>
                <span className="text-xs font-semibold text-slate-900">
                  {spot.count} reports near {spot.lat.toFixed(3)},{" "}
                  {spot.lng.toFixed(3)}
                </span>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
