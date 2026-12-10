"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import {
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from "@/lib/config";

// Fix Leaflet's default marker icon paths so they resolve cleanly in Next.js
let defaultIconConfigured = false;
function ensureDefaultMarkerIcon() {
  if (defaultIconConfigured || typeof window === "undefined") return;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: "/leaflet/marker-icon-2x.png",
    iconUrl: "/leaflet/marker-icon.png",
    shadowUrl: "/leaflet/marker-shadow.png",
  });
  defaultIconConfigured = true;
}

interface LocationPickerProps {
  lat: number;
  lng: number;
  onChange: (lat: number, lng: number) => void;
  locationNote: string;
  onLocationNoteChange: (note: string) => void;
  disabled?: boolean;
}

function MapInteractionHandler({
  lat,
  lng,
  onChange,
  disabled,
}: {
  lat: number;
  lng: number;
  onChange: (lat: number, lng: number) => void;
  disabled?: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    map.setView([lat, lng], map.getZoom(), { animate: true });
  }, [lat, lng, map]);

  useMapEvents({
    click(event) {
      if (disabled) return;
      onChange(event.latlng.lat, event.latlng.lng);
    },
  });

  return null;
}

export function LocationPicker({
  lat,
  lng,
  onChange,
  locationNote,
  onLocationNoteChange,
  disabled = false,
}: LocationPickerProps) {
  ensureDefaultMarkerIcon();

  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [coordError, setCoordError] = useState<string | null>(null);

  const safeLat = Number.isFinite(lat) ? lat : DEFAULT_MAP_CENTER.lat;
  const safeLng = Number.isFinite(lng) ? lng : DEFAULT_MAP_CENTER.lng;

  const markerEventHandlers = useMemo(
    () => ({
      dragend(event: L.DragEndEvent) {
        if (disabled) return;
        const marker = event.target as L.Marker;
        const position = marker.getLatLng();
        setCoordError(null);
        onChange(position.lat, position.lng);
      },
    }),
    [disabled, onChange]
  );

  function handleUseGps() {
    if (disabled) return;
    setGeoError(null);
    setCoordError(null);

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoError("Geolocation is not supported by this browser.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        onChange(position.coords.latitude, position.coords.longitude);
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.message || "Unable to fetch your current GPS location."
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
      }
    );
  }

  function handleCoordInput(axis: "lat" | "lng", rawValue: string) {
    const num = Number(rawValue);
    if (!rawValue.trim() || !Number.isFinite(num)) {
      setCoordError("Enter valid numeric latitude and longitude values.");
      return;
    }
    if (axis === "lat" && (num < -90 || num > 90)) {
      setCoordError("Latitude must be between -90 and 90.");
      return;
    }
    if (axis === "lng" && (num < -180 || num > 180)) {
      setCoordError("Longitude must be between -180 and 180.");
      return;
    }
    setCoordError(null);
    if (axis === "lat") {
      onChange(num, safeLng);
    } else {
      onChange(safeLat, num);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          Tap on the map, drag the pin, use GPS, or edit the coordinates below.
        </p>
        <button
          type="button"
          onClick={handleUseGps}
          disabled={disabled || locating}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg
            aria-hidden="true"
            className="h-4 w-4 text-indigo-600"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 2v3m0 14v3m10-10h-3M5 12H2m15.364 0a5.364 5.364 0 11-10.728 0 5.364 5.364 0 0110.728 0z"
            />
          </svg>
          {locating ? "Locating..." : "Use my GPS"}
        </button>
      </div>

      {geoError ? (
        <p role="alert" className="text-xs text-red-700">
          {geoError}
        </p>
      ) : null}

      <div
        role="region"
        aria-label="Interactive campus location map"
        className="overflow-hidden rounded-xl border border-slate-300 bg-slate-100"
      >
        <MapContainer
          center={[safeLat, safeLng]}
          zoom={DEFAULT_MAP_ZOOM}
          scrollWheelZoom={true}
          className="z-0 h-64 w-full sm:h-72"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapInteractionHandler
            lat={safeLat}
            lng={safeLng}
            onChange={onChange}
            disabled={disabled}
          />
          <Marker
            position={[safeLat, safeLng]}
            draggable={!disabled}
            eventHandlers={markerEventHandlers}
          />
        </MapContainer>
      </div>

      {/* Text/keyboard alternative to map dragging */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="pin-lat"
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            Latitude
          </label>
          <input
            id="pin-lat"
            type="number"
            step="0.00001"
            min={-90}
            max={90}
            disabled={disabled}
            value={Number(safeLat.toFixed(5))}
            onChange={(e) => handleCoordInput("lat", e.target.value)}
            aria-describedby={coordError ? "coord-error" : undefined}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="pin-lng"
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            Longitude
          </label>
          <input
            id="pin-lng"
            type="number"
            step="0.00001"
            min={-180}
            max={180}
            disabled={disabled}
            value={Number(safeLng.toFixed(5))}
            onChange={(e) => handleCoordInput("lng", e.target.value)}
            aria-describedby={coordError ? "coord-error" : undefined}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
          />
        </div>
      </div>

      {coordError ? (
        <p id="coord-error" role="alert" className="text-xs text-red-700">
          {coordError}
        </p>
      ) : null}

      <div>
        <label
          htmlFor="locationNote"
          className="mb-1 block text-xs font-medium text-slate-700"
        >
          Location note (optional)
        </label>
        <input
          id="locationNote"
          type="text"
          value={locationNote}
          onChange={(e) => onLocationNoteChange(e.target.value)}
          disabled={disabled}
          maxLength={200}
          placeholder="e.g., 2nd floor reading hall, near window seats"
          className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
        />
      </div>
    </div>
  );
}
