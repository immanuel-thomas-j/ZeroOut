<div align="center">

<img src="https://img.shields.io/badge/ZeroOut-Predict.%20Prevent.%20Redistribute.-087E78?style=for-the-badge&logo=heart-pulse&logoColor=FFFFFF" alt="ZeroOut" />

# ZeroOut
### Clinical Supply-Chain Intelligence & Last-Mile Stockout Prevention Platform

[![React](https://img.shields.io/badge/Frontend-React%2018%20+%20TypeScript-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20(Python%203.12)-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Supabase](https://img.shields.io/badge/Database-Supabase%20PostgreSQL%20+%20RLS-3ECF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com)
[![Vite](https://img.shields.io/badge/Build%20Tool-Vite%205-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev)
[![Tailwind CSS](https://img.shields.io/badge/UI-Tailwind%20CSS%20v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Leaflet](https://img.shields.io/badge/Maps-Leaflet.js-199900?style=flat-square&logo=leaflet&logoColor=white)](https://leafletjs.com)
[![Tests](https://img.shields.io/badge/Tests-13%20Pytest%20+%205%20Vitest-087E78?style=flat-square)](#testing)

**Preventing essential medicine stockouts before they happen.**  
Network Intelligence Engine · Cascading Shortage Prevention · Counterfactual Decision Comparison · FEFO Expiry · Cold-Chain Telemetry · GS1 Barcode Receiving

</div>

---

## The Problem

Last-mile healthcare facilities frequently run out of essential medicines (antibiotics, ORS, insulin, oxytocin) even while nearby clinics or regional depots hold surplus or near-expiry stock. Without cross-facility visibility, demand forecasting, and safe redistribution workflows, hospitals suffer preventable stockouts alongside avoidable expiry wastage.

**ZeroOut** connects multi-facility inventories into a unified decision-intelligence network that predicts shortages, prevents cascading disruptions, rescues near-expiry batches, and coordinates atomic inter-facility transfers.

---

## Core Modules & Capabilities

| Module | What it does |
|---|---|
| **Network Intelligence Engine** (`/network-intelligence`) | Evaluates the entire facility network per medicine, ranks multi-objective interventions, rejects surge-vulnerable donors to prevent **cascading shortages**, compares **Scenario A (Do Nothing) vs Scenario B (Redistribute) vs Scenario C (Procure Only)**, and outputs explainable evidence |
| **Operations Command Centre** (`/`) | Live KPIs calculated from Supabase PostgreSQL, **Expected Network Impact** strip (Units Redistributable, PO Spend Avoided, Wastage Prevented), facility health comparison, and Supabase Realtime updates |
| **Multi-Facility Inventory** (`/inventory`) | Facility-wise and batch-level inventory, search/filters, manufacturing & expiry dates, atomic adjustments (`adjust_batch_inventory` RPC), CSV export, and immutable movement history |
| **Predictive Stockout Intelligence** (`/predictions`) | Blended Simple Exponential Smoothing ($\alpha = 0.30$) + 14-day Moving Average, demand variability ($\sigma_d$, $CV$), statistical safety stock, dynamic Reorder Point, Days of Stock, and 30d historical / 14d projected Recharts curves |
| **Expiry & FEFO Intelligence** (`/expiry`) | Batch-level FEFO ranking separating expected local consumption before expiry from true wastage risk and safely redistributable units |
| **Smart Redistribution** (`/redistribution`) | Constraint-based transfer proposals (`PROPOSED -> APPROVED -> IN_TRANSIT -> COMPLETED`) executed atomically via `execute_stock_transfer` RPC without breaching donor safety stock |
| **Intelligent Procurement** (`/procurement`) | Net supplier order recommendations accounting for usable stock, open POs, pending incoming transfers, and feasible redistribution to avoid duplicate spend |
| **Cold-Chain Excursion Monitor** (`/cold-chain`) | Ingests IoT fridge temperature readings (`2.0–8.0°C` WHO range), auto-quarantines affected cold-chain batches (`Insulin`, `Oxytocin`, `Tetanus Toxoid`) on excursion, and proposes emergency replacements |
| **GS1 / EAN-13 Dock Receiving** (`/receiving`) | Camera-based (`BarcodeDetector`) and manual GS1-128 (`(01)` GTIN, `(17)` Expiry, `(10)` Lot) & EAN-13 checksum batch receiving into facility inventory |
| **What-If Simulator** (`/simulator`) | Non-mutating scenario stress-testing for demand surges, stock shocks, supplier lead-time deltas, and transport delays (supports SKU-scoped deep links) |
| **Decision Briefing** (`/assistant`) | Grounded supply-chain explanations powered by deterministic calculations with optional configurable LLM formatting |
| **Facility Network Map** (`/map`) | Interactive Leaflet.js map displaying facility stockout risks, surplus hubs, and recommended transfer routes (explicitly labelled simulated coordinates) |
| **1-Click Judge & Persona Access** | Unified clinical landing page with **1-Click Hackathon Judge Quick Access** for Regional Coordinator, Hospital Inventory Manager, and Supply Administrator |

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite 5 (`React.lazy` code-split), Tailwind CSS v4, React Router v6, Recharts, Leaflet.js, Lucide React
- **Backend**: Python 3.12, FastAPI, Pydantic, NumPy, Pandas, PyJWT, HTTPX
- **Database, Auth & Realtime**: Supabase (13 PostgreSQL tables, Supabase Auth, Row Level Security, PL/pgSQL `SELECT ... FOR UPDATE` atomic RPCs, `postgres_changes` Realtime)
- **Testing**: Pytest (13 tests) + Vitest & React Testing Library (5 tests)

---

## Database Schema & Security (Supabase)

Defined across three SQL migrations in `supabase/migrations/`:
1. [20261208000001_initial_schema.sql](supabase/migrations/20261208000001_initial_schema.sql) — 13 normalized tables (`suppliers`, `facilities`, `profiles`, `medicines`, `inventory`, `medicine_batches`, `consumption_records`, `purchase_orders`, `stock_transfers`, `transfer_items`, `inventory_movements`, `alerts`, `audit_logs`) with PKs, FKs, unique/check constraints, and indexes.
2. [20261208000002_rpc_and_triggers.sql](supabase/migrations/20261208000002_rpc_and_triggers.sql) — Auto-profile signup trigger, batch-to-inventory sync trigger, and atomic `adjust_batch_inventory` & `execute_stock_transfer` RPCs.
3. [20261208000003_rls_policies.sql](supabase/migrations/20261208000003_rls_policies.sql) — Row Level Security across all 13 tables (scoping `facility_manager` writes strictly to their assigned `facility_id`) and Realtime publication.

---

## Running Locally

### 1. Clone & Apply Supabase Migrations
```bash
git clone https://github.com/immanuel-thomas-j/ZeroOut.git
cd ZeroOut
```
Run the three SQL files in `supabase/migrations/` inside your Supabase SQL Editor.

### 2. Configure & Start Backend (FastAPI)
```bash
cd backend
cp .env.example .env   # Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
python -m venv .venv
# Activate .venv, then:
python -m pip install -r requirements.txt
python scripts/seed_supabase.py
uvicorn app.main:app --reload --port 8000
```

### 3. Configure & Start Frontend (React + Vite)
```bash
cd frontend
cp .env.example .env   # Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

### Demo Persona Accounts (seeded by `seed_supabase.py`)
- **Regional Healthcare Coordinator:** `coordinator@medipulse.demo` / `MediPulseDemo!2026`
- **Hospital Inventory Manager:** `manager@medipulse.demo` / `MediPulseDemo!2026`
- **Healthcare Supply Administrator:** `admin@medipulse.demo` / `MediPulseDemo!2026`

---

## Testing

```bash
# Backend unit & security tests (13 passed)
cd backend && python -m pytest -v

# Frontend unit tests & production build (5 passed)
cd frontend && npm test && npm run build
```

---

## Documentation
- [docs/REPOSITORY_ANALYSIS.md](docs/REPOSITORY_ANALYSIS.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/ALGORITHMS.md](docs/ALGORITHMS.md)
- [docs/TESTING.md](docs/TESTING.md)

## Assumptions & Limitations
- Seeded facility coordinates, batch histories, and 180-day consumption time-series are **simulated** for demonstration.
- Road transit times are estimated from Haversine great-circle distance when an external routing API is not attached.
