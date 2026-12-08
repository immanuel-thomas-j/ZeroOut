# Open-Source Repository Analysis — MEDIPULSE AI

Before designing and implementing **MEDIPULSE AI**, we inspected five open-source healthcare and pharmaceutical inventory repositories to understand proven domain patterns, algorithmic approaches, database modeling, testing practices, and architectural gaps.

---

## 1. Repositories Analysed

| Repository | Stack | Core Domain | Key Strengths | Key Limitations |
|---|---|---|---|---|
| [sandyio-lab/phc-replenishment-engine](https://github.com/sandyio-lab/phc-replenishment-engine) | FastAPI, SQLAlchemy (SQLite/PostgreSQL), Vanilla HTML/JS, Gemini API | Primary Health Centre (PHC) replenishment & inter-PHC transfers | Dynamic ROP, EOQ, Haversine/OSRM routing, seasonal demand surge fallback, network map | No batch-level FEFO splitting on transfers; no Supabase RLS; minimal frontend component architecture |
| [chandanc5525/pharma-inventory-optimization](https://github.com/chandanc5525/pharma-inventory-optimization) | Python, Pandas, Star-Schema CSVs, Jupyter | Pharmaceutical warehouse simulation & analytics | Rigorous star-schema (`dim_sku`, `dim_warehouse`, `fact_inventory_daily`, `fact_events`), ABC-XYZ, safety stock formula `z * sqrt(LT*sigma_d^2 + d^2*sigma_LT^2)`, EOQ, event shocks | Offline analytical dataset only; no live API, auth, or operational UI |
| [gauciv/pharmatrack](https://github.com/gauciv/pharmatrack) | Electron, React, TypeScript, Tailwind, Firebase/Firestore | Desktop pharmacy inventory & expiry tracking | Clean TypeScript React structure, FIFO lot visibility, CSV/PDF export, auth context | Single-facility desktop app; Firestore rules lack multi-facility relational integrity and atomic SQL transactions |
| [AdrielBobby/pharma-batch-tracker](https://github.com/AdrielBobby/pharma-batch-tracker) | Oracle 23ai SQL, Node.js/Express, React + TS + Vite | Batch & expiry DBMS (`MedLedger`) | Strong 3NF relational schema, `SELECT ... FOR UPDATE` FEFO concurrency control, immutable audit/sale history, triggers & check constraints | Single-pharmacy scope; Oracle-heavy setup; no demand forecasting or multi-facility redistribution |
| [radubotchway/stockalert](https://github.com/radubotchway/stockalert) | Node.js/Express, Prisma (SQLite), React + Tailwind v4, Recharts, Vitest | Community pharmacy expiry & PO tracker | Clean FEFO dispensing service (`fefoService.js`), PO lifecycle (`Draft -> Sent -> Partially Received -> Received`), Vitest unit tests, Recharts visualizations | Single-store SQLite; no predictive demand forecasting, no inter-facility redistribution, no RLS |

---

## 2. Domain-by-Domain Synthesis

### 2.1 Medicine Demand Forecasting
- **Observed:** `phc-replenishment-engine` uses a static `avg_daily_consumption` with an optional LLM seasonal multiplier (`1.0–2.5x`). `pharma-inventory-optimization` models demand using trailing 28-day moving averages combined with seasonality, weekday effects, and disruption events.
- **MEDIPULSE AI Approach:** We compute deterministic **Weighted Moving Average (WMA)** and **Simple Exponential Smoothing (SES, $\alpha = 0.3$)** over historical `consumption_records`, calculate demand standard deviation ($\sigma_d$) and coefficient of variation ($CV$) for uncertainty bounds, and safely handle zero-consumption or sparse-history SKUs without division-by-zero or fabricated numbers.

### 2.2 Stockout Prediction & Reorder Points
- **Observed:** `phc-replenishment-engine` computes `ROP = avg_daily * (lead_time + safety_days)` and classifies status (`EXPIRED > EXPIRING > CRITICAL > LOW > HEALTHY`). `pharma-inventory-optimization` uses statistical safety stock $SS = z \cdot \sqrt{LT \cdot \sigma_d^2 + \bar{d}^2 \cdot \sigma_{LT}^2}$ and $ROP = \hat{d} \cdot LT + SS$.
- **MEDIPULSE AI Approach:** We adopt the exact required operational formulas:
  - $\text{Days of Stock} = \frac{\text{Available Usable Inventory}}{\text{Forecast Daily Demand}}$ (capped/flagged safely when demand is 0).
  - $\text{Reorder Point} = (\text{Forecast Daily Demand} \times \text{Supplier Lead Time}) + \text{Safety Stock}$, where Safety Stock incorporates demand variability ($z \cdot \sigma_d \cdot \sqrt{LT}$) or configured facility minimum buffer.
  - Predicted stockout date = `today + floor(Days of Stock)` with explicit risk tiers (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `OVERSTOCK`) and human-readable explanations.

### 2.3 Batch-Level Expiry & FEFO Inventory Management
- **Observed:** `pharma-batch-tracker` (`fefo.js`) and `stockalert` (`fefoService.js`) sort eligible non-expired batches by `expiry_date ASC` and deduct across multiple batches sequentially while logging every deduction to `StockMovement`.
- **MEDIPULSE AI Approach:**
  - Strict **FEFO** allocation in both dispensing and inter-facility transfer batch selection.
  - Expired batches (`expiry_date <= CURRENT_DATE`) and quarantined/disposed batches are excluded from `Available Usable Inventory`.
  - **Contextual Expiry Intelligence:** Rather than assuming all near-expiry stock (e.g., $\le 60$ days) will be wasted, we compute `expected_consumption_before_expiry = forecast_daily_demand * days_until_expiry` and identify only the **excess above expected local consumption** as `at_risk_wastage_qty` and `redistributable_qty`.

### 2.4 Smart Redistribution Optimisation
- **Observed:** `phc-replenishment-engine` checks nearby PHCs within a radius where `qty > 2 * ROP` and ranks donors by Haversine/OSRM distance. However, it does not enforce batch-level expiry feasibility against transit time or donor safety stock at the batch-allocated level.
- **MEDIPULSE AI Approach:** A transparent constraint-based optimization engine that:
  1. Computes each facility's **maximum safe transferable quantity**: $\max(0, \text{usable\_stock} - \text{reserved\_stock} - \text{safety\_stock} - (\text{forecast\_demand} \times \text{review\_horizon}))$, guaranteeing a donor never drops below its safety stock.
  2. Matches recipient deficits against donor batches using **FEFO + expiry feasibility** (`days_until_expiry > transit_days + min_shelf_life_buffer`).
  3. Scores feasible `(donor, recipient, batch)` pairs by urgency of recipient stockout, near-expiry rescue value (preventing wastage), and lower transport time/distance.
  4. Persists proposals as `PROPOSED` in `stock_transfers` / `transfer_items`, requiring explicit approval and atomic execution (`APPROVED -> IN_TRANSIT -> COMPLETED`) rather than mutating stock on proposal creation.

### 2.5 Procurement Planning
- **Observed:** `stockalert` generates draft POs grouped by supplier for items below reorder level. `pharma-inventory-optimization` models PO lead time and open in-transit POs.
- **MEDIPULSE AI Approach:** Net procurement requirement accounts for:
  $$\text{Net Requirement} = \max\Big(0,\; \text{Target Stock} - (\text{Usable Stock} + \text{Open POs} + \text{Pending Incoming Transfers} + \text{Feasible Redistribution})\Big)$$
  avoiding redundant purchases whenever safe inter-facility redistribution can cover the gap.

### 2.6 Audit Trails, Security & Multi-Tenancy
- **Observed:** `pharma-batch-tracker` enforces database-level integrity via triggers and `SELECT ... FOR UPDATE`. `stockalert` records every movement in `StockMovement` with user ID and reason. None of the five repos implement Supabase PostgreSQL with Row Level Security (RLS) across multiple healthcare facilities.
- **MEDIPULSE AI Approach:** Full **Supabase PostgreSQL** schema with 13 normalized tables, atomic PostgreSQL RPC functions (`execute_stock_transfer`, `adjust_facility_inventory`) using `SELECT ... FOR UPDATE` row locking, immutable `inventory_movements` and `audit_logs`, and strict RLS policies scoped by user role (`regional_coordinator`, `facility_manager`, `supply_admin`) and `facility_id`.

---

## 3. Licence & Originality Statement

All five repositories were studied solely for architectural, algorithmic, and domain-modeling reference. **MEDIPULSE AI** is an original codebase written from scratch with a unified FastAPI + Supabase + React/TypeScript architecture tailored to last-mile multi-facility healthcare supply-chain intelligence.
