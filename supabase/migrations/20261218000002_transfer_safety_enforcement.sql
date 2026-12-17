-- ZeroOut — P0 Transfer Safety Enforcement
-- Migration 006: Revalidate donor batch status = 'ACTIVE' inside execute_stock_transfer after FOR UPDATE lock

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

        IF v_donor_batch.status <> 'ACTIVE' THEN
            RAISE EXCEPTION 'Cannot transfer batch % with status % (only ACTIVE batches are eligible)',
                v_donor_batch.batch_number, v_donor_batch.status;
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

        v_new_donor_qty := v_donor_batch.quantity_on_hand - v_item.quantity;
        UPDATE public.medicine_batches
        SET quantity_on_hand = v_new_donor_qty,
            status = CASE WHEN v_new_donor_qty = 0 THEN 'DEPLETED' ELSE 'ACTIVE' END,
            updated_at = NOW()
        WHERE id = v_donor_batch.id;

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
