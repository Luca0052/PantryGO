const VALID_GS1_LENGTHS = new Set([8, 12, 13, 14]);
const GLOBAL_RETAIL_GS1_LENGTHS = new Set([8, 12, 13]);

export interface NormalizeReceiptBarcodeOptions {
  readonly isWeightItem?: boolean;
}

/**
 * Validates the standard GS1 modulo-10 check digit for EAN-8, UPC-A (12),
 * EAN-13, and GTIN-14 barcodes.
 */
export function isValidGs1Checksum(digits: string): boolean {
  if (!/^\d+$/.test(digits) || !VALID_GS1_LENGTHS.has(digits.length) || /^0+$/.test(digits)) {
    return false;
  }

  let sum = 0;
  let weight = 3;
  for (let i = digits.length - 2; i >= 0; i -= 1) {
    sum += Number(digits[i]) * weight;
    weight = weight === 3 ? 1 : 3;
  }

  const expectedCheckDigit = (10 - (sum % 10)) % 10;
  return Number(digits[digits.length - 1]) === expectedCheckDigit;
}

/**
 * Normalizes and validates a candidate barcode extracted from an Argentine receipt.
 * Rejects variable-weight weigh-scale barcodes (e.g. Coto "025...") and invalid GS1 checksums.
 */
export function normalizeReceiptBarcode(
  rawCandidate: string | null | undefined,
  options?: NormalizeReceiptBarcodeOptions,
): string | null {
  if (!rawCandidate) {
    return null;
  }

  const trimmed = rawCandidate.trim();
  if (!/^\d+$/.test(trimmed) || !VALID_GS1_LENGTHS.has(trimmed.length)) {
    return null;
  }

  // Reject all-zero or zero-padded internal PLUs and variable-weight "02..." scale labels
  if (/^0{4,}/.test(trimmed) || (trimmed.length >= 12 && trimmed.startsWith('02'))) {
    return null;
  }

  // In-store restricted circulation codes (200-299) on weighed items encode dynamic weight/price
  if (options?.isWeightItem === true && trimmed.length === 13 && trimmed.startsWith('2')) {
    return null;
  }

  return isValidGs1Checksum(trimmed) ? trimmed : null;
}

/**
 * Returns true only for global retail GTIN/EAN codes eligible for external public catalog lookup
 * (excludes GS1 restricted-circulation / in-store prefixes 02x and 2xx).
 */
export function isGlobalRetailGs1Barcode(barcode: string): boolean {
  const normalized = normalizeReceiptBarcode(barcode);
  if (!normalized || !GLOBAL_RETAIL_GS1_LENGTHS.has(normalized.length)) {
    return false;
  }

  if (normalized.length === 13 && (normalized.startsWith('02') || normalized.startsWith('2'))) {
    return false;
  }

  return true;
}
