-- MEDIPULSE AI — Core Relational Schema
-- Migration 001: Tables, Constraints, and Indexes

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Suppliers
CREATE TABLE IF NOT EXISTS public.suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    contact_name TEXT,
    email TEXT,
    phone TEXT,
    lead_time_days INTEGER NOT NULL DEFAULT 7 CHECK (lead_time_days > 0),
    lead_time_std_days NUMERIC(6,2) NOT NULL DEFAULT 1.5 CHECK (lead_time_std_days >= 0),
    reliability_score NUMERIC(4,2) NOT NULL DEFAULT 0.95 CHECK (reliability_score >= 0 AND reliability_score <= 1),
    region TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Facilities
CREATE TABLE IF NOT EXISTS public.facilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    facility_type TEXT NOT NULL CHECK (facility_type IN ('REGIONAL_DEPOT', 'DISTRICT_HOSPITAL', 'CHC', 'PHC')),
    region TEXT NOT NULL,
    district TEXT NOT NULL,
    address TEXT,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    is_simulated_coords BOOLEAN NOT NULL DEFAULT TRUE,
    capacity_units INTEGER NOT NULL DEFAULT 50000 CHECK (capacity_units > 0),
    contact_phone TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Profiles (linked to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'facility_manager' CHECK (role IN ('regional_coordinator', 'facility_manager', 'supply_admin')),
    facility_id UUID REFERENCES public.facilities(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Medicines
CREATE TABLE IF NOT EXISTS public.medicines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    generic_name TEXT NOT NULL,
    category TEXT NOT NULL,
    dosage_form TEXT NOT NULL,
    strength TEXT NOT NULL,
    unit_of_measure TEXT NOT NULL DEFAULT 'tablets',
    is_essential BOOLEAN NOT NULL DEFAULT TRUE,
    requires_cold_chain BOOLEAN NOT NULL DEFAULT FALSE,
    shelf_life_days INTEGER NOT NULL DEFAULT 730 CHECK (shelf_life_days > 0),
    unit_cost_usd NUMERIC(10,2) NOT NULL DEFAULT 1.00 CHECK (unit_cost_usd >= 0),
    default_supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Facility Inventory Policy & Aggregated Totals
CREATE TABLE IF NOT EXISTS public.inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
    total_quantity_on_hand INTEGER NOT NULL DEFAULT 0 CHECK (total_quantity_on_hand >= 0),
    total_reserved_quantity INTEGER NOT NULL DEFAULT 0 CHECK (total_reserved_quantity >= 0),
    safety_stock INTEGER NOT NULL DEFAULT 100 CHECK (safety_stock >= 0),
    reorder_point INTEGER NOT NULL DEFAULT 250 CHECK (reorder_point >= 0),
    max_stock_level INTEGER NOT NULL DEFAULT 2000 CHECK (max_stock_level >= 0),
    avg_daily_consumption NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (avg_daily_consumption >= 0),
    last_forecast_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (facility_id, medicine_id),
    CHECK (total_reserved_quantity <= total_quantity_on_hand)
);

-- 6. Medicine Batches (FEFO source of truth)
CREATE TABLE IF NOT EXISTS public.medicine_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
    supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
    batch_number TEXT NOT NULL,
    manufactured_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    initial_quantity INTEGER NOT NULL CHECK (initial_quantity >= 0),
    quantity_on_hand INTEGER NOT NULL CHECK (quantity_on_hand >= 0),
    reserved_quantity INTEGER NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
    unit_cost_usd NUMERIC(10,2) NOT NULL DEFAULT 1.00 CHECK (unit_cost_usd >= 0),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'QUARANTINED', 'EXPIRED', 'DISPOSED', 'DEPLETED')),
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (facility_id, medicine_id, batch_number),
    CHECK (expiry_date > manufactured_date),
    CHECK (reserved_quantity <= quantity_on_hand)
);

-- 7. Historical & Daily Consumption Records
CREATE TABLE IF NOT EXISTS public.consumption_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
    batch_id UUID REFERENCES public.medicine_batches(id) ON DELETE SET NULL,
    record_date DATE NOT NULL,
    quantity_consumed INTEGER NOT NULL CHECK (quantity_consumed >= 0),
    dispensed_patients INTEGER NOT NULL DEFAULT 0 CHECK (dispensed_patients >= 0),
    notes TEXT,
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Purchase Orders
CREATE TABLE IF NOT EXISTS public.purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_number TEXT NOT NULL UNIQUE,
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
    quantity_ordered INTEGER NOT NULL CHECK (quantity_ordered > 0),
    quantity_received INTEGER NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
    unit_cost_usd NUMERIC(10,2) NOT NULL CHECK (unit_cost_usd >= 0),
    total_cost_usd NUMERIC(12,2) GENERATED ALWAYS AS (quantity_ordered * unit_cost_usd) STORED,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED')),
    order_date DATE NOT NULL DEFAULT CURRENT_DATE,
    expected_delivery_date DATE,
    actual_delivery_date DATE,
    notes TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Stock Transfers (Inter-Facility Redistribution)
CREATE TABLE IF NOT EXISTS public.stock_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transfer_number TEXT NOT NULL UNIQUE,
    source_facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE RESTRICT,
    destination_facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED', 'APPROVED', 'IN_TRANSIT', 'COMPLETED', 'REJECTED', 'CANCELLED')),
    priority TEXT NOT NULL DEFAULT 'HIGH' CHECK (priority IN ('CRITICAL', 'HIGH', 'NORMAL')),
    estimated_transit_hours NUMERIC(6,2) NOT NULL DEFAULT 4.0 CHECK (estimated_transit_hours >= 0),
    distance_km NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
    justification TEXT NOT NULL,
    proposed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    dispatched_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (source_facility_id <> destination_facility_id)
);

-- 10. Transfer Items (Batch-level allocation)
CREATE TABLE IF NOT EXISTS public.transfer_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transfer_id UUID NOT NULL REFERENCES public.stock_transfers(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
    batch_id UUID NOT NULL REFERENCES public.medicine_batches(id) ON DELETE RESTRICT,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost_usd NUMERIC(10,2) NOT NULL DEFAULT 1.00 CHECK (unit_cost_usd >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Immutable Inventory Movements
CREATE TABLE IF NOT EXISTS public.inventory_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
    batch_id UUID REFERENCES public.medicine_batches(id) ON DELETE SET NULL,
    movement_type TEXT NOT NULL CHECK (movement_type IN (
        'RECEIPT', 'DISPENSE', 'TRANSFER_OUT', 'TRANSFER_IN',
        'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'DISPOSAL', 'EXPIRY_WRITEOFF'
    )),
    quantity_delta INTEGER NOT NULL,
    balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
    reference_type TEXT,
    reference_id UUID,
    reason TEXT NOT NULL,
    performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Alerts
CREATE TABLE IF NOT EXISTS public.alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    medicine_id UUID REFERENCES public.medicines(id) ON DELETE CASCADE,
    batch_id UUID REFERENCES public.medicine_batches(id) ON DELETE CASCADE,
    alert_type TEXT NOT NULL CHECK (alert_type IN (
        'STOCKOUT_CRITICAL', 'LOW_STOCK', 'EXPIRY_WARNING', 'EXPIRED', 'TRANSFER_PROPOSED', 'PO_DELAYED'
    )),
    severity TEXT NOT NULL CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_role TEXT,
    facility_id UUID REFERENCES public.facilities(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for query performance
CREATE INDEX IF NOT EXISTS idx_profiles_facility ON public.profiles(facility_id);
CREATE INDEX IF NOT EXISTS idx_inventory_facility_med ON public.inventory(facility_id, medicine_id);
CREATE INDEX IF NOT EXISTS idx_batches_fefo ON public.medicine_batches(facility_id, medicine_id, expiry_date ASC) WHERE status = 'ACTIVE' AND quantity_on_hand > 0;
CREATE INDEX IF NOT EXISTS idx_batches_expiry ON public.medicine_batches(expiry_date ASC) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_consumption_lookup ON public.consumption_records(facility_id, medicine_id, record_date DESC);
CREATE INDEX IF NOT EXISTS idx_po_facility_status ON public.purchase_orders(facility_id, status);
CREATE INDEX IF NOT EXISTS idx_transfers_status ON public.stock_transfers(status, source_facility_id, destination_facility_id);
CREATE INDEX IF NOT EXISTS idx_movements_facility_date ON public.inventory_movements(facility_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_active ON public.alerts(facility_id, is_resolved, severity);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
