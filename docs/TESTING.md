# Testing Strategy & Verification — MEDIPULSE AI

## Backend Test Suite (`backend/tests/`)
Executed with `pytest`:
1. `test_forecasting.py`: Zero-consumption handling, missing history safety, SES/WMA demand forecast, ROP, Days of Stock, and projected series.
2. `test_expiry_fefo.py`: FEFO batch ordering, sequential consumption allocation before expiry, and contextual wastage vs redistributable units.
3. `test_redistribution.py`: Donor safety-stock invariant enforcement, exclusion of short-expiry batches, and priority scoring.
4. `test_procurement_and_sim.py`: Net procurement calculation with avoided purchases via redistribution, plus non-mutating What-If simulation verification.
5. `test_api_security.py`: Unauthenticated request rejection (`401`/`503`), cross-facility write prevention (`403` for `facility_manager`), and coordinator access.

## Frontend Test Suite (`frontend/src/test/`)
Executed with `vitest` and `@testing-library/react`:
1. `App.test.tsx`: RiskBadge rendering and LoginPage Supabase configuration prompt verification.
2. TypeScript typecheck & Vite production bundle (`npm run build`).
