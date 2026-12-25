import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import {
  computeContainedImageRect,
  computeUpdatedCropBox,
  detectCropDragMode,
  FULL_CROP_BOX,
  MIN_CROP_HEIGHT,
  MIN_CROP_WIDTH,
  ReceiptImageCropModal,
} from '../../../src/presentation/components/receipts/ReceiptImageCropModal';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

describe('ReceiptImageCropModal geometry and UI', () => {
  it('should_fit_portrait_receipt_inside_stage_with_safe_padding', () => {
    // Arrange & Act
    const rect = computeContainedImageRect(400, 600, 1000, 2000, 24);

    // Assert: available box is 352 x 552, height-constrained -> 276 x 552 centered horizontally
    expect(rect.height).toBeCloseTo(552, 1);
    expect(rect.width).toBeCloseTo(276, 1);
    expect(rect.left).toBeCloseTo((400 - 276) / 2, 1);
    expect(rect.top).toBeCloseTo(24, 1);
  });

  it('should_detect_corners_edges_and_interior_pan_handles_accurately', () => {
    // Arrange
    const imageRect = { left: 50, top: 40, width: 300, height: 500 };
    const crop = { left: 0.1, top: 0.2, right: 0.9, bottom: 0.8 };
    // Crop screen rect: left=80, right=320, top=140, bottom=440

    // Act & Assert
    expect(detectCropDragMode(82, 142, imageRect, crop)).toBe('tl');
    expect(detectCropDragMode(318, 145, imageRect, crop)).toBe('tr');
    expect(detectCropDragMode(84, 436, imageRect, crop)).toBe('bl');
    expect(detectCropDragMode(322, 438, imageRect, crop)).toBe('br');
    expect(detectCropDragMode(200, 142, imageRect, crop)).toBe('top');
    expect(detectCropDragMode(200, 442, imageRect, crop)).toBe('bottom');
    expect(detectCropDragMode(82, 290, imageRect, crop)).toBe('left');
    expect(detectCropDragMode(318, 290, imageRect, crop)).toBe('right');
    expect(detectCropDragMode(200, 290, imageRect, crop)).toBe('move');
    expect(detectCropDragMode(10, 10, imageRect, crop)).toBeNull();
  });

  it('should_clamp_crop_updates_and_enforce_minimum_dimensions_across_drag_modes', () => {
    // Arrange
    const start = { left: 0.2, top: 0.2, right: 0.8, bottom: 0.8 };

    // Act
    const shrunkTopLeft = computeUpdatedCropBox(start, 'tl', 0.9, 0.9);
    const expandedBottomRight = computeUpdatedCropBox(start, 'br', 0.5, 0.5);
    const draggedBottomEdge = computeUpdatedCropBox(start, 'bottom', 0, -0.2);
    const pannedOutOfBounds = computeUpdatedCropBox(start, 'move', -0.5, 0.5);

    // Assert
    expect(shrunkTopLeft.right - shrunkTopLeft.left).toBeCloseTo(MIN_CROP_WIDTH, 4);
    expect(shrunkTopLeft.bottom - shrunkTopLeft.top).toBeCloseTo(MIN_CROP_HEIGHT, 4);
    expect(expandedBottomRight).toEqual({ left: 0.2, top: 0.2, right: 1, bottom: 1 });
    expect(draggedBottomEdge.left).toBeCloseTo(0.2, 4);
    expect(draggedBottomEdge.top).toBeCloseTo(0.2, 4);
    expect(draggedBottomEdge.right).toBeCloseTo(0.8, 4);
    expect(draggedBottomEdge.bottom).toBeCloseTo(0.6, 4);
    expect(pannedOutOfBounds.left).toBeCloseTo(0, 4);
    expect(pannedOutOfBounds.right).toBeCloseTo(0.6, 4);
    expect(pannedOutOfBounds.bottom).toBeCloseTo(1, 4);
    expect(pannedOutOfBounds.top).toBeCloseTo(0.4, 4);
  });

  it('should_apply_existing_crop_and_allow_resetting_to_full_image_from_modal_controls', () => {
    // Arrange
    const onApply = jest.fn();
    const onCancel = jest.fn();
    const initialCrop = {
      left: 0.1,
      top: 0.15,
      right: 0.9,
      bottom: 0.85,
      imageWidth: 1080,
      imageHeight: 2400,
    };

    const { getByText } = render(
      <ReceiptImageCropModal
        visible
        imageUri="file:///tmp/ticket.jpg"
        imageWidth={1080}
        imageHeight={2400}
        initialCrop={initialCrop}
        title="Recortar Parte 1"
        onCancel={onCancel}
        onApply={onApply}
      />,
    );

    // Act 1: Confirm existing custom crop
    fireEvent.press(getByText('Aplicar recorte'));
    expect(onApply).toHaveBeenLastCalledWith(initialCrop);

    // Act 2: Reset to full image and apply -> returns null (uncropped)
    fireEvent.press(getByText('Restablecer'));
    fireEvent.press(getByText('Aplicar recorte'));
    expect(onApply).toHaveBeenLastCalledWith(null);
    expect(FULL_CROP_BOX).toEqual({ left: 0, top: 0, right: 1, bottom: 1 });
  });
});
