-- ZeroOut — P1 Atomic Purchase Order Receiving
-- Migration 007: Idempotency table + receive_purchase_order_atomic RPC

CREATE TABLE IF NOT EXISTS public.po_receipt_idempotency (
    idempotency_key TEXT PRIMARY KEY,
    po_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
    response JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

GRANT ALL ON public.po_receipt_idempotency TO service_role;

CREATE OR REPLACE FUNCTION public.receive_purchase_order_atomic(
    p_po_id UUID,
    p_quantity_received INTEGER,
    p_batch_number TEXT,
    p_manufactured_date DATE,
    p_expiry_date DATE,
    p_bin_location TEXT DEFAULT NULL,
    p_discrepancy_notes TEXT DEFAULT NULL,
    p_actor_id UUID DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_existing_resp JSONB;
    v_po public.purchase_orders%ROWTYPE;
    v_remaining INTEGER;
    v_new_received INTEGER;
    v_new_status TEXT;
    v_batch_id UUID;
    v_new_batch_qty INTEGER;
    v_result JSONB;
BEGIN
    IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
        SELECT response INTO v_existing_resp
        FROM public.po_receipt_idempotency
        WHERE idempotency_key = p_idempotency_key AND po_id = p_po_id;
        IF FOUND THEN
            RETURN v_existing_resp || jsonb_build_object('idempotent_replay', TRUE);
        END IF;
    END IF;

    IF p_quantity_received IS NULL OR p_quantity_received <= 0 THEN
        RAISE EXCEPTION 'Received quantity must be greater than zero';
    END IF;

    IF p_expiry_date <= p_manufactured_date THEN
        RAISE EXCEPTION 'Expiry date must be after manufactured date';
    END IF;

    SELECT * INTO v_po
    FROM public.purchase_orders
    WHERE id = p_po_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Purchase order % not found', p_po_id;
    END IF;

    IF v_po.status IN ('RECEIVED', 'CANCELLED') THEN
        RAISE EXCEPTION 'Cannot receive against PO in status %', v_po.status;
    END IF;

    v_remaining := GREATEST(0, v_po.quantity_ordered - v_po.quantity_received);
    IF p_quantity_received > v_remaining AND (p_discrepancy_notes IS NULL OR LENGTH(TRIM(p_discrepancy_notes)) = 0) THEN
        RAISE EXCEPTION 'Received % exceeds remaining PO quantity (%). Provide discrepancy_notes for over-delivery.',
            p_quantity_received, v_remaining;
    END IF;

    v_new_received := v_po.quantity_received + p_quantity_received;
    v_new_status := CASE WHEN v_new_received >= v_po.quantity_ordered THEN 'RECEIVED' ELSE 'PARTIALLY_RECEIVED' END;

    SELECT id, quantity_on_hand INTO v_batch_id, v_new_batch_qty
    FROM public.medicine_batches
    WHERE facility_id = v_po.facility_id
      AND medicine_id = v_po.medicine_id
      AND batch_number = p_batch_number
    FOR UPDATE;

    IF FOUND THEN
        v_new_batch_qty := v_new_batch_qty + p_quantity_received;
        UPDATE public.medicine_batches
        SET quantity_on_hand = v_new_batch_qty,
            status = 'ACTIVE',
            expiry_date = p_expiry_date,
            bin_location = COALESCE(NULLIF(TRIM(p_bin_location), ''), bin_location),
            updated_at = NOW()
        WHERE id = v_batch_id;
    ELSE
        v_new_batch_qty := p_quantity_received;
        INSERT INTO public.medicine_batches (
            facility_id, medicine_id, supplier_id, batch_number,
            manufactured_date, expiry_date, initial_quantity,
            quantity_on_hand, reserved_quantity, unit_cost_usd, status,
            bin_location, data_provenance, source_name, verification_status,
            imported_by, retrieved_at
        ) VALUES (
            v_po.facility_id, v_po.medicine_id, v_po.supplier_id, p_batch_number,
            p_manufactured_date, p_expiry_date, p_quantity_received,
            p_quantity_received, 0, COALESCE(v_po.unit_cost_usd, 1.0), 'ACTIVE',
            NULLIF(TRIM(p_bin_location), ''), 'user_entered', 'po:' || v_po.po_number,
            'USER_ENTERED', p_actor_id, NOW()
        ) RETURNING id INTO v_batch_id;
    END IF;

    INSERT INTO public.inventory_movements (
        facility_id, medicine_id, batch_id, movement_type,
        quantity_delta, balance_after, reference_type, reference_id, reason, performed_by
    ) VALUES (
        v_po.facility_id, v_po.medicine_id, v_batch_id, 'RECEIPT',
        p_quantity_received, v_new_batch_qty, 'PURCHASE_ORDER', p_po_id,
        COALESCE(NULLIF(TRIM(p_discrepancy_notes), ''), 'PO receipt (' || v_po.po_number || ')'),
        p_actor_id
    );

    UPDATE public.purchase_orders
    SET quantity_received = v_new_received,
        status = v_new_status,
        actual_delivery_date = CURRENT_DATE,
        notes = COALESCE(NULLIF(TRIM(p_discrepancy_notes), ''), notes),
        updated_at = NOW()
    WHERE id = p_po_id;

    INSERT INTO public.audit_logs (
        actor_id, facility_id, action, entity_type, entity_id, details
    ) VALUES (
        p_actor_id, v_po.facility_id, 'PO_RECEIVED', 'purchase_orders', p_po_id::TEXT,
        jsonb_build_object(
            'po_number', v_po.po_number,
            'received_now', p_quantity_received,
            'total_received', v_new_received,
            'ordered', v_po.quantity_ordered,
            'new_status', v_new_status,
            'discrepancy_notes', p_discrepancy_notes
        )
    );

    v_result := jsonb_build_object(
        'po_id', p_po_id,
        'po_number', v_po.po_number,
        'status', v_new_status,
        'quantity_ordered', v_po.quantity_ordered,
        'quantity_received', v_new_received,
        'remaining_qty', GREATEST(0, v_po.quantity_ordered - v_new_received),
        'batch_id', v_batch_id,
        'idempotent_replay', FALSE
    );

    IF p_idempotency_key IS NOT NULL AND LENGTH(TRIM(p_idempotency_key)) > 0 THEN
        INSERT INTO public.po_receipt_idempotency (idempotency_key, po_id, response)
        VALUES (p_idempotency_key, p_po_id, v_result)
        ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    RETURN v_result;
END;
$$;
