# Algorithmic Specifications — MEDIPULSE AI

## 1. Demand Forecasting & Stockout Prediction (`app/engines/forecasting.py`)

- **Forecast Daily Demand ($\hat{d}$):** Blend of Simple Exponential Smoothing ($\alpha = 0.30$) over full available history ($60\%$) and recent 14-day mean ($40\%$).
- **Demand Variability:** Standard deviation $\sigma_d$ over trailing 30 days and Coefficient of Variation $CV = \sigma_d / \hat{d}$.
- **Effective Safety Stock ($SS$):** $\max(\text{configured\_safety\_stock},\; \lceil 1.65 \cdot \sigma_d \cdot \sqrt{LT} \rceil)$.
- **Reorder Point ($ROP$):** $(\hat{d} \times LT) + SS$.
- **Days of Stock:** $\text{Usable Stock} / \hat{d}$ (returns `None` safely when $\hat{d} = 0$).

## 2. Contextual FEFO Expiry Intelligence (`app/engines/expiry.py`)

- Active batches for each `(facility, medicine)` are sorted strictly by `expiry_date ASC` (FEFO).
- Expected local consumption before expiry is allocated sequentially starting from the soonest-expiring batch:
  $$\text{Expected Consumption}_i = \min\Big(\text{Usable}_i,\; \max(0,\; \hat{d} \cdot \text{DaysUntilExpiry}_i - \text{PriorConsumed})\Big)$$
- **Potential Wastage:** $\lfloor \text{Usable}_i - \text{Expected Consumption}_i \rfloor$.
- **Redistributable Units:** Potential wastage units where `DaysUntilExpiry > 14`.

## 3. Smart Redistribution Optimization (`app/engines/redistribution.py`)

- **Donor Safe Surplus:** $\max(0,\; \text{Usable} - (\text{SafetyStock} + \lceil 7 \cdot \hat{d} \rceil))$, guaranteeing no donor ever falls below its safety stock.
- **Batch Feasibility:** Batch `days_until_expiry > ceil(transit_hours / 24) + 14`.
- **Scoring:** `urgency_weight (100 CRITICAL / 60 HIGH) + expiry_rescue_bonus (35 if <= 90d) - distance_penalty`.

## 4. Intelligent Procurement (`app/engines/procurement.py`)

- **Target Stock:** $ROP + (\hat{d} \times 30)$.
- **Net Requirement:** $\max(0,\; \text{Target} - (\text{Usable} + \text{OpenPO} + \text{PendingTransferIn} + \text{FeasibleRedistribution}))$.
