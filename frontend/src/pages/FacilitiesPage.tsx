import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import type { Facility } from "../types/domain";
import { RiskBadge } from "../components/RiskBadge";
import { TableSkeleton } from "../components/Skeleton";

export const FacilitiesPage: React.FC = () => {
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    supabase
      .from("facilities")
      .select("*")
      .order("name")
      .then(({ data }) => {
        if (data) setFacilities(data as Facility[]);
        setLoading(false);
      });
  }, []);

  return (
    <div className="bg-white border border-[#DFEAE7] rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[#DFEAE7]">
        <h2 className="text-sm font-semibold text-[#123047]">Connected Healthcare Facilities</h2>
        <p className="text-xs text-[#526B79]">
          Regional depots, district hospitals, community health centres, and primary health centres.
        </p>
      </div>
      {loading ? (
        <TableSkeleton rows={4} cols={7} />
      ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#F5F8F7] border-b border-[#DFEAE7] text-[#526B79]">
            <tr>
              <th className="px-4 py-3 font-medium">Code</th>
              <th className="px-4 py-3 font-medium">Facility Name</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">District / Region</th>
              <th className="px-4 py-3 font-medium text-right">Capacity</th>
              <th className="px-4 py-3 font-medium">Coordinates</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DFEAE7]">
            {facilities.map((f) => (
                <tr key={f.id}>
                  <td className="px-4 py-3 font-mono font-semibold">{f.code}</td>
                  <td className="px-4 py-3 font-semibold text-[#123047]">{f.name}</td>
                  <td className="px-4 py-3">{f.facility_type}</td>
                  <td className="px-4 py-3 text-[#526B79]">{f.district}, {f.region}</td>
                  <td className="px-4 py-3 text-right">{f.capacity_units.toLocaleString()}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#526B79]">
                    {f.latitude.toFixed(4)}, {f.longitude.toFixed(4)}{" "}
                    {f.is_simulated_coords && "(Simulated)"}
                  </td>
                  <td className="px-4 py-3">
                    <RiskBadge level={f.is_active ? "HEALTHY" : "CRITICAL"} label={f.is_active ? "ACTIVE" : "INACTIVE"} />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
};
