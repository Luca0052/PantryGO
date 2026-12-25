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

  it('should_repair_ocr_lookalikes_and_restore_12_column_truncated_779_ean13', () => {
    // 12-column Argentine POS truncated 779 codes -> 13-digit EAN-13 with computed GS1 check digit
    expect(normalizeReceiptBarcode('779460000323')).toBe('7794600003235');
    expect(normalizeReceiptBarcode('T79698900071')).toBe('7796989000713');
    expect(normalizeReceiptBarcode('T79392201020')).toBe('7793922010204');
    expect(isValidGs1Checksum('7794600003235')).toBe(true);
    expect(isValidGs1Checksum('7796989000713')).toBe(true);
    expect(isValidGs1Checksum('7793922010204')).toBe(true);
    expect(isGlobalRetailGs1Barcode('T79698900071')).toBe(true);

    // 13-digit barcode with corrupted check digit must still be rejected
    expect(normalizeReceiptBarcode('7791231103175')).toBeNull();
  });

  it('should_canonicalize_14_digit_zero_padded_gtin14_to_13_digit_ean13_while_rejecting_scale_codes', () => {
    // Arrange & Act: Coto prints 14-digit zero-padded EAN-13 (0 + EAN-13)
    const celusal = normalizeReceiptBarcode('07790072001014');
    const nissin = normalizeReceiptBarcode('07891079012215');
    const scaleCode = normalizeReceiptBarcode('02517414010856');
    const internalPlu = normalizeReceiptBarcode('0000042317');

    // Assert
    expect(celusal).toBe('7790072001014');
    expect(nissin).toBe('7891079012215');
    expect(isGlobalRetailGs1Barcode('07790072001014')).toBe(true);
    expect(isGlobalRetailGs1Barcode('07891079012215')).toBe(true);
    expect(scaleCode).toBeNull();
    expect(internalPlu).toBeNull();
  });
});
