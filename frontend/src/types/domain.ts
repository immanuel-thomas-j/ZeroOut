export type UserRole = "regional_coordinator" | "facility_manager" | "supply_admin";
export type RiskLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "OVERSTOCK";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  facility_id: string | null;
  is_active: boolean;
}

export interface Facility {
  id: string;
  code: string;
  name: string;
  facility_type: "REGIONAL_DEPOT" | "DISTRICT_HOSPITAL" | "CHC" | "PHC";
  region: string;
  district: string;
  address?: string;
  latitude: number;
  longitude: number;
  is_simulated_coords: boolean;
  capacity_units: number;
  contact_phone?: string;
  is_active: boolean;
}

export interface StockoutPrediction {
  facility_id: string;
  facility_name: string;
  medicine_id: string;
  medicine_name: string;
  sku_code: string;
  usable_stock: number;
  reserved_stock: number;
  safety_stock: number;
  forecast_daily_demand: number;
  demand_std_dev: number;
  demand_cv: number;
  supplier_lead_time_days: number;
  reorder_point: number;
  days_of_stock: number | null;
  predicted_stockout_date: string | null;
  risk_level: RiskLevel;
  explanation: string;
  historical_series: { date: string; consumption: number }[];
  projected_series: {
    date: string;
    projected_stock: number;
    projected_demand: number;
    safety_stock: number;
  }[];
}

export interface ExpiryAnalysisItem {
  batch_id: string;
  batch_number: string;
  facility_id: string;
  facility_name: string;
  medicine_id: string;
  medicine_name: string;
  sku_code: string;
  quantity_on_hand: number;
  reserved_quantity: number;
  usable_quantity: number;
  unit_cost_usd: number;
  manufactured_date: string;
  expiry_date: string;
  days_until_expiry: number;
  fefo_rank: number;
  forecast_daily_demand: number;
  expected_consumption_before_expiry: number;
  potential_wastage_units: number;
  potential_wastage_value_usd: number;
  redistributable_units: number;
  expiry_status: "EXPIRED" | "CRITICAL_EXPIRY" | "NEAR_EXPIRY" | "SAFE";
}

export interface RedistributionProposal {
  proposal_key: string;
  source_facility_id: string;
  source_facility_name: string;
  destination_facility_id: string;
  destination_facility_name: string;
  medicine_id: string;
  medicine_name: string;
  sku_code: string;
  batch_id: string;
  batch_number: string;
  batch_expiry_date: string;
  quantity: number;
  donor_usable_before: number;
  donor_usable_after: number;
  donor_safety_stock: number;
  recipient_days_before: number | null;
  recipient_days_after: number | null;
  distance_km: number;
  estimated_transit_hours: number;
  priority: "CRITICAL" | "HIGH" | "NORMAL";
  score: number;
  justification: string;
}

export interface ProcurementRecommendation {
  facility_id: string;
  facility_name: string;
  medicine_id: string;
  medicine_name: string;
  sku_code: string;
  supplier_id: string | null;
  supplier_name: string;
  supplier_lead_time_days: number;
  usable_stock: number;
  open_po_quantity: number;
  pending_incoming_transfer_qty: number;
  feasible_redistribution_qty: number;
  forecast_daily_demand: number;
  safety_stock: number;
  reorder_point: number;
  target_stock_level: number;
  recommended_order_qty: number;
  unit_cost_usd: number;
  estimated_cost_usd: number;
  recommended_order_date: string;
  avoided_purchase_qty: number;
  rationale: string;
}

export interface CommandCentreData {
  kpis: {
    connected_facilities: number;
    total_medicine_skus: number;
    total_available_inventory: number;
    critical_stockouts: number;
    high_risk_stockouts: number;
    approaching_expiry_batches: number;
    pending_redistribution_proposals: number;
    procurement_requirements_count: number;
    procurement_estimated_cost_usd: number;
    potential_wastage_units: number;
    potential_wastage_value_usd: number;
  };
  facility_comparison: {
    facility_id: string;
    name: string;
    code: string;
    facility_type: string;
    district: string;
    latitude: number;
    longitude: number;
    is_simulated_coords: boolean;
    total_usable_stock: number;
    critical_skus: number;
    high_risk_skus: number;
    approaching_expiry_batches: number;
    health_status: "CRITICAL" | "AT_RISK" | "HEALTHY";
  }[];
  top_risks: StockoutPrediction[];
  top_proposals: RedistributionProposal[];
  alerts: {
    id: string;
    facility_id: string;
    alert_type: string;
    severity: string;
    title: string;
    message: string;
    created_at: string;
  }[];
}
