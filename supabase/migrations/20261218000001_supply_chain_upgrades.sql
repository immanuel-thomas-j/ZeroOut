-- ZeroOut — Healthcare Supply Chain Upgrades
-- Migration 005: RECALLED batch status & optional bin_location

ALTER TABLE public.medicine_batches
    DROP CONSTRAINT IF EXISTS medicine_batches_status_check;

ALTER TABLE public.medicine_batches
    ADD CONSTRAINT medicine_batches_status_check
        CHECK (status IN ('ACTIVE', 'QUARANTINED', 'RECALLED', 'EXPIRED', 'DISPOSED', 'DEPLETED'));

ALTER TABLE public.medicine_batches
    ADD COLUMN IF NOT EXISTS bin_location TEXT;
