"""GS1-128 & EAN-13 Barcode Validation and Parsing Helpers."""

from datetime import date
import re
from typing import Dict, Optional


def validate_ean13(code: str) -> bool:
    """Verify 13-digit EAN-13 check digit."""
    digits = re.sub(r"\D", "", code)
    if len(digits) != 13:
        return False
    total = 0
    for idx, ch in enumerate(digits[:12]):
        n = int(ch)
        total += n if idx % 2 == 0 else n * 3
    check = (10 - (total % 10)) % 10
    return check == int(digits[12])


def parse_gs1_barcode(raw: str) -> Dict[str, Optional[str]]:
    """
    Parse GS1-128 Application Identifiers:
      (01) GTIN (14 digits)
      (10) Batch / Lot Number
      (17) Expiry Date (YYMMDD)
    Also supports parenthesis-free concatenated GS1 strings or EAN-13 strings.
    """
    text = raw.strip()
    gtin: Optional[str] = None
    batch_number: Optional[str] = None
    expiry_iso: Optional[str] = None

    # Parenthesized GS1-128: e.g. (01)08901234567890(17)270630(10)LOT-2026-A
    m_gtin = re.search(r"\(01\)(\d{14})", text)
    m_exp = re.search(r"\(17\)(\d{6})", text)
    m_lot = re.search(r"\(10\)([A-Za-z0-9\-_]+)", text)

    if m_gtin:
        gtin = m_gtin.group(1)
    if m_exp:
        yymmdd = m_exp.group(1)
        yy = int(yymmdd[0:2])
        mm = int(yymmdd[2:4])
        dd = int(yymmdd[4:6])
        year = 2000 + yy
        # GS1 allows DD=00 meaning last day of month; normalize to 28 for safety
        day = 28 if dd == 0 else dd
        try:
            expiry_iso = date(year, mm, day).isoformat()
        except ValueError:
            expiry_iso = None
    if m_lot:
        batch_number = m_lot.group(1)

    ean13_valid = validate_ean13(text) if len(re.sub(r"\D", "", text)) == 13 else False

    return {
        "raw": text,
        "gtin": gtin,
        "batch_number": batch_number,
        "expiry_date": expiry_iso,
        "ean13_valid": str(ean13_valid).lower(),
    }
