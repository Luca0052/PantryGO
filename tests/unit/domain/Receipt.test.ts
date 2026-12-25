import {
  assertReceiptTransition,
  canTransitionReceiptStatus,
  doesReceiptItemNeedReview,
  formatReceiptStorageEntry,
  isCustomReceiptCrop,
  normalizeMeasurementUnit,
  parseReceiptStorageEntries,
  serializeReceiptStoragePaths,
  splitReceiptStoragePaths,
  validateConfirmedReceiptItems,
  validateReceiptFileUpload,
  validateReceiptImagesUpload,
} from '../../../src/domain/entities/Receipt';
import {
  InvalidStateTransitionError,
  ValidationError,
} from '../../../src/domain/errors/AppError';
import {
  MAX_RECEIPT_FILE_SIZE_BYTES,
  MAX_RECEIPT_IMAGES_PER_SCAN,
} from '../../../src/domain/constants/pantryConstants';

describe('Receipt domain rules', () => {
  it('should_accept_valid_jpeg_under_max_size', () => {
    // Arrange & Act & Assert
    expect(() => validateReceiptFileUpload('image/jpeg', 1024 * 500)).not.toThrow();
  });

  it('should_reject_unsupported_image_format', () => {
    // Arrange & Act & Assert
    expect(() => validateReceiptFileUpload('application/pdf', 1024)).toThrow(ValidationError);
  });

  it('should_reject_image_exceeding_max_file_size', () => {
    // Arrange & Act & Assert
    expect(() =>
      validateReceiptFileUpload('image/png', MAX_RECEIPT_FILE_SIZE_BYTES + 1),
    ).toThrow(ValidationError);
  });

  it('should_enforce_receipt_status_state_machine', () => {
    // Arrange & Act & Assert
    expect(canTransitionReceiptStatus('uploaded', 'processing')).toBe(true);
    expect(canTransitionReceiptStatus('uploaded', 'confirmed')).toBe(false);
    expect(() => assertReceiptTransition('confirmed', 'processing')).toThrow(
      InvalidStateTransitionError,
    );
  });

  it('should_flag_receipt_item_for_review_when_confidence_is_low_or_fields_missing', () => {
    // Arrange & Act & Assert
    expect(doesReceiptItemNeedReview('Leche', 1, 0.91)).toBe(false);
    expect(doesReceiptItemNeedReview('Tomate', 1, 0.65)).toBe(true);
    expect(doesReceiptItemNeedReview(null, 1, 0.95)).toBe(true);
    expect(doesReceiptItemNeedReview('Pan', null, 0.95)).toBe(true);
  });

  it('should_normalize_common_argentine_ticket_units', () => {
    // Arrange & Act & Assert
    expect(normalizeMeasurementUnit('lts')).toBe('L');
    expect(normalizeMeasurementUnit('gr')).toBe('g');
    expect(normalizeMeasurementUnit('paq')).toBe('paquete');
    expect(normalizeMeasurementUnit('desconocido')).toBeNull();
  });

  it('should_require_at_least_one_selected_item_upon_confirmation', () => {
    // Arrange
    const items = [
      {
        receiptItemId: 'ri-1',
        isSelected: false,
        name: 'Leche',
        quantity: 1,
        unit: 'L' as const,
        location: 'fridge' as const,
      },
    ];

    // Act & Assert
    expect(() => validateConfirmedReceiptItems(items)).toThrow(ValidationError);
  });

  it('should_validate_multi_photo_receipt_batches_and_enforce_limit', () => {
    // Arrange
    const validImage = {
      localUri: 'file:///tmp/part.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 200_000,
    };

    // Act & Assert
    expect(() => validateReceiptImagesUpload([])).toThrow(ValidationError);
    expect(() =>
      validateReceiptImagesUpload(
        Array.from({ length: MAX_RECEIPT_IMAGES_PER_SCAN + 1 }, () => validImage),
      ),
    ).toThrow(ValidationError);
    expect(() =>
      validateReceiptImagesUpload([
        validImage,
        {
          localUri: 'file:///tmp/bad.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 100_000,
        },
      ]),
    ).toThrow(ValidationError);
    expect(() =>
      validateReceiptImagesUpload([
        validImage,
        {
          localUri: 'file:///tmp/huge.jpg',
          mimeType: 'image/jpeg',
          fileSizeBytes: MAX_RECEIPT_FILE_SIZE_BYTES + 1,
        },
      ]),
    ).toThrow(ValidationError);
    expect(() =>
      validateReceiptImagesUpload(
        Array.from({ length: MAX_RECEIPT_IMAGES_PER_SCAN }, () => validImage),
      ),
    ).not.toThrow();
  });

  it('should_serialize_and_split_single_and_multi_photo_storage_paths_in_order', () => {
    // Arrange & Act
    const singleSerialized = serializeReceiptStoragePaths(['hh-1/rcpt-1.jpg']);
    const multiSerialized = serializeReceiptStoragePaths([
      'hh-1/rcpt-2-p1.jpg',
      'hh-1/rcpt-2-p2.jpg',
      'hh-1/rcpt-2-p3.jpg',
    ]);

    // Assert
    expect(singleSerialized).toBe('hh-1/rcpt-1.jpg');
    expect(splitReceiptStoragePaths(singleSerialized)).toEqual(['hh-1/rcpt-1.jpg']);
    expect(multiSerialized).toBe('hh-1/rcpt-2-p1.jpg\nhh-1/rcpt-2-p2.jpg\nhh-1/rcpt-2-p3.jpg');
    expect(splitReceiptStoragePaths(multiSerialized)).toEqual([
      'hh-1/rcpt-2-p1.jpg',
      'hh-1/rcpt-2-p2.jpg',
      'hh-1/rcpt-2-p3.jpg',
    ]);
    expect(() => serializeReceiptStoragePaths([])).toThrow(ValidationError);
  });

  it('should_encode_and_parse_per_photo_crop_fragments_while_exposing_clean_storage_paths', () => {
    // Arrange
    const customCrop = {
      left: 0.1,
      top: 0.15,
      right: 0.9,
      bottom: 0.85,
      imageWidth: 1080,
      imageHeight: 2400,
    };
    const fullCrop = {
      left: 0,
      top: 0,
      right: 1,
      bottom: 1,
      imageWidth: 1080,
      imageHeight: 2400,
    };

    // Act
    const entry1 = formatReceiptStorageEntry('hh-1/rcpt-9-p1.jpg', customCrop);
    const entry2 = formatReceiptStorageEntry('hh-1/rcpt-9-p2.jpg', fullCrop);
    const serialized = serializeReceiptStoragePaths([entry1, entry2]);
    const parsedEntries = parseReceiptStorageEntries(serialized);
    const cleanPaths = splitReceiptStoragePaths(serialized);

    // Assert
    expect(isCustomReceiptCrop(customCrop)).toBe(true);
    expect(isCustomReceiptCrop(fullCrop)).toBe(false);
    expect(entry1).toBe('hh-1/rcpt-9-p1.jpg#crop=0.1000,0.1500,0.9000,0.8500,1080,2400');
    expect(entry2).toBe('hh-1/rcpt-9-p2.jpg');
    expect(cleanPaths).toEqual(['hh-1/rcpt-9-p1.jpg', 'hh-1/rcpt-9-p2.jpg']);
    expect(parsedEntries).toEqual([
      { path: 'hh-1/rcpt-9-p1.jpg', crop: customCrop },
      { path: 'hh-1/rcpt-9-p2.jpg', crop: null },
    ]);
  });
});
