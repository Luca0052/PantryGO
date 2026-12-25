const VALID_GS1_LENGTHS = new Set([8, 12, 13, 14]);
const GLOBAL_RETAIL_GS1_LENGTHS = new Set([8, 12, 13]);

export interface NormalizeReceiptBarcodeOptions {
  readonly isWeightItem?: boolean;
}

/**
 * Computes the standard GS1 modulo-10 check digit over payload digits
 * (excluding the check digit itself), alternating weights 3, 1, 3, 1 from right to left.
 */
export function computeGs1CheckDigit(payloadDigits: string): number {
  let sum = 0;
  let weight = 3;
  for (let i = payloadDigits.length - 1; i >= 0; i -= 1) {
    sum += Number(payloadDigits[i]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * Repairs classic OCR digit lookalikes (e.g. "T79698900071" -> "779698900071") on candidate
 * 8-to-14 char barcode tokens that already contain at least 7 actual digits.
 */
export function repairOcrBarcodeToken(rawCandidate: string | null | undefined): string | null {
  if (!rawCandidate) {
    return null;
  }

  const trimmed = rawCandidate.trim();
  if (trimmed.length < 8 || trimmed.length > 14 || !/^[0-9TIOolSBZ]+$/.test(trimmed)) {
    return null;
  }

  const actualDigits = (trimmed.match(/\d/g) ?? []).length;
  if (actualDigits < 7) {
    return null;
  }

  const repaired = trimmed
    .replace(/T/g, '7')
    .replace(/[Oo]/g, '0')
    .replace(/[Il]/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8')
    .replace(/Z/g, '2');

  return /^\d{8,14}$/.test(repaired) ? repaired : null;
}

/**
 * Validates the standard GS1 modulo-10 check digit for EAN-8, UPC-A (12),
 * EAN-13, and GTIN-14 barcodes.
 */
export function isValidGs1Checksum(digits: string): boolean {
  if (!/^\d+$/.test(digits) || !VALID_GS1_LENGTHS.has(digits.length) || /^0+$/.test(digits)) {
    return false;
  }

  const expectedCheckDigit = computeGs1CheckDigit(digits.slice(0, -1));
  return Number(digits[digits.length - 1]) === expectedCheckDigit;
}

/**
 * Normalizes and validates a candidate barcode extracted from an Argentine receipt.
 * Repairs OCR digit lookalikes, restores 12-column POS-truncated South American EAN-13 codes
 * (779/789), and rejects variable-weight weigh-scale barcodes (e.g. Coto "025...").
 */
export function normalizeReceiptBarcode(
  rawCandidate: string | null | undefined,
  options?: NormalizeReceiptBarcodeOptions,
): string | null {
  const repaired = repairOcrBarcodeToken(rawCandidate);
  if (!repaired) {
    return null;
  }

  // Reject all-zero or zero-padded internal PLUs and variable-weight "02..." scale labels
  if (/^0{4,}/.test(repaired) || (repaired.length >= 12 && repaired.startsWith('02'))) {
    return null;
  }

  // In-store restricted circulation codes (200-299) on weighed items encode dynamic weight/price
  if (options?.isWeightItem === true && repaired.length === 13 && repaired.startsWith('2')) {
    return null;
  }

  // Classic 12-column Argentine/Brazilian POS printers truncate the 13th EAN-13 check digit
  if (repaired.length === 12 && (repaired.startsWith('779') || repaired.startsWith('789'))) {
    return `${repaired}${computeGs1CheckDigit(repaired)}`;
  }

  if (!VALID_GS1_LENGTHS.has(repaired.length)) {
    return null;
  }

  if (!isValidGs1Checksum(repaired)) {
    return null;
  }

  // Canonicalize 14-digit zero-padded GTIN-14 (e.g. Coto "07790072001014") to 13-digit EAN-13
  if (repaired.length === 14 && repaired.startsWith('0')) {
    const ean13 = repaired.slice(1);
    if (options?.isWeightItem === true && ean13.startsWith('2')) {
      return null;
    }
    return isValidGs1Checksum(ean13) ? ean13 : repaired;
  }

  return repaired;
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
