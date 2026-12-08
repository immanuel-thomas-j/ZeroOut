-- MEDIPULSE AI — Row Level Security (RLS) Policies & Realtime
-- Migration 003: Multi-Facility Access Control

-- Helper functions for RLS
CREATE OR REPLACE FUNCTION public.auth_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.auth_facility_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT facility_id FROM public.profiles WHERE id = auth.uid();
$$;

-- Enable RLS on all 13 tables
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicine_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consumption_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "Users can view own profile" ON public.profiles
    FOR SELECT USING (id = auth.uid() OR public.auth_role() IN ('regional_coordinator', 'supply_admin'));

CREATE POLICY "Supply admins manage profiles" ON public.profiles
    FOR UPDATE USING (public.auth_role() = 'supply_admin' OR id = auth.uid());

-- MASTER DATA (facilities, medicines, suppliers): readable by all authenticated users
CREATE POLICY "Authenticated read facilities" ON public.facilities
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Supply admins manage facilities" ON public.facilities
    FOR ALL USING (public.auth_role() = 'supply_admin');

CREATE POLICY "Authenticated read medicines" ON public.medicines
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Supply admins manage medicines" ON public.medicines
    FOR ALL USING (public.auth_role() = 'supply_admin');

CREATE POLICY "Authenticated read suppliers" ON public.suppliers
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Supply admins manage suppliers" ON public.suppliers
    FOR ALL USING (public.auth_role() = 'supply_admin');

-- INVENTORY & BATCHES:
-- All authenticated users can read network stock (for redistribution visibility),
-- but facility managers can ONLY modify their own facility's records.
CREATE POLICY "Authenticated read inventory" ON public.inventory
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Scoped write inventory" ON public.inventory
    FOR ALL USING (
        public.auth_role() IN ('regional_coordinator', 'supply_admin')
        OR (public.auth_role() = 'facility_manager' AND facility_id = public.auth_facility_id())
    );

CREATE POLICY "Authenticated read batches" ON public.medicine_batches
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Scoped write batches" ON public.medicine_batches
    FOR ALL USING (
        public.auth_role() IN ('regional_coordinator', 'supply_admin')
        OR (public.auth_role() = 'facility_manager' AND facility_id = public.auth_facility_id())
    );

-- CONSUMPTION RECORDS
CREATE POLICY "Authenticated read consumption" ON public.consumption_records
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Scoped insert consumption" ON public.consumption_records
    FOR INSERT WITH CHECK (
        public.auth_role() IN ('regional_coordinator', 'supply_admin')
        OR (public.auth_role() = 'facility_manager' AND facility_id = public.auth_facility_id())
    );

-- PURCHASE ORDERS
CREATE POLICY "Authenticated read purchase orders" ON public.purchase_orders
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Scoped create purchase orders" ON public.purchase_orders
    FOR INSERT WITH CHECK (
        public.auth_role() IN ('regional_coordinator', 'supply_admin')
        OR (public.auth_role() = 'facility_manager' AND facility_id = public.auth_facility_id())
    );
CREATE POLICY "Coordinators and admins update POs" ON public.purchase_orders
    FOR UPDATE USING (
        public.auth_role() IN ('regional_coordinator', 'supply_admin')
        OR (public.auth_role() = 'facility_manager' AND facility_id = public.auth_facility_id())
    );

-- STOCK TRANSFERS & ITEMS
CREATE POLICY "Authenticated read transfers" ON public.stock_transfers
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Coordinators and admins manage transfers" ON public.stock_transfers
    FOR ALL USING (
        public.auth_role() IN ('regional_coordinator', 'supply_admin')
        OR (public.auth_role() = 'facility_manager' AND (
            source_facility_id = public.auth_facility_id()
            OR destination_facility_id = public.auth_facility_id()
        ))
    );

CREATE POLICY "Authenticated read transfer items" ON public.transfer_items
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Coordinators and admins manage transfer items" ON public.transfer_items
    FOR ALL USING (public.auth_role() IN ('regional_coordinator', 'supply_admin'));

-- IMMUTABLE MOVEMENTS & AUDIT LOGS (read + append only)
CREATE POLICY "Authenticated read movements" ON public.inventory_movements
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Scoped insert movements" ON public.inventory_movements
    FOR INSERT WITH CHECK (
        public.auth_role() IN ('regional_coordinator', 'supply_admin')
        OR (public.auth_role() = 'facility_manager' AND facility_id = public.auth_facility_id())
    );

CREATE POLICY "Coordinators and admins read audit logs" ON public.audit_logs
    FOR SELECT USING (
        public.auth_role() IN ('regional_coordinator', 'supply_admin')
        OR facility_id = public.auth_facility_id()
    );
CREATE POLICY "Authenticated insert audit logs" ON public.audit_logs
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- ALERTS
CREATE POLICY "Authenticated read alerts" ON public.alerts
    FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Scoped update alerts" ON public.alerts
    FOR UPDATE USING (
        public.auth_role() IN ('regional_coordinator', 'supply_admin')
        OR (public.auth_role() = 'facility_manager' AND facility_id = public.auth_facility_id())
    );

-- Enable Supabase Realtime for live operational tables
ALTER PUBLICATION supabase_realtime ADD TABLE public.inventory;
ALTER PUBLICATION supabase_realtime ADD TABLE public.medicine_batches;
ALTER PUBLICATION supabase_realtime ADD TABLE public.alerts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.stock_transfers;

-- Ensure API roles have schema and table privileges (RLS enforces row-level access)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;
