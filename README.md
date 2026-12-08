# MEDIPULSE AI — Predict. Prevent. Redistribute.

**Addressing "The Last-Mile Healthcare Crisis: Preventing Essential Medicine Stockouts Before They Happen."**

MEDIPULSE AI is an enterprise-grade, multi-facility healthcare supply-chain intelligence platform built with **React + TypeScript + Tailwind CSS**, **FastAPI (Python)**, and **Supabase PostgreSQL + Auth + RLS + Realtime**.

---

## Key Capabilities

1. **Operations Command Centre** — Live KPIs calculated directly from Supabase PostgreSQL: connected facilities, essential SKUs, usable inventory, critical/high stockout predictions, approaching-expiry batches, redistribution proposals, procurement requirements, and potential wastage value.
2. **Multi-Facility Inventory** — Facility-wise and batch-level inventory tracking with FEFO sorting, reserved stock, safety stock, supplier metadata, atomic inventory adjustments (`adjust_batch_inventory` RPC), and immutable movement audit trails.
3. **Predictive Stockout Intelligence** — Deterministic Simple Exponential Smoothing ($\alpha = 0.30$) + 14-day Moving Average demand forecasting, demand variability ($\sigma_d$, $CV$), statistical safety stock, dynamic Reorder Point (ROP), Days of Stock, predicted stockout dates, and interactive Recharts trajectories.
4. **Expiry Intelligence (FEFO)** — Contextual batch-level expiry analysis that allocates expected local consumption to earliest-expiring batches first before flagging excess stock as potential wastage or redistributable inventory.
5. **Smart Redistribution Engine** — Constraint-based multi-facility transfer optimizer enforcing donor safety stock invariants, transit-time vs batch-expiry feasibility, and Haversine road-time estimation, with a full `PROPOSED -> APPROVED -> IN_TRANSIT -> COMPLETED` atomic execution lifecycle (`execute_stock_transfer` RPC).
6. **Intelligent Procurement** — Net procurement calculation that avoids duplicate supplier orders whenever feasible inter-facility redistribution, open POs, or incoming transfers cover the deficit.
7. **AI Decision Assistant** — Grounded assistant powered by deterministic calculations (with optional configurable LLM API provider and deterministic fallback).
8. **What-If Simulator** — Non-mutating scenario stress-testing for demand surges, stock shocks, supplier lead-time deltas, and transport delays.
9. **Facility Network Map** — Interactive Leaflet map visualizing facility stockout risk, surplus hubs, and recommended transfer routes (using explicitly labelled simulated coordinates).

---

## Quick Setup & Execution

### 1. Supabase Configuration
1. Create a Supabase project at [supabase.com](https://supabase.com).
2. Run the SQL migrations in order inside the Supabase SQL Editor (or via `supabase db push`):
   - [supabase/migrations/20261208000001_initial_schema.sql](supabase/migrations/20261208000001_initial_schema.sql)
   - [supabase/migrations/20261208000002_rpc_and_triggers.sql](supabase/migrations/20261208000002_rpc_and_triggers.sql)
   - [supabase/migrations/20261208000003_rls_policies.sql](supabase/migrations/20261208000003_rls_policies.sql)

### 2. Backend Setup (FastAPI)
```bash
cd backend
cp .env.example .env   # Fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_JWT_SECRET
python -m venv .venv
# Activate venv, then:
python -m pip install -r requirements.txt
python scripts/seed_supabase.py
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend Setup (React + Vite)
```bash
cd frontend
cp .env.example .env   # Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

### 4. Demo Personas (created by `seed_supabase.py`)
- **Regional Healthcare Coordinator:** `coordinator@medipulse.demo` / `MediPulseDemo!2026`
- **Hospital Inventory Manager:** `manager@medipulse.demo` / `MediPulseDemo!2026`
- **Healthcare Supply Administrator:** `admin@medipulse.demo` / `MediPulseDemo!2026`

---

## Documentation
- [docs/REPOSITORY_ANALYSIS.md](docs/REPOSITORY_ANALYSIS.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/ALGORITHMS.md](docs/ALGORITHMS.md)
- [docs/TESTING.md](docs/TESTING.md)

## Assumptions & Limitations
- All seeded facility coordinates, consumption histories, and batch records are **simulated** for demonstration.
- Road transit times are estimated from Haversine great-circle distance at an assumed 40 km/h regional average + 1h dispatch buffer when an external routing API is not attached.
- Live database execution requires valid Supabase project credentials in `.env`.
