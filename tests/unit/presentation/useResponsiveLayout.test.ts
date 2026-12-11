import { computeResponsiveMetrics } from '../../../src/presentation/hooks/useResponsiveLayout';

const ZERO_INSETS = { top: 28, right: 0, bottom: 16, left: 0 };

describe('computeResponsiveMetrics', () => {
  it('should_detect_compact_width_and_short_height_on_small_phones', () => {
    // Arrange & Act
    const metrics = computeResponsiveMetrics(340, 640, 1, ZERO_INSETS);

    // Assert
    expect(metrics.isCompactWidth).toBe(true);
    expect(metrics.isShortHeight).toBe(true);
    expect(metrics.isWideScreen).toBe(false);
    expect(metrics.horizontalPadding).toBe(14);
    expect(metrics.verticalPadding).toBe(14);
  });

  it('should_treat_standard_width_with_large_system_font_scale_as_compact', () => {
    // Arrange & Act
    const metrics = computeResponsiveMetrics(390, 844, 1.3, ZERO_INSETS);

    // Assert
    expect(metrics.isLargeFont).toBe(true);
    expect(metrics.isCompactWidth).toBe(true);
    expect(metrics.horizontalPadding).toBe(14);
  });

  it('should_expand_paddings_and_detect_wide_screens_on_tablets_or_foldables', () => {
    // Arrange & Act
    const metrics = computeResponsiveMetrics(768, 1024, 1, ZERO_INSETS);

    // Assert
    expect(metrics.isWideScreen).toBe(true);
    expect(metrics.isCompactWidth).toBe(false);
    expect(metrics.isShortHeight).toBe(false);
    expect(metrics.horizontalPadding).toBe(28);
    expect(metrics.verticalPadding).toBe(20);
  });
});
