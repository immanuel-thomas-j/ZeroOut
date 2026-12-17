"""Facility CSV/XLSX inventory & consumption importer with validation and provenance."""

import base64
import csv
from datetime import date, datetime
import io
from typing import Any, Dict, List, Optional, Set, Tuple
import xml.etree.ElementTree as ET
import zipfile

from app.engines.nlem_catalogue import match_nlem_reference

REQUIRED_CANONICAL_FIELDS = ("medicine", "batch_number", "quantity", "expiry_date")

COLUMN_ALIASES: Dict[str, Tuple[str, ...]] = {
    "medicine": ("medicine", "medicine_name", "drug", "drug_name", "item", "sku", "sku_code", "product"),
    "batch_number": ("batch_number", "batch", "batch_no", "lot", "lot_number"),
    "quantity": ("quantity", "qty", "available_quantity", "stock", "quantity_on_hand"),
    "expiry_date": ("expiry_date", "expiry", "exp_date", "expiration_date"),
    "manufactured_date": ("manufactured_date", "mfg_date", "manufacture_date"),
    "unit_of_measure": ("unit_of_measure", "unit", "uom"),
    "daily_consumption": ("daily_consumption", "consumption", "avg_daily_usage", "usage_per_day"),
    "supplier_name": ("supplier_name", "supplier", "vendor"),
}


def _parse_date_flexible(raw: str) -> Optional[date]:
    val = (raw or "").strip()
    if not val:
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(val, fmt).date()
        except ValueError:
            continue
    return None


def parse_tabular_file(
    filename: str,
    file_content_base64: str,
) -> Tuple[str, List[str], List[Dict[str, str]]]:
    """Decode CSV or XLSX base64 payload into (format, headers, row_dicts)."""
    lower = filename.lower().strip()
    try:
        raw_bytes = base64.b64decode(file_content_base64, validate=True)
    except Exception as exc:
        raise ValueError("Invalid base64 file payload.") from exc

    if not raw_bytes:
        raise ValueError("Uploaded file is empty.")

    if lower.endswith(".csv"):
        try:
            text = raw_bytes.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValueError("CSV file must be UTF-8 encoded.") from exc
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            raise ValueError("CSV file has no header row.")
        headers = [h.strip() for h in reader.fieldnames if h and h.strip()]
        rows: List[Dict[str, str]] = []
        for r in reader:
            cleaned = {str(k).strip(): str(v or "").strip() for k, v in r.items() if k is not None}
            if any(cleaned.values()):
                rows.append(cleaned)
        return "csv", headers, rows

    if lower.endswith(".xlsx"):
        return "xlsx", *_parse_xlsx_bytes(raw_bytes)

    raise ValueError("Unsupported file format. Only .csv and .xlsx files are accepted.")


def _parse_xlsx_bytes(raw_bytes: bytes) -> Tuple[List[str], List[Dict[str, str]]]:
    """Minimal stdlib XLSX parser (reads sharedStrings + first worksheet)."""
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw_bytes))
    except zipfile.BadZipFile as exc:
        raise ValueError("Invalid or corrupted XLSX file.") from exc

    with zf:
        shared_strings: List[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    texts = [t.text or "" for t in si.iter() if t.tag.endswith("}t") or t.tag == "t"]
                    shared_strings.append("".join(texts))

        sheet_names = sorted(
            n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        if not sheet_names:
            raise ValueError("XLSX workbook contains no worksheets.")

        ws_root = ET.fromstring(zf.read(sheet_names[0]))
        grid: List[List[str]] = []
        for row_el in ws_root.iter():
            if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                continue
            row_vals: List[str] = []
            for cell in row_el:
                if not (cell.tag.endswith("}c") or cell.tag == "c"):
                    continue
                ctype = cell.attrib.get("t", "")
                val_text = ""
                for child in cell:
                    if child.tag.endswith("}v") or child.tag == "v":
                        raw_v = child.text or ""
                        if ctype == "s" and raw_v.isdigit():
                            idx = int(raw_v)
                            val_text = shared_strings[idx] if idx < len(shared_strings) else ""
                        else:
                            val_text = raw_v
                    elif child.tag.endswith("}is") or child.tag == "is":
                        val_text = "".join(
                            t.text or "" for t in child.iter() if t.tag.endswith("}t") or t.tag == "t"
                        )
                row_vals.append(val_text.strip())
            if any(row_vals):
                grid.append(row_vals)

        if not grid:
            raise ValueError("XLSX worksheet is empty.")
        headers = [h for h in grid[0] if h]
        rows: List[Dict[str, str]] = []
        for r in grid[1:]:
            row_dict = {headers[i]: (r[i] if i < len(r) else "") for i in range(len(headers))}
            if any(row_dict.values()):
                rows.append(row_dict)
        return headers, rows


def infer_column_mapping(headers: List[str]) -> Dict[str, str]:
    """Map uploaded column headers to canonical ZeroOut importer fields."""
    lower_map = {h.lower().strip(): h for h in headers}
    mapping: Dict[str, str] = {}
    for canonical, aliases in COLUMN_ALIASES.items():
        for alias in aliases:
            if alias in lower_map:
                mapping[canonical] = lower_map[alias]
                break
    return mapping


def preview_inventory_import(
    filename: str,
    file_content_base64: str,
    facility_id: str,
    medicines_by_id: Dict[str, Dict[str, Any]],
    existing_batches: List[Dict[str, Any]],
    column_mapping: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """Parse, map, validate, and detect duplicates without mutating the database."""
    file_format, headers, raw_rows = parse_tabular_file(filename, file_content_base64)
    auto_mapping = infer_column_mapping(headers)
    effective_mapping = {**auto_mapping, **(column_mapping or {})}

    missing_cols = [c for c in REQUIRED_CANONICAL_FIELDS if not effective_mapping.get(c)]
    if missing_cols:
        raise ValueError(f"Missing required column mappings: {', '.join(missing_cols)}")

    # Build lookup indexes for medicines
    med_by_sku = {str(m.get("sku_code", "")).strip().lower(): m for m in medicines_by_id.values()}
    med_by_name = {str(m.get("name", "")).strip().lower(): m for m in medicines_by_id.values()}
    med_by_generic = {str(m.get("generic_name", "")).strip().lower(): m for m in medicines_by_id.values()}

    existing_keys: Set[Tuple[str, str]] = {
        (str(b["medicine_id"]), str(b["batch_number"]).strip().lower())
        for b in existing_batches
        if str(b.get("facility_id")) == facility_id
    }
    seen_in_file: Set[Tuple[str, str]] = set()

    valid_rows: List[Dict[str, Any]] = []
    invalid_rows: List[Dict[str, Any]] = []
    duplicate_count = 0

    for idx, raw in enumerate(raw_rows, start=2):
        errors: List[str] = []

        med_raw = raw.get(effective_mapping["medicine"], "").strip()
        batch_no = raw.get(effective_mapping["batch_number"], "").strip()
        qty_raw = raw.get(effective_mapping["quantity"], "").strip()
        exp_raw = raw.get(effective_mapping["expiry_date"], "").strip()
        mfg_raw = raw.get(effective_mapping.get("manufactured_date", ""), "").strip()
        unit_raw = raw.get(effective_mapping.get("unit_of_measure", ""), "").strip()
        cons_raw = raw.get(effective_mapping.get("daily_consumption", ""), "").strip()
        sup_raw = raw.get(effective_mapping.get("supplier_name", ""), "").strip()

        med_key = med_raw.lower()
        matched_med = (
            med_by_sku.get(med_key)
            or med_by_name.get(med_key)
            or med_by_generic.get(med_key)
        )
        if not matched_med:
            # Fallback partial generic match
            for m in medicines_by_id.values():
                if med_key and (
                    med_key in str(m.get("name", "")).lower()
                    or med_key in str(m.get("generic_name", "")).lower()
                ):
                    matched_med = m
                    break

        if not matched_med:
            errors.append(f"Medicine '{med_raw}' does not match any catalogued SKU or generic name.")

        if not batch_no:
            errors.append("Batch number is required.")

        qty_val = 0
        try:
            qty_val = int(float(qty_raw))
            if qty_val <= 0:
                errors.append("Quantity must be greater than 0.")
        except (TypeError, ValueError):
            errors.append(f"Invalid quantity '{qty_raw}'.")

        exp_date = _parse_date_flexible(exp_raw)
        if not exp_date:
            errors.append(f"Invalid expiry date '{exp_raw}' (expected YYYY-MM-DD or DD/MM/YYYY).")

        mfg_date = _parse_date_flexible(mfg_raw) if mfg_raw else None
        if mfg_raw and not mfg_date:
            errors.append(f"Invalid manufactured date '{mfg_raw}'.")
        if exp_date and mfg_date and exp_date <= mfg_date:
            errors.append("Expiry date must be after manufactured date.")

        daily_cons: Optional[float] = None
        if cons_raw:
            try:
                daily_cons = float(cons_raw)
                if daily_cons < 0:
                    errors.append("Daily consumption cannot be negative.")
            except ValueError:
                errors.append(f"Invalid daily consumption '{cons_raw}'.")

        is_duplicate = False
        if matched_med and batch_no:
            dup_key = (str(matched_med["id"]), batch_no.lower())
            if dup_key in seen_in_file:
                is_duplicate = True
                duplicate_count += 1
                errors.append(f"Duplicate batch '{batch_no}' in uploaded file.")
            elif dup_key in existing_keys:
                is_duplicate = True
                duplicate_count += 1
                errors.append(f"Batch '{batch_no}' already exists at this facility.")
            seen_in_file.add(dup_key)

        if errors:
            invalid_rows.append(
                {
                    "row_number": idx,
                    "raw": raw,
                    "is_duplicate": is_duplicate,
                    "errors": errors,
                }
            )
            continue

        nlem_match = match_nlem_reference(matched_med["generic_name"])
        valid_rows.append(
            {
                "row_number": idx,
                "medicine_id": str(matched_med["id"]),
                "medicine_name": matched_med["name"],
                "sku_code": matched_med["sku_code"],
                "batch_number": batch_no,
                "quantity": qty_val,
                "unit_of_measure": unit_raw or matched_med.get("unit_of_measure", "units"),
                "manufactured_date": mfg_date.isoformat() if mfg_date else None,
                "expiry_date": exp_date.isoformat(),
                "daily_consumption": daily_cons,
                "supplier_name": sup_raw or None,
                "nlem_code": nlem_match["nlem_code"] if nlem_match else None,
                "data_provenance": "facility_imported",
            }
        )

    return {
        "filename": filename,
        "file_format": file_format,
        "headers": headers,
        "mapping": effective_mapping,
        "total_rows": len(raw_rows),
        "valid_count": len(valid_rows),
        "invalid_count": len(invalid_rows),
        "duplicate_count": duplicate_count,
        "valid_rows": valid_rows,
        "invalid_rows": invalid_rows,
    }
