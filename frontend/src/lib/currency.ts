/** Format numeric amounts in Indian Rupees (INR) using the en-IN numbering system. */
export function formatINR(amount: number | null | undefined, maximumFractionDigits = 0): string {
  const safe = typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits,
  }).format(safe);
}
