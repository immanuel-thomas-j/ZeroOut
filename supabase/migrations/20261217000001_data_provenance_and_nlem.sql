-- ZeroOut — Data Provenance, NLEM 2022 Reference Master & Facility Import Audit
-- Migration 004: Provenance columns, NLEM reference table, and import_jobs table

-- 1. Provenance columns on medicines, medicine_batches, and consumption_records
ALTER TABLE public.medicines
    ADD COLUMN IF NOT EXISTS data_provenance TEXT NOT NULL DEFAULT 'synthetic_demo'
        CHECK (data_provenance IN ('external_verified', 'facility_imported', 'user_entered', 'synthetic_demo', 'system_derived')),
    ADD COLUMN IF NOT EXISTS source_name TEXT NOT NULL DEFAULT 'seed_supabase.py',
    ADD COLUMN IF NOT EXISTS source_record_id TEXT,
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED_DEMO'
        CHECK (verification_status IN ('OFFICIAL_REFERENCE', 'FACILITY_VERIFIED', 'USER_ENTERED', 'UNVERIFIED_DEMO')),
    ADD COLUMN IF NOT EXISTS retrieved_at TIMESTAMPTZ;

ALTER TABLE public.medicine_batches
    ADD COLUMN IF NOT EXISTS data_provenance TEXT NOT NULL DEFAULT 'synthetic_demo'
        CHECK (data_provenance IN ('external_verified', 'facility_imported', 'user_entered', 'synthetic_demo', 'system_derived')),
    ADD COLUMN IF NOT EXISTS source_name TEXT NOT NULL DEFAULT 'seed_supabase.py',
    ADD COLUMN IF NOT EXISTS source_record_id TEXT,
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED_DEMO'
        CHECK (verification_status IN ('OFFICIAL_REFERENCE', 'FACILITY_VERIFIED', 'USER_ENTERED', 'UNVERIFIED_DEMO')),
    ADD COLUMN IF NOT EXISTS imported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS retrieved_at TIMESTAMPTZ;

ALTER TABLE public.consumption_records
    ADD COLUMN IF NOT EXISTS data_provenance TEXT NOT NULL DEFAULT 'synthetic_demo'
        CHECK (data_provenance IN ('external_verified', 'facility_imported', 'user_entered', 'synthetic_demo', 'system_derived')),
    ADD COLUMN IF NOT EXISTS source_name TEXT NOT NULL DEFAULT 'seed_supabase.py',
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED_DEMO'
        CHECK (verification_status IN ('OFFICIAL_REFERENCE', 'FACILITY_VERIFIED', 'USER_ENTERED', 'UNVERIFIED_DEMO')),
    ADD COLUMN IF NOT EXISTS imported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2. Official NLEM 2022 Medicine Reference Master (kept strictly separate from facility inventory)
CREATE TABLE IF NOT EXISTS public.nlem_reference_medicines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nlem_code TEXT NOT NULL UNIQUE,
    generic_name TEXT NOT NULL,
    strength TEXT NOT NULL,
    dosage_form TEXT NOT NULL,
    healthcare_level TEXT NOT NULL CHECK (healthcare_level IN ('P', 'S', 'T', 'P,S,T', 'S,T')),
    therapeutic_category TEXT NOT NULL,
    source_document TEXT NOT NULL DEFAULT 'NLEM 2022 (Ministry of Health & Family Welfare, India)',
    source_version TEXT NOT NULL DEFAULT '2022',
    verification_status TEXT NOT NULL DEFAULT 'OFFICIAL_REFERENCE',
    retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Facility Inventory Import Audit History
CREATE TABLE IF NOT EXISTS public.import_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    imported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    filename TEXT NOT NULL,
    file_format TEXT NOT NULL CHECK (file_format IN ('csv', 'xlsx')),
    data_provenance TEXT NOT NULL DEFAULT 'facility_imported',
    total_rows INTEGER NOT NULL DEFAULT 0,
    valid_rows INTEGER NOT NULL DEFAULT 0,
    invalid_rows INTEGER NOT NULL DEFAULT 0,
    duplicate_rows INTEGER NOT NULL DEFAULT 0,
    imported_batches_count INTEGER NOT NULL DEFAULT 0,
    imported_consumption_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('COMPLETED', 'PARTIAL', 'FAILED')),
    error_summary JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_import_jobs_facility_created
    ON public.import_jobs (facility_id, created_at DESC);

ALTER TABLE public.nlem_reference_medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated read NLEM reference" ON public.nlem_reference_medicines;
CREATE POLICY "Authenticated read NLEM reference"
    ON public.nlem_reference_medicines FOR SELECT
    TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "Authenticated read import jobs" ON public.import_jobs;
CREATE POLICY "Authenticated read import jobs"
    ON public.import_jobs FOR SELECT
    TO authenticated USING (TRUE);

GRANT SELECT ON public.nlem_reference_medicines TO authenticated;
GRANT ALL ON public.nlem_reference_medicines TO service_role;
GRANT SELECT ON public.import_jobs TO authenticated;
GRANT ALL ON public.import_jobs TO service_role;
