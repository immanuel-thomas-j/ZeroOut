-- MEDIPULSE AI — Triggers, Inventory Sync, and Atomic Stock Transactions
-- Migration 002: RPCs and Integrity Triggers

-- 1. Automatic updated_at timestamp trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_suppliers_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_facilities_updated_at BEFORE UPDATE ON public.facilities FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_medicines_updated_at BEFORE UPDATE ON public.medicines FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_inventory_updated_at BEFORE UPDATE ON public.inventory FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_batches_updated_at BEFORE UPDATE ON public.medicine_batches FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_po_updated_at BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_transfers_updated_at BEFORE UPDATE ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Auto-create profile on Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, role, facility_id)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(COALESCE(NEW.email, 'User'), '@', 1)),
        COALESCE(NEW.raw_user_meta_data ->> 'role', 'facility_manager'),
        NULLIF(NEW.raw_user_meta_data ->> 'facility_id', '')::UUID
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Keep inventory totals synchronized with medicine_batches
CREATE OR REPLACE FUNCTION public.sync_inventory_from_batches()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_facility_id UUID;
    v_medicine_id UUID;
    v_total_on_hand INTEGER;
    v_total_reserved INTEGER;
BEGIN
    v_facility_id := COALESCE(NEW.facility_id, OLD.facility_id);
    v_medicine_id := COALESCE(NEW.medicine_id, OLD.medicine_id);

    SELECT
        COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN quantity_on_hand ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN reserved_quantity ELSE 0 END), 0)
    INTO v_total_on_hand, v_total_reserved
    FROM public.medicine_batches
    WHERE facility_id = v_facility_id AND medicine_id = v_medicine_id;

    INSERT INTO public.inventory (facility_id, medicine_id, total_quantity_on_hand, total_reserved_quantity)
    VALUES (v_facility_id, v_medicine_id, v_total_on_hand, v_total_reserved)
    ON CONFLICT (facility_id, medicine_id)
    DO UPDATE SET
        total_quantity_on_hand = EXCLUDED.total_quantity_on_hand,
        total_reserved_quantity = EXCLUDED.total_reserved_quantity,
        updated_at = NOW();

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_inventory_batches ON public.medicine_batches;
CREATE TRIGGER trg_sync_inventory_batches
    AFTER INSERT OR UPDATE OR DELETE ON public.medicine_batches
    FOR EACH ROW EXECUTE FUNCTION public.sync_inventory_from_batches();

-- 4. Atomic Batch Inventory Adjustment RPC
CREATE OR REPLACE FUNCTION public.adjust_batch_inventory(
    p_batch_id UUID,
    p_quantity_delta INTEGER,
    p_movement_type TEXT,
    p_reason TEXT,
    p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_batch public.medicine_batches%ROWTYPE;
    v_new_qty INTEGER;
    v_new_status TEXT;
BEGIN
    IF p_quantity_delta = 0 THEN
        RAISE EXCEPTION 'Quantity delta must be non-zero';
    END IF;

    SELECT * INTO v_batch
    FROM public.medicine_batches
    WHERE id = p_batch_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch % not found', p_batch_id;
    END IF;

    IF v_batch.status IN ('EXPIRED', 'DISPOSED') AND p_quantity_delta < 0 AND p_movement_type NOT IN ('DISPOSAL', 'EXPIRY_WRITEOFF') THEN
        RAISE EXCEPTION 'Cannot dispense from % batch %', v_batch.status, v_batch.batch_number;
    END IF;

    v_new_qty := v_batch.quantity_on_hand + p_quantity_delta;
    IF v_new_qty < 0 THEN
        RAISE EXCEPTION 'Insufficient batch stock: available %, requested change %', v_batch.quantity_on_hand, p_quantity_delta;
    END IF;

    IF v_new_qty < v_batch.reserved_quantity THEN
        RAISE EXCEPTION 'Cannot reduce batch below reserved quantity (%)', v_batch.reserved_quantity;
    END IF;

    v_new_status := CASE
        WHEN p_movement_type = 'DISPOSAL' AND v_new_qty = 0 THEN 'DISPOSED'
        WHEN p_movement_type = 'EXPIRY_WRITEOFF' AND v_new_qty = 0 THEN 'EXPIRED'
        WHEN v_new_qty = 0 THEN 'DEPLETED'
        ELSE 'ACTIVE'
    END;

    UPDATE public.medicine_batches
    SET quantity_on_hand = v_new_qty,
        status = v_new_status,
        updated_at = NOW()
    WHERE id = p_batch_id;

    INSERT INTO public.inventory_movements (
        facility_id, medicine_id, batch_id, movement_type,
        quantity_delta, balance_after, reference_type, reason, performed_by
    ) VALUES (
        v_batch.facility_id, v_batch.medicine_id, p_batch_id, p_movement_type,
        p_quantity_delta, v_new_qty, 'MANUAL_ADJUSTMENT', p_reason, p_actor_id
    );

    INSERT INTO public.audit_logs (
        actor_id, facility_id, action, entity_type, entity_id, details
    ) VALUES (
        p_actor_id, v_batch.facility_id, 'INVENTORY_ADJUSTMENT', 'medicine_batches', p_batch_id::TEXT,
        jsonb_build_object(
            'batch_number', v_batch.batch_number,
            'delta', p_quantity_delta,
            'new_quantity', v_new_qty,
            'movement_type', p_movement_type,
            'reason', p_reason
        )
    );

    RETURN jsonb_build_object(
        'batch_id', p_batch_id,
        'new_quantity', v_new_qty,
        'status', v_new_status
    );
END;
$$;

-- 5. Atomic Stock Transfer Execution RPC
-- Enforces donor safety-stock constraint & prevents negative inventory
CREATE OR REPLACE FUNCTION public.execute_stock_transfer(
    p_transfer_id UUID,
    p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_transfer public.stock_transfers%ROWTYPE;
    v_item RECORD;
    v_donor_batch public.medicine_batches%ROWTYPE;
    v_donor_inv public.inventory%ROWTYPE;
    v_usable_after INTEGER;
    v_dest_batch_id UUID;
    v_new_donor_qty INTEGER;
    v_new_dest_qty INTEGER;
BEGIN
    SELECT * INTO v_transfer
    FROM public.stock_transfers
    WHERE id = p_transfer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transfer % not found', p_transfer_id;
    END IF;

    IF v_transfer.status NOT IN ('APPROVED', 'IN_TRANSIT') THEN
        RAISE EXCEPTION 'Transfer % cannot be executed from status %', v_transfer.transfer_number, v_transfer.status;
    END IF;

    FOR v_item IN
        SELECT * FROM public.transfer_items WHERE transfer_id = p_transfer_id
    LOOP
        SELECT * INTO v_donor_batch
        FROM public.medicine_batches
        WHERE id = v_item.batch_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Donor batch % not found', v_item.batch_id;
        END IF;

        IF v_donor_batch.facility_id <> v_transfer.source_facility_id THEN
            RAISE EXCEPTION 'Batch % does not belong to source facility', v_donor_batch.batch_number;
        END IF;

        IF v_donor_batch.expiry_date <= CURRENT_DATE THEN
            RAISE EXCEPTION 'Cannot transfer expired batch %', v_donor_batch.batch_number;
        END IF;

        IF (v_donor_batch.quantity_on_hand - v_donor_batch.reserved_quantity) < v_item.quantity THEN
            RAISE EXCEPTION 'Insufficient unreserved stock in batch % (available: %, requested: %)',
                v_donor_batch.batch_number,
                (v_donor_batch.quantity_on_hand - v_donor_batch.reserved_quantity),
                v_item.quantity;
        END IF;

        -- Enforce donor safety stock constraint
        SELECT * INTO v_donor_inv
        FROM public.inventory
        WHERE facility_id = v_transfer.source_facility_id AND medicine_id = v_item.medicine_id
        FOR UPDATE;

        SELECT COALESCE(SUM(quantity_on_hand - reserved_quantity), 0) - v_item.quantity
        INTO v_usable_after
        FROM public.medicine_batches
        WHERE facility_id = v_transfer.source_facility_id
          AND medicine_id = v_item.medicine_id
          AND status = 'ACTIVE'
          AND expiry_date > CURRENT_DATE;

        IF FOUND AND v_usable_after < v_donor_inv.safety_stock THEN
            RAISE EXCEPTION 'Transfer violates donor safety stock (% remaining < % required)',
                v_usable_after, v_donor_inv.safety_stock;
        END IF;

        -- Deduct from donor batch
        v_new_donor_qty := v_donor_batch.quantity_on_hand - v_item.quantity;
        UPDATE public.medicine_batches
        SET quantity_on_hand = v_new_donor_qty,
            status = CASE WHEN v_new_donor_qty = 0 THEN 'DEPLETED' ELSE 'ACTIVE' END,
            updated_at = NOW()
        WHERE id = v_donor_batch.id;

        -- Credit destination batch (upsert matching batch_number at destination)
        SELECT id, quantity_on_hand INTO v_dest_batch_id, v_new_dest_qty
        FROM public.medicine_batches
        WHERE facility_id = v_transfer.destination_facility_id
          AND medicine_id = v_item.medicine_id
          AND batch_number = v_donor_batch.batch_number
        FOR UPDATE;

        IF FOUND THEN
            v_new_dest_qty := v_new_dest_qty + v_item.quantity;
            UPDATE public.medicine_batches
            SET quantity_on_hand = v_new_dest_qty,
                status = 'ACTIVE',
                updated_at = NOW()
            WHERE id = v_dest_batch_id;
        ELSE
            v_new_dest_qty := v_item.quantity;
            INSERT INTO public.medicine_batches (
                facility_id, medicine_id, supplier_id, batch_number,
                manufactured_date, expiry_date, initial_quantity,
                quantity_on_hand, reserved_quantity, unit_cost_usd, status
            ) VALUES (
                v_transfer.destination_facility_id, v_item.medicine_id, v_donor_batch.supplier_id,
                v_donor_batch.batch_number, v_donor_batch.manufactured_date, v_donor_batch.expiry_date,
                v_item.quantity, v_item.quantity, 0, v_donor_batch.unit_cost_usd, 'ACTIVE'
            ) RETURNING id INTO v_dest_batch_id;
        END IF;

        -- Record immutable movements for both facilities
        INSERT INTO public.inventory_movements (
            facility_id, medicine_id, batch_id, movement_type,
            quantity_delta, balance_after, reference_type, reference_id, reason, performed_by
        ) VALUES (
            v_transfer.source_facility_id, v_item.medicine_id, v_donor_batch.id, 'TRANSFER_OUT',
            -v_item.quantity, v_new_donor_qty, 'STOCK_TRANSFER', p_transfer_id,
            'Redistribution transfer ' || v_transfer.transfer_number, p_actor_id
        );

        INSERT INTO public.inventory_movements (
            facility_id, medicine_id, batch_id, movement_type,
            quantity_delta, balance_after, reference_type, reference_id, reason, performed_by
        ) VALUES (
            v_transfer.destination_facility_id, v_item.medicine_id, v_dest_batch_id, 'TRANSFER_IN',
            v_item.quantity, v_new_dest_qty, 'STOCK_TRANSFER', p_transfer_id,
            'Redistribution receipt ' || v_transfer.transfer_number, p_actor_id
        );
    END LOOP;

    UPDATE public.stock_transfers
    SET status = 'COMPLETED',
        completed_at = NOW(),
        updated_at = NOW()
    WHERE id = p_transfer_id;

    INSERT INTO public.audit_logs (
        actor_id, facility_id, action, entity_type, entity_id, details
    ) VALUES (
        p_actor_id, v_transfer.source_facility_id, 'TRANSFER_COMPLETED', 'stock_transfers', p_transfer_id::TEXT,
        jsonb_build_object(
            'transfer_number', v_transfer.transfer_number,
            'source_facility_id', v_transfer.source_facility_id,
            'destination_facility_id', v_transfer.destination_facility_id
        )
    );

    RETURN jsonb_build_object(
        'transfer_id', p_transfer_id,
        'status', 'COMPLETED'
    );
END;
$$;
