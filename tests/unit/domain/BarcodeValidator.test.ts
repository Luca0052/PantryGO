import {
  isGlobalRetailGs1Barcode,
  isValidGs1Checksum,
  normalizeReceiptBarcode,
} from '../../../src/domain/services/BarcodeValidator';

describe('BarcodeValidator', () => {
  it('should_validate_standard_gs1_checksums_and_reject_corrupted_digits', () => {
    expect(isValidGs1Checksum('7791231103174')).toBe(true);
    expect(isValidGs1Checksum('7790520009494')).toBe(true);
    expect(isValidGs1Checksum('2082004201414')).toBe(true);
    expect(isValidGs1Checksum('7790895000997')).toBe(true);

    // Corrupted check digit
    expect(isValidGs1Checksum('7791231103175')).toBe(false);
    // All zeros
    expect(isValidGs1Checksum('0000000000000')).toBe(false);
    // Invalid lengths
    expect(isValidGs1Checksum('123456')).toBe(false);
  });

  it('should_reject_variable_weight_butcher_barcodes_and_keep_fixed_skus', () => {
    // Retail Argentine EAN-13
    expect(normalizeReceiptBarcode('7791231103174')).toBe('7791231103174');
    // Easy in-store discrete SKU (valid GS1 check digit, non-weight)
    expect(normalizeReceiptBarcode('2082004201414')).toBe('2082004201414');
    // Same in-store 2xx code rejected when item is sold by weight
    expect(normalizeReceiptBarcode('2082004201414', { isWeightItem: true })).toBeNull();
    // Coto variable-weight scale barcode (02x prefix) always rejected
    expect(normalizeReceiptBarcode('0254231700651')).toBeNull();
    expect(normalizeReceiptBarcode('02517414010856')).toBeNull();
    // Zero-padded internal PLUs rejected
    expect(normalizeReceiptBarcode('0000042317')).toBeNull();
  });

  it('should_identify_global_retail_gs1_barcodes_eligible_for_open_food_facts', () => {
    expect(isGlobalRetailGs1Barcode('7791231103174')).toBe(true);
    expect(isGlobalRetailGs1Barcode('7790520009494')).toBe(true);
    // In-store restricted circulation prefixes (2xx and 02x) must skip Open Food Facts
    expect(isGlobalRetailGs1Barcode('2082004201414')).toBe(false);
    expect(isGlobalRetailGs1Barcode('0254231700651')).toBe(false);
  });
});
