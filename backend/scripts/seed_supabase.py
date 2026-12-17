"""
ZeroOut — Reproducible Synthetic Dataset Seeder for Supabase
==================================================================
Seeds:
- 4 simulated healthcare facilities (with explicit simulated coordinates)
- 4 medical suppliers with varied lead times
- 20 essential medicines (WHO/NLEM inspired)
- Multi-batch inventory with surplus, critical shortage, and near-expiry scenarios
- 180 days (6 months) of historical consumption records
- Sample purchase orders, stock transfers, alerts, and 3 persona demo accounts

Usage:
    python scripts/seed_supabase.py
"""

from datetime import date, datetime, timedelta, timezone
import math
import os
import random
import sys
from uuid import uuid4

from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

SEED = 42
random.seed(SEED)

FACILITIES = [
    {
        "code": "FAC-DEPOT-01",
        "name": "Central Regional Medical Depot (Simulated)",
        "facility_type": "REGIONAL_DEPOT",
        "region": "South Region",
        "district": "Bengaluru Urban",
        "address": "Plot 14, Industrial Health Park",
        "latitude": 12.9716,
        "longitude": 77.5946,
        "is_simulated_coords": True,
        "capacity_units": 120000,
        "contact_phone": "+91-80-5550-0101",
    },
    {
        "code": "FAC-DH-02",
        "name": "North District General Hospital (Simulated)",
        "facility_type": "DISTRICT_HOSPITAL",
        "region": "South Region",
        "district": "Chikkaballapur",
        "address": "Hospital Road, Sector 2",
        "latitude": 13.4355,
        "longitude": 77.7315,
        "is_simulated_coords": True,
        "capacity_units": 65000,
        "contact_phone": "+91-80-5550-0102",
    },
    {
        "code": "FAC-CHC-03",
        "name": "Kolar Community Health Centre (Simulated)",
        "facility_type": "CHC",
        "region": "South Region",
        "district": "Kolar",
        "address": "Main Bazaar Road",
        "latitude": 13.1362,
        "longitude": 78.1291,
        "is_simulated_coords": True,
        "capacity_units": 30000,
        "contact_phone": "+91-80-5550-0103",
    },
    {
        "code": "FAC-PHC-04",
        "name": "Ramanagara Rural PHC (Simulated)",
        "facility_type": "PHC",
        "region": "South Region",
        "district": "Ramanagara",
        "address": "Village Panchayat Campus",
        "latitude": 12.7209,
        "longitude": 77.2799,
        "is_simulated_coords": True,
        "capacity_units": 15000,
        "contact_phone": "+91-80-5550-0104",
    },
]

SUPPLIERS = [
    {"code": "SUP-01", "name": "Apex BioPharma Logistics", "lead_time_days": 4, "lead_time_std_days": 1.0, "reliability_score": 0.97, "region": "South Region", "email": "orders@apexbio.example"},
    {"code": "SUP-02", "name": "JanAushadhi Regional Distributors", "lead_time_days": 7, "lead_time_std_days": 1.8, "reliability_score": 0.93, "region": "South Region", "email": "dispatch@janaushadhi.example"},
    {"code": "SUP-03", "name": "ColdChain VaxCare India", "lead_time_days": 5, "lead_time_std_days": 1.2, "reliability_score": 0.96, "region": "National", "email": "coldchain@vaxcare.example"},
    {"code": "SUP-04", "name": "MedCore Essential Formulations", "lead_time_days": 12, "lead_time_std_days": 3.0, "reliability_score": 0.88, "region": "West Region", "email": "supply@medcore.example"},
]

MEDICINES = [
    ("MED-001", "Amoxicillin 500mg", "Amoxicillin", "Antibiotics", "Capsule", "500mg", "capsules", False, 730, 4.80, 0),
    ("MED-002", "Oral Rehydration Salts (ORS)", "Sodium Chloride + Glucose", "Gastrointestinal", "Powder Sachet", "20.5g", "sachets", False, 1095, 5.50, 1),
    ("MED-003", "Paracetamol 500mg", "Paracetamol (Acetaminophen)", "Analgesics", "Tablet", "500mg", "tablets", False, 1095, 1.20, 1),
    ("MED-004", "Azithromycin 500mg", "Azithromycin", "Antibiotics", "Tablet", "500mg", "tablets", False, 730, 14.50, 0),
    ("MED-005", "Insulin Glargine 100IU/mL", "Insulin Glargine", "Endocrinology", "Vial", "10mL", "vials", True, 540, 650.00, 2),
    ("MED-006", "Oxytocin 10 IU/mL", "Oxytocin", "Maternal Health", "Ampoule", "1mL", "ampoules", True, 365, 35.00, 2),
    ("MED-007", "Ceftriaxone 1g IV", "Ceftriaxone", "Antibiotics", "Injection Vial", "1g", "vials", False, 730, 58.00, 0),
    ("MED-008", "Metformin 500mg", "Metformin HCl", "Chronic Care", "Tablet", "500mg", "tablets", False, 1095, 2.10, 1),
    ("MED-009", "Amlodipine 5mg", "Amlodipine Besylate", "Cardiovascular", "Tablet", "5mg", "tablets", False, 1095, 2.40, 1),
    ("MED-010", "Salbutamol Inhaler 100mcg", "Salbutamol", "Respiratory", "MDI Inhaler", "200 doses", "inhalers", False, 730, 145.00, 3),
    ("MED-011", "Ringer Lactate 500mL", "Compound Sodium Lactate", "IV Fluids", "IV Bag", "500mL", "bags", False, 730, 48.00, 1),
    ("MED-012", "Zinc Sulfate 20mg", "Zinc Sulfate", "Pediatric", "Dispersible Tablet", "20mg", "tablets", False, 730, 1.80, 1),
    ("MED-013", "Artemether-Lumefantrine", "Artemether + Lumefantrine", "Antimalarial", "Tablet", "20/120mg", "tablets", False, 730, 28.00, 3),
    ("MED-014", "Tetanus Toxoid Vaccine", "Tetanus Toxoid", "Vaccines", "Vial", "5mL", "vials", True, 540, 42.00, 2),
    ("MED-015", "Omeprazole 20mg", "Omeprazole", "Gastrointestinal", "Capsule", "20mg", "capsules", False, 730, 3.20, 1),
    ("MED-016", "Ciprofloxacin 500mg", "Ciprofloxacin", "Antibiotics", "Tablet", "500mg", "tablets", False, 730, 5.40, 0),
    ("MED-017", "Iron + Folic Acid", "Ferrous Sulfate + Folic Acid", "Maternal Health", "Tablet", "100/0.5mg", "tablets", False, 730, 1.10, 1),
    ("MED-018", "Adrenaline 1mg/mL", "Epinephrine", "Emergency", "Ampoule", "1mL", "ampoules", False, 540, 28.00, 0),
    ("MED-019", "Dexamethasone 4mg/mL", "Dexamethasone", "Emergency", "Vial", "2mL", "vials", False, 730, 22.00, 3),
    ("MED-020", "Snake Venom Antiserum (Rare)", "Polyvalent Antivenom", "Emergency", "Lyophilized Vial", "10mL", "vials", True, 730, 1850.00, 2),
    ("MED-021", "Cefixime 200mg", "Cefixime", "Antibiotics", "Tablet", "200mg", "tablets", False, 730, 9.50, 1),
    ("MED-022", "Amoxicillin + Clavulanate 625mg", "Amoxicillin + Clavulanic Acid", "Antibiotics", "Tablet", "500/125mg", "tablets", False, 730, 18.00, 0),
    ("MED-023", "Doxycycline 100mg", "Doxycycline", "Antibiotics", "Capsule", "100mg", "capsules", False, 730, 3.60, 1),
    ("MED-024", "Albendazole 400mg", "Albendazole", "Anthelmintics", "Tablet", "400mg", "tablets", False, 1095, 3.00, 1),
    ("MED-025", "Pantoprazole 40mg", "Pantoprazole", "Gastrointestinal", "Tablet", "40mg", "tablets", False, 730, 4.20, 1),
    ("MED-026", "Ondansetron 4mg", "Ondansetron", "Gastrointestinal", "Tablet", "4mg", "tablets", False, 730, 3.80, 3),
    ("MED-027", "Cetirizine 10mg", "Cetirizine", "Antiallergics", "Tablet", "10mg", "tablets", False, 1095, 1.50, 1),
    ("MED-028", "Losartan 50mg", "Losartan Potassium", "Cardiovascular", "Tablet", "50mg", "tablets", False, 1095, 3.90, 1),
    ("MED-029", "Atorvastatin 10mg", "Atorvastatin", "Cardiovascular", "Tablet", "10mg", "tablets", False, 1095, 4.50, 1),
    ("MED-030", "Glimepiride 2mg", "Glimepiride", "Chronic Care", "Tablet", "2mg", "tablets", False, 1095, 3.40, 1),
    ("MED-031", "Tranexamic Acid 500mg", "Tranexamic Acid", "Maternal Health", "Tablet", "500mg", "tablets", False, 730, 16.50, 3),
    ("MED-032", "Magnesium Sulfate 50%", "Magnesium Sulfate", "Maternal Health", "Ampoule", "2mL", "ampoules", False, 730, 24.00, 0),
    ("MED-033", "Normal Saline 0.9% 500mL", "Sodium Chloride 0.9%", "IV Fluids", "IV Bag", "500mL", "bags", False, 730, 42.00, 1),
    ("MED-034", "Rabies Vaccine (PVRV)", "Purified Vero Cell Rabies Vaccine", "Vaccines", "Vial", "0.5mL", "vials", True, 540, 340.00, 2),
    ("MED-035", "Hepatitis B Vaccine", "Hepatitis B Surface Antigen", "Vaccines", "Vial", "1mL", "vials", True, 540, 125.00, 2),
    ("MED-036", "Chloroquine Phosphate 250mg", "Chloroquine", "Antimalarial", "Tablet", "250mg", "tablets", False, 1095, 2.80, 1),
]


def main() -> None:
    url = os.getenv("SUPABASE_URL", "")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key or "your-project-ref" in url:
        print("ERROR: Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env before seeding.")
        sys.exit(1)

    client = create_client(url, key)
    today = date.today()

    print("1. Seeding suppliers...")
    sup_rows = []
    for s in SUPPLIERS:
        sup_rows.append({"id": str(uuid4()), **s})
    client.table("suppliers").upsert(sup_rows, on_conflict="code").execute()
    suppliers_db = client.table("suppliers").select("*").execute().data
    sup_by_code = {s["code"]: s for s in suppliers_db}

    print("2. Seeding facilities...")
    fac_rows = [{"id": str(uuid4()), **f} for f in FACILITIES]
    client.table("facilities").upsert(fac_rows, on_conflict="code").execute()
    facilities_db = client.table("facilities").select("*").execute().data
    fac_by_code = {f["code"]: f for f in facilities_db}

    print("3. Seeding medicines...")
    med_rows = []
    for sku, name, gen, cat, form, strength, uom, cold, shelf, cost, sup_idx in MEDICINES:
        sup_id = sup_by_code[SUPPLIERS[sup_idx]["code"]]["id"]
        med_rows.append(
            {
                "id": str(uuid4()),
                "sku_code": sku,
                "name": name,
                "generic_name": gen,
                "category": cat,
                "dosage_form": form,
                "strength": strength,
                "unit_of_measure": uom,
                "is_essential": True,
                "requires_cold_chain": cold,
                "shelf_life_days": shelf,
                "unit_cost_usd": cost,
                "default_supplier_id": sup_id,
            }
        )
    client.table("medicines").upsert(med_rows, on_conflict="sku_code").execute()
    medicines_db = client.table("medicines").select("*").execute().data
    med_by_sku = {m["sku_code"]: m for m in medicines_db}

    print("4. Seeding batches, inventory policies, and 180 days of consumption...")
    batch_rows = []
    inv_policy_rows = []
    consumption_rows = []

    fac_codes = ["FAC-DEPOT-01", "FAC-DH-02", "FAC-CHC-03", "FAC-PHC-04"]
    demand_scale = {"FAC-DEPOT-01": 1.2, "FAC-DH-02": 1.6, "FAC-CHC-03": 0.9, "FAC-PHC-04": 0.6}

    for fcode in fac_codes:
        fac = fac_by_code[fcode]
        for idx, m_tuple in enumerate(MEDICINES):
            sku = m_tuple[0]
            med = med_by_sku[sku]
            base_daily = 0.0 if sku == "MED-020" else round(random.uniform(8.0, 28.0) * demand_scale[fcode], 1)

            # Create deliberate shortage & surplus scenarios for clear demo
            is_shortage = (fcode in ("FAC-PHC-04", "FAC-CHC-03") and idx in (0, 1, 4, 6, 10))
            is_surplus = (fcode == "FAC-DEPOT-01") or (fcode == "FAC-DH-02" and idx in (0, 1, 6, 10))
            is_near_expiry = (fcode == "FAC-DH-02" and idx in (2, 3, 7))

            safety_stock = 30 if sku == "MED-020" else int(max(40, round(base_daily * 5)))
            reorder_point = int(safety_stock + round(base_daily * 7))

            inv_policy_rows.append(
                {
                    "facility_id": fac["id"],
                    "medicine_id": med["id"],
                    "safety_stock": safety_stock,
                    "reorder_point": reorder_point,
                    "max_stock_level": max(500, reorder_point * 3),
                    "avg_daily_consumption": base_daily,
                    "last_forecast_at": datetime.now(timezone.utc).isoformat(),
                }
            )

            # Batch 1
            if is_shortage:
                qty1 = max(5, int(base_daily * random.uniform(1.2, 2.5)))
                exp1 = today + timedelta(days=random.randint(90, 240))
            elif is_near_expiry:
                qty1 = int(base_daily * 45)
                exp1 = today + timedelta(days=random.randint(22, 38))
            elif is_surplus:
                qty1 = int(max(400, base_daily * 55))
                exp1 = today + timedelta(days=random.randint(65, 180))
            else:
                qty1 = int(max(120, base_daily * 22))
                exp1 = today + timedelta(days=random.randint(120, 360))

            batch_rows.append(
                {
                    "facility_id": fac["id"],
                    "medicine_id": med["id"],
                    "supplier_id": med["default_supplier_id"],
                    "batch_number": f"{sku}-{fcode[-2:]}-A",
                    "manufactured_date": (today - timedelta(days=180)).isoformat(),
                    "expiry_date": exp1.isoformat(),
                    "initial_quantity": qty1,
                    "quantity_on_hand": qty1,
                    "reserved_quantity": min(qty1, 10) if qty1 > 20 else 0,
                    "unit_cost_usd": med["unit_cost_usd"],
                    "status": "ACTIVE",
                }
            )

            # Batch 2 for multi-batch FEFO visibility on non-shortage items
            if not is_shortage and sku != "MED-020":
                qty2 = int(max(100, base_daily * 18))
                batch_rows.append(
                    {
                        "facility_id": fac["id"],
                        "medicine_id": med["id"],
                        "supplier_id": med["default_supplier_id"],
                        "batch_number": f"{sku}-{fcode[-2:]}-B",
                        "manufactured_date": (today - timedelta(days=60)).isoformat(),
                        "expiry_date": (today + timedelta(days=random.randint(280, 480))).isoformat(),
                        "initial_quantity": qty2,
                        "quantity_on_hand": qty2,
                        "reserved_quantity": 0,
                        "unit_cost_usd": med["unit_cost_usd"],
                        "status": "ACTIVE",
                    }
                )

            # 180 days of historical consumption (skip MED-020 to test zero-consumption edge case)
            if base_daily > 0:
                for d_back in range(180, 0, -1):
                    rec_date = today - timedelta(days=d_back)
                    weekday_factor = 0.55 if rec_date.weekday() == 6 else 1.0
                    seasonal = 1.0 + 0.2 * math.sin(2 * math.pi * d_back / 90.0)
                    noise = random.uniform(0.75, 1.25)
                    q = max(0, int(round(base_daily * weekday_factor * seasonal * noise)))
                    consumption_rows.append(
                        {
                            "facility_id": fac["id"],
                            "medicine_id": med["id"],
                            "record_date": rec_date.isoformat(),
                            "quantity_consumed": q,
                            "dispensed_patients": max(1, q // 4),
                            "is_simulated": True,
                        }
                    )

    client.table("medicine_batches").upsert(batch_rows, on_conflict="facility_id,medicine_id,batch_number").execute()
    client.table("inventory").upsert(inv_policy_rows, on_conflict="facility_id,medicine_id").execute()

    print(f"   Inserting {len(consumption_rows)} consumption records in chunks...")
    chunk_size = 1000
    for i in range(0, len(consumption_rows), chunk_size):
        client.table("consumption_records").insert(consumption_rows[i : i + chunk_size]).execute()

    print("5. Seeding sample alerts & purchase orders...")
    phc = fac_by_code["FAC-PHC-04"]
    amox = med_by_sku["MED-001"]
    ors = med_by_sku["MED-002"]
    client.table("alerts").insert(
        [
            {
                "facility_id": phc["id"],
                "medicine_id": amox["id"],
                "alert_type": "STOCKOUT_CRITICAL",
                "severity": "CRITICAL",
                "title": "Critical Stockout Risk: Amoxicillin 500mg",
                "message": "Ramanagara Rural PHC has < 3 days of cover remaining. Smart Redistribution from Central Regional Depot is recommended.",
            },
            {
                "facility_id": phc["id"],
                "medicine_id": ors["id"],
                "alert_type": "LOW_STOCK",
                "severity": "HIGH",
                "title": "Below Reorder Point: ORS Sachets",
                "message": "Stock fell below safety threshold. Evaluate inter-facility transfer before placing new PO.",
            },
        ]
    ).execute()

    client.table("purchase_orders").upsert(
        [
            {
                "po_number": "PO-2026-DEMO-01",
                "facility_id": fac_by_code["FAC-DH-02"]["id"],
                "supplier_id": amox["default_supplier_id"],
                "medicine_id": amox["id"],
                "quantity_ordered": 1200,
                "quantity_received": 0,
                "unit_cost_usd": amox["unit_cost_usd"],
                "status": "IN_TRANSIT",
                "order_date": (today - timedelta(days=2)).isoformat(),
                "expected_delivery_date": (today + timedelta(days=2)).isoformat(),
                "notes": "Scheduled regional replenishment (simulated)",
            }
        ],
        on_conflict="po_number",
    ).execute()

    print("6. Creating demo persona accounts (if not existing)...")
    demo_password = os.environ.get("SEED_DEMO_PASSWORD")
    if not demo_password:
        raise RuntimeError("SEED_DEMO_PASSWORD environment variable must be set to seed demo users.")
    demo_users = [
        ("coordinator@zeroout.demo", demo_password, "Dr. Ananya Rao", "regional_coordinator", None),
        ("manager@zeroout.demo", demo_password, "Rohan Kulkarni", "facility_manager", phc["id"]),
        ("admin@zeroout.demo", demo_password, "Priya Nair", "supply_admin", None),
    ]
    for email, pwd, name, role, fid in demo_users:
        try:
            meta = {"full_name": name, "role": role}
            if fid:
                meta["facility_id"] = fid
            res = client.auth.admin.create_user(
                {"email": email, "password": pwd, "email_confirm": True, "user_metadata": meta}
            )
            if res and res.user:
                client.table("profiles").upsert(
                    {
                        "id": res.user.id,
                        "email": email,
                        "full_name": name,
                        "role": role,
                        "facility_id": fid,
                        "is_active": True,
                    }
                ).execute()
                print(f"   Created demo user: {email} ({role})")
        except Exception as exc:
            print(f"   Demo user {email} skipped/exists: {exc}")

    print("DONE! ZeroOut synthetic dataset seeded successfully.")


if __name__ == "__main__":
    main()
