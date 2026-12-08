# System Architecture — MEDIPULSE AI

## 1. High-Level Architecture

```
React + TypeScript (Vite)  <-- Supabase JS (Auth + Realtime + RLS) -->  Supabase PostgreSQL
         |                                                                     ^
         | Bearer JWT                                                          | Service Role + RPCs
         v                                                                     |
FastAPI Intelligence Backend  -------------------------------------------------+
  - Forecasting Engine
  - FEFO Expiry Engine
  - Smart Redistribution Optimizer
  - Procurement Planner
  - What-If Simulator
  - Grounded AI Decision Assistant
```

## 2. Database Schema & Integrity (13 Tables)

Defined in `supabase/migrations/20261208000001_initial_schema.sql`:
1. `profiles` — User identity, persona role (`regional_coordinator`, `facility_manager`, `supply_admin`), optional `facility_id` scope.
2. `facilities` — Healthcare network nodes with coordinates (`is_simulated_coords`) and capacity.
3. `medicines` — Essential medicine catalog with cold-chain flag, shelf life, unit cost, and default supplier.
4. `suppliers` — Lead times, lead-time standard deviation, reliability scores.
5. `medicine_batches` — Batch-level stock (`quantity_on_hand`, `reserved_quantity`, `expiry_date`, `status`).
6. `inventory` — Facility-medicine policy (`safety_stock`, `reorder_point`, `max_stock_level`) and trigger-synced totals.
7. `consumption_records` — Historical daily consumption time-series.
8. `purchase_orders` — Supplier replenishment orders with lifecycle states.
9. `stock_transfers` — Inter-facility transfer headers (`PROPOSED -> APPROVED -> IN_TRANSIT -> COMPLETED`).
10. `transfer_items` — Batch-specific transfer line items.
11. `inventory_movements` — Immutable ledger of every stock delta (`RECEIPT`, `DISPENSE`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT_*`, `DISPOSAL`, `EXPIRY_WRITEOFF`).
12. `alerts` — Operational stockout & expiry alerts with Realtime publication.
13. `audit_logs` — Immutable security and workflow audit trail.

## 3. Atomic Concurrency & Row Level Security

- **PostgreSQL RPCs (`20261208000002_rpc_and_triggers.sql`):**
  - `adjust_batch_inventory()` locks the batch with `SELECT ... FOR UPDATE`, blocks negative or below-reserved updates, and writes `inventory_movements` + `audit_logs` in a single transaction.
  - `execute_stock_transfer()` locks the transfer and donor batches, enforces `usable_after >= safety_stock`, deducts donor stock, upserts destination batch, and logs both `TRANSFER_OUT` and `TRANSFER_IN`.
- **RLS (`20261208000003_rls_policies.sql`):**
  - `facility_manager` writes are strictly scoped to `facility_id = public.auth_facility_id()`.
  - `regional_coordinator` and `supply_admin` have cross-facility coordination and governance permissions.
