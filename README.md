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
[![Tests](https://img.shields.io/badge/Tests-50%20Pytest%20+%2011%20Vitest-087E78?style=flat-square)](#testing)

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
| **Decision Briefing Assistant** (Floating Corner Chatbot & `/assistant`) | Grounded supply-chain explanations in 13 major Indian languages with Markdown tables, voice input, and Web Speech API read-aloud |
| **Sustainability & Waste Prevention** (`/sustainability`) | Quantifies expiry waste avoided, stockout risk reduction, inventory redistributed, and procurement savings in INR (`₹`) with CSV/print export |
| **Facility Import & NLEM 2022 Master** (`/import`) | CSV/XLSX facility stock importer with validation, provenance tracking, and 34 official Indian NLEM 2022 essential medicine records |
| **Facility Network Map** (`/map`) | Interactive Leaflet.js map displaying facility stockout risks, surplus hubs, and recommended transfer routes |
| **Multilingual & Accessibility** | Supports 13 Indian languages, text scaling (`100%`–`125%`), high-contrast mode, reduced motion, and readable line spacing |

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite 5 (`React.lazy` code-split), Tailwind CSS v4, React Router v6, Recharts, Leaflet.js, Lucide React
- **Backend**: Python 3.12, FastAPI, Pydantic, NumPy, Pandas, PyJWT, HTTPX
- **Database, Auth & Realtime**: Supabase (13 PostgreSQL tables, Supabase Auth, Row Level Security, PL/pgSQL `SELECT ... FOR UPDATE` atomic RPCs, `postgres_changes` Realtime)
- **Testing**: Pytest (50 tests) + Vitest & React Testing Library (11 tests)

---

## Database Schema & Security (Supabase)

Defined across the SQL migrations in `supabase/migrations/`:
1. [20261208000001_initial_schema.sql](supabase/migrations/20261208000001_initial_schema.sql) — 13 normalized tables (`suppliers`, `facilities`, `profiles`, `medicines`, `inventory`, `medicine_batches`, `consumption_records`, `purchase_orders`, `stock_transfers`, `transfer_items`, `inventory_movements`, `alerts`, `audit_logs`) with PKs, FKs, unique/check constraints, and indexes.
2. [20261208000002_rpc_and_triggers.sql](supabase/migrations/20261208000002_rpc_and_triggers.sql) — Auto-profile signup trigger, batch-to-inventory sync trigger, and atomic `adjust_batch_inventory` & `execute_stock_transfer` RPCs.
3. [20261208000003_rls_policies.sql](supabase/migrations/20261208000003_rls_policies.sql) — Row Level Security across all 13 tables (scoping `facility_manager` writes strictly to their assigned `facility_id`) and Realtime publication.
4. [20261217000001_data_provenance_and_nlem.sql](supabase/migrations/20261217000001_data_provenance_and_nlem.sql) — Data provenance tracking and NLEM 2022 reference alignment.
5. [20261218000001_supply_chain_upgrades.sql](supabase/migrations/20261218000001_supply_chain_upgrades.sql) — Warehouse bins, batch recall status, and supply-chain audit enhancements.
6. [20261218000002_transfer_safety_enforcement.sql](supabase/migrations/20261218000002_transfer_safety_enforcement.sql) — PostgreSQL row-locked safety validation preventing transfer of recalled, quarantined, or expired batches.
7. [20261218000003_atomic_po_receiving.sql](supabase/migrations/20261218000003_atomic_po_receiving.sql) — Atomic `receive_purchase_order_atomic` RPC with `FOR UPDATE` locking and idempotency.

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
- **Regional Healthcare Coordinator:** `coordinator@zeroout.demo`
- **Hospital Inventory Manager:** `manager@zeroout.demo`
- **Healthcare Supply Administrator:** `admin@zeroout.demo`
*(Set `SEED_DEMO_PASSWORD` in your backend `.env` before running `seed_supabase.py`; demo passwords are not stored in source code.)*

---

## Testing

```bash
# Backend unit & security tests (50 passed)
cd backend && python -m pytest -v

# Frontend unit tests & production build (11 passed)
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
