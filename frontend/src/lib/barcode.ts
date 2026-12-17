export interface ParsedBarcode {
  raw: string;
  gtin: string | null;
  batchNumber: string | null;
  expiryDate: string | null;
  ean13Valid: boolean;
  skuHint: string | null;
}

export function validateEan13(code: string): boolean {
  const digits = code.replace(/\D/g, "");
  if (digits.length !== 13) return false;
  let total = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(digits[i]);
    total += i % 2 === 0 ? n : n * 3;
  }
  const check = (10 - (total % 10)) % 10;
  return check === Number(digits[12]);
}

export function parseGs1Barcode(raw: string): ParsedBarcode {
  const text = raw.trim();
  const gtinMatch = text.match(/\(01\)(\d{14})/);
  const expMatch = text.match(/\(17\)(\d{6})/);
  const lotMatch = text.match(/\(10\)([A-Za-z0-9\-_]+)/);

  let expiryDate: string | null = null;
  if (expMatch) {
    const yymmdd = expMatch[1];
    const year = 2000 + Number(yymmdd.slice(0, 2));
    const month = Number(yymmdd.slice(2, 4));
    const dayRaw = Number(yymmdd.slice(4, 6));
    const day = dayRaw === 0 ? 28 : dayRaw;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      expiryDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const digits = text.replace(/\D/g, "");
  const ean13Valid = digits.length === 13 ? validateEan13(digits) : false;

  // Map trailing GTIN digits 001..020 to MED-001..MED-020 when present
  let skuHint: string | null = null;
  if (gtinMatch) {
    const tail = Number(gtinMatch[1].slice(-3));
    if (tail >= 1 && tail <= 20) {
      skuHint = `MED-${String(tail).padStart(3, "0")}`;
    }
  }

  return {
    raw: text,
    gtin: gtinMatch ? gtinMatch[1] : null,
    batchNumber: lotMatch ? lotMatch[1] : null,
    expiryDate,
    ean13Valid,
    skuHint,
  };
}
