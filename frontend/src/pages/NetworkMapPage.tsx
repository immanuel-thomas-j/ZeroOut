import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { apiRequest } from "../lib/api";
import type { CommandCentreData, RedistributionProposal } from "../types/domain";
import { Skeleton } from "../components/Skeleton";
import { ServiceStatusState } from "../components/ServiceStatusState";

const escapeHtml = (val: string): string =>
  val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const NetworkMapPage: React.FC = () => {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const [summary, setSummary] = useState<CommandCentreData | null>(null);
  const [proposals, setProposals] = useState<RedistributionProposal[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadMapData = () => {
    setError(null);
    Promise.all([
      apiRequest<CommandCentreData>("/command-centre"),
      apiRequest<RedistributionProposal[]>("/redistribution/proposals"),
    ])
      .then(([cc, props]) => {
        setSummary(cc);
        setProposals(props);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load network map."));
  };

  useEffect(() => {
    loadMapData();
  }, []);

  useEffect(() => {
    if (!mapRef.current || !summary) return;
    if (leafletMapRef.current) {
      leafletMapRef.current.remove();
    }

    const facilities = summary.facility_comparison;
    const centerLat = facilities[0]?.latitude ?? 12.9716;
    const centerLng = facilities[0]?.longitude ?? 77.5946;

    const map = L.map(mapRef.current).setView([centerLat, centerLng], 9);
    leafletMapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    const coordsById = new Map<string, [number, number]>();

    facilities.forEach((f) => {
      coordsById.set(f.facility_id, [f.latitude, f.longitude]);
      const color =
        f.health_status === "CRITICAL"
          ? "#B93838"
          : f.health_status === "AT_RISK"
            ? "#D69B43"
            : "#087E78";

      L.circleMarker([f.latitude, f.longitude], {
        radius: 10,
        color,
        fillColor: color,
        fillOpacity: 0.75,
        weight: 2,
      })
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;">
            <strong>${escapeHtml(f.name)}</strong><br/>
            Type: ${escapeHtml(f.facility_type)} | District: ${escapeHtml(f.district)}<br/>
            Status: <b>${escapeHtml(f.health_status)}</b><br/>
            Usable Stock: ${f.total_usable_stock.toLocaleString()} units<br/>
            Critical SKUs: ${f.critical_skus}
          </div>`
        )
        .addTo(map);
    });

    proposals.slice(0, 10).forEach((p) => {
      const src = coordsById.get(p.source_facility_id);
      const dst = coordsById.get(p.destination_facility_id);
      if (src && dst) {
        L.polyline([src, dst], {
          color: "#2B649A",
          weight: 2.5,
          dashArray: "6 6",
        })
          .bindPopup(
            `<div style="font-family:Inter,sans-serif;font-size:12px;">
              <strong>Recommended Transfer</strong><br/>
              ${escapeHtml(p.medicine_name)}: ${p.quantity} units<br/>
              ${escapeHtml(p.source_facility_name)} &rarr; ${escapeHtml(p.destination_facility_name)}<br/>
              ${p.distance_km} km (~${p.estimated_transit_hours}h)
            </div>`
          )
          .addTo(map);
      }
    });

  return () => {
      map.remove();
      leafletMapRef.current = null;
    };
  }, [summary, proposals]);

  if (error && !summary) {
    return <ServiceStatusState message={error} onRetry={loadMapData} />;
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#DFEAE7] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded-[10px] bg-[#087E78]" /> Healthy Surplus
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded-[10px] bg-[#D69B43]" /> At Risk
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded-[10px] bg-[#B93838]" /> Critical Stockout
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-5 border-t-2 border-dashed border-[#2B649A]" /> Recommended Transfer Route
          </span>
        </div>
        <span className="px-2.5 py-1 rounded bg-[#FDF4E3] text-[#A87218] font-medium">
          Simulated Facility Coordinates
        </span>
      </div>

      <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden relative">
        {!summary && <Skeleton className="w-full h-[540px] rounded-none" />}
        <div ref={mapRef} className={`w-full h-[540px] ${!summary ? "hidden" : ""}`} />
      </div>
    </div>
  );
};
