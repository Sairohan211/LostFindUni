"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardStats } from "@/lib/dashboard";

const DashboardHotspotsMap = dynamic(
  () =>
    import("@/components/DashboardHotspotsMap").then(
      (mod) => mod.DashboardHotspotsMap
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-72 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-sm text-slate-500">
        Loading hotspot map...
      </div>
    ),
  }
);

interface DashboardVisualsProps {
  stats: DashboardStats;
}

function ViewToggleButton({
  asTable,
  onToggle,
  label,
}: {
  asTable: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={asTable}
      className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
    >
      {asTable ? `View ${label} as chart` : "View as table"}
    </button>
  );
}

export function DashboardVisuals({ stats }: DashboardVisualsProps) {
  const [funnelAsTable, setFunnelAsTable] = useState(false);
  const [categoryAsTable, setCategoryAsTable] = useState(false);
  const [bandsAsTable, setBandsAsTable] = useState(false);
  const [mapAsTable, setMapAsTable] = useState(false);

  const bandRows = [
    {
      band: "Strong match (80-100%)",
      count: stats.match_score_bands.band_80_100,
    },
    {
      band: "Possible match (50-79%)",
      count: stats.match_score_bands.band_50_79,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Status Funnel */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Case Status Funnel
            </h2>
            <p className="text-xs text-slate-600">
              Item counts across workflow stages
            </p>
          </div>
          <ViewToggleButton
            asTable={funnelAsTable}
            onToggle={() => setFunnelAsTable((prev) => !prev)}
            label="funnel"
          />
        </div>

        {funnelAsTable ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-600">
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 text-right font-semibold">Count</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.status_funnel.map((row) => (
                  <tr key={row.status}>
                    <td className="py-2 pr-4 capitalize text-slate-800">
                      {row.status}
                    </td>
                    <td className="py-2 text-right font-mono font-semibold text-slate-900">
                      {row.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div
            role="img"
            aria-label="Bar chart showing item counts across each status stage"
            className="h-64 w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.status_funnel}
                margin={{ top: 16, right: 12, left: 0, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="status"
                  tick={{ fontSize: 11, fill: "#334155" }}
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                  height={48}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: "#334155" }}
                />
                <Tooltip />
                <Bar dataKey="count" fill="#4f46e5" radius={[6, 6, 0, 0]}>
                  <LabelList
                    dataKey="count"
                    position="top"
                    style={{ fontSize: 11, fill: "#0f172a" }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Items by Category */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Items by Category
            </h2>
            <p className="text-xs text-slate-600">
              Breakdown of reported categories
            </p>
          </div>
          <ViewToggleButton
            asTable={categoryAsTable}
            onToggle={() => setCategoryAsTable((prev) => !prev)}
            label="categories"
          />
        </div>

        {categoryAsTable ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-600">
                  <th className="py-2 pr-4 font-semibold">Category</th>
                  <th className="py-2 text-right font-semibold">Count</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.by_category.map((row) => (
                  <tr key={row.category}>
                    <td className="py-2 pr-4 capitalize text-slate-800">
                      {row.category.replaceAll("_", " ")}
                    </td>
                    <td className="py-2 text-right font-mono font-semibold text-slate-900">
                      {row.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div
            role="img"
            aria-label="Bar chart showing report counts grouped by item category"
            className="h-64 w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.by_category}
                margin={{ top: 16, right: 12, left: 0, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="category"
                  tick={{ fontSize: 11, fill: "#334155" }}
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                  height={48}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: "#334155" }}
                />
                <Tooltip />
                <Bar dataKey="count" fill="#059669" radius={[6, 6, 0, 0]}>
                  <LabelList
                    dataKey="count"
                    position="top"
                    style={{ fontSize: 11, fill: "#0f172a" }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Match Score Bands */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Match Score Distribution
            </h2>
            <p className="text-xs text-slate-600">
              Strong (80-100%) vs. possible (50-79%) match bands
            </p>
          </div>
          <ViewToggleButton
            asTable={bandsAsTable}
            onToggle={() => setBandsAsTable((prev) => !prev)}
            label="score bands"
          />
        </div>

        {bandsAsTable ? (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-600">
                <th className="py-2 pr-4 font-semibold">Score Band</th>
                <th className="py-2 text-right font-semibold">Matches</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bandRows.map((row) => (
                <tr key={row.band}>
                  <td className="py-2 pr-4 text-slate-800">{row.band}</td>
                  <td className="py-2 text-right font-mono font-semibold text-slate-900">
                    {row.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div
            role="img"
            aria-label="Bar chart comparing match counts in 80-100 and 50-79 score bands"
            className="h-64 w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={bandRows}
                margin={{ top: 16, right: 12, left: 0, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="band"
                  tick={{ fontSize: 11, fill: "#334155" }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: "#334155" }}
                />
                <Tooltip />
                <Bar dataKey="count" fill="#0284c7" radius={[6, 6, 0, 0]}>
                  <LabelList
                    dataKey="count"
                    position="top"
                    style={{ fontSize: 11, fill: "#0f172a" }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Hotspot Map */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Campus Hotspots (~100 m Grid)
            </h2>
            <p className="text-xs text-slate-600">
              Grid cells with 2 or more reports (no individual pins exposed)
            </p>
          </div>
          <ViewToggleButton
            asTable={mapAsTable}
            onToggle={() => setMapAsTable((prev) => !prev)}
            label="hotspots"
          />
        </div>

        {stats.hotspots.length === 0 ? (
          <div className="flex h-72 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 text-center text-sm text-slate-600">
            Hotspots appear once at least 2 reports fall within the same ~100 m
            campus cell.
          </div>
        ) : mapAsTable ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-600">
                  <th className="py-2 pr-4 font-semibold">Grid Lat</th>
                  <th className="py-2 pr-4 font-semibold">Grid Lng</th>
                  <th className="py-2 text-right font-semibold">Reports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.hotspots.map((spot) => (
                  <tr key={`${spot.lat}:${spot.lng}`}>
                    <td className="py-2 pr-4 font-mono text-slate-800">
                      {spot.lat.toFixed(3)}
                    </td>
                    <td className="py-2 pr-4 font-mono text-slate-800">
                      {spot.lng.toFixed(3)}
                    </td>
                    <td className="py-2 text-right font-mono font-semibold text-slate-900">
                      {spot.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <DashboardHotspotsMap hotspots={stats.hotspots} />
        )}
      </section>
    </div>
  );
}
