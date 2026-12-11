import {
  assertReceiptTransition,
  canTransitionReceiptStatus,
  doesReceiptItemNeedReview,
  normalizeMeasurementUnit,
  validateConfirmedReceiptItems,
  validateReceiptFileUpload,
} from '../../../src/domain/entities/Receipt';
import {
  InvalidStateTransitionError,
  ValidationError,
} from '../../../src/domain/errors/AppError';
import { MAX_RECEIPT_FILE_SIZE_BYTES } from '../../../src/domain/constants/pantryConstants';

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
});
