import { useWindowDimensions } from 'react-native';
import { EdgeInsets, useSafeAreaInsets } from 'react-native-safe-area-context';

export interface ResponsiveLayoutMetrics {
  readonly width: number;
  readonly height: number;
  readonly fontScale: number;
  readonly insets: EdgeInsets;
  readonly isCompactWidth: boolean;
  readonly isShortHeight: boolean;
  readonly isWideScreen: boolean;
  readonly isLargeFont: boolean;
  readonly horizontalPadding: number;
  readonly verticalPadding: number;
  readonly formMaxWidth: number;
  readonly contentMaxWidth: number;
}

export function computeResponsiveMetrics(
  width: number,
  height: number,
  fontScale: number,
  insets: EdgeInsets,
): ResponsiveLayoutMetrics {
  const safeWidth = width > 0 ? width : 375;
  const safeHeight = height > 0 ? height : 812;
  const safeFontScale = fontScale > 0 ? fontScale : 1;

  const isCompactWidth = safeWidth < 360 || safeWidth / safeFontScale < 330;
  const isShortHeight = safeHeight < 700;
  const isWideScreen = safeWidth >= 600;
  const isLargeFont = safeFontScale >= 1.15;

  const horizontalPadding = isCompactWidth ? 14 : isWideScreen ? 28 : 18;
  const verticalPadding = isShortHeight ? 14 : 20;

  return {
    width: safeWidth,
    height: safeHeight,
    fontScale: safeFontScale,
    insets,
    isCompactWidth,
    isShortHeight,
    isWideScreen,
    isLargeFont,
    horizontalPadding,
    verticalPadding,
    formMaxWidth: 480,
    contentMaxWidth: 680,
  };
}

export function useResponsiveLayout(): ResponsiveLayoutMetrics {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return computeResponsiveMetrics(width, height, fontScale, insets);
}
