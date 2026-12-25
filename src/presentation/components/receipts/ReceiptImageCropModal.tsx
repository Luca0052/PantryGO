import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isCustomReceiptCrop, ReceiptNormalizedCrop } from '../../../domain/entities/Receipt';
import { colors, radii, spacing, typography } from '../../theme/tokens';

export interface CropBoxNormalized {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface RenderedImageRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export type CropDragMode =
  | 'tl'
  | 'tr'
  | 'bl'
  | 'br'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'move';

export const FULL_CROP_BOX: CropBoxNormalized = {
  left: 0,
  top: 0,
  right: 1,
  bottom: 1,
};

export const MIN_CROP_WIDTH = 0.12;
export const MIN_CROP_HEIGHT = 0.1;

const STAGE_INNER_PADDING = 24;
const CORNER_HIT_RADIUS = 32;
const EDGE_HIT_RADIUS = 26;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeContainedImageRect(
  stageWidth: number,
  stageHeight: number,
  imageWidth: number,
  imageHeight: number,
  padding = STAGE_INNER_PADDING,
): RenderedImageRect {
  const safeStageW = Math.max(1, stageWidth - padding * 2);
  const safeStageH = Math.max(1, stageHeight - padding * 2);
  const safeImgW = imageWidth > 0 ? imageWidth : 900;
  const safeImgH = imageHeight > 0 ? imageHeight : 1200;

  const scale = Math.min(safeStageW / safeImgW, safeStageH / safeImgH);
  const width = Math.max(1, safeImgW * scale);
  const height = Math.max(1, safeImgH * scale);
  const left = (stageWidth - width) / 2;
  const top = (stageHeight - height) / 2;

  return { left, top, width, height };
}

export function detectCropDragMode(
  touchX: number,
  touchY: number,
  imageRect: RenderedImageRect,
  crop: CropBoxNormalized,
): CropDragMode | null {
  const boxLeft = imageRect.left + crop.left * imageRect.width;
  const boxRight = imageRect.left + crop.right * imageRect.width;
  const boxTop = imageRect.top + crop.top * imageRect.height;
  const boxBottom = imageRect.top + crop.bottom * imageRect.height;

  const corners: ReadonlyArray<{ readonly mode: CropDragMode; readonly x: number; readonly y: number }> = [
    { mode: 'tl', x: boxLeft, y: boxTop },
    { mode: 'tr', x: boxRight, y: boxTop },
    { mode: 'bl', x: boxLeft, y: boxBottom },
    { mode: 'br', x: boxRight, y: boxBottom },
  ];

  let closestCorner: { readonly mode: CropDragMode; readonly dist: number } | null = null;
  for (const corner of corners) {
    const dist = Math.hypot(touchX - corner.x, touchY - corner.y);
    if (dist <= CORNER_HIT_RADIUS && (closestCorner === null || dist < closestCorner.dist)) {
      closestCorner = { mode: corner.mode, dist };
    }
  }
  if (closestCorner) {
    return closestCorner.mode;
  }

  const nearTop =
    Math.abs(touchY - boxTop) <= EDGE_HIT_RADIUS &&
    touchX >= boxLeft - 20 &&
    touchX <= boxRight + 20;
  const nearBottom =
    Math.abs(touchY - boxBottom) <= EDGE_HIT_RADIUS &&
    touchX >= boxLeft - 20 &&
    touchX <= boxRight + 20;
  const nearLeft =
    Math.abs(touchX - boxLeft) <= EDGE_HIT_RADIUS &&
    touchY >= boxTop - 20 &&
    touchY <= boxBottom + 20;
  const nearRight =
    Math.abs(touchX - boxRight) <= EDGE_HIT_RADIUS &&
    touchY >= boxTop - 20 &&
    touchY <= boxBottom + 20;

  const edgeCandidates: Array<{ readonly mode: CropDragMode; readonly dist: number }> = [];
  if (nearTop) edgeCandidates.push({ mode: 'top', dist: Math.abs(touchY - boxTop) });
  if (nearBottom) edgeCandidates.push({ mode: 'bottom', dist: Math.abs(touchY - boxBottom) });
  if (nearLeft) edgeCandidates.push({ mode: 'left', dist: Math.abs(touchX - boxLeft) });
  if (nearRight) edgeCandidates.push({ mode: 'right', dist: Math.abs(touchX - boxRight) });

  if (edgeCandidates.length > 0) {
    edgeCandidates.sort((a, b) => a.dist - b.dist);
    return edgeCandidates[0]!.mode;
  }

  if (touchX >= boxLeft && touchX <= boxRight && touchY >= boxTop && touchY <= boxBottom) {
    return 'move';
  }

  return null;
}

export function computeUpdatedCropBox(
  startCrop: CropBoxNormalized,
  mode: CropDragMode,
  deltaNormX: number,
  deltaNormY: number,
): CropBoxNormalized {
  if (mode === 'move') {
    const width = startCrop.right - startCrop.left;
    const height = startCrop.bottom - startCrop.top;
    const nextLeft = clamp(startCrop.left + deltaNormX, 0, Math.max(0, 1 - width));
    const nextTop = clamp(startCrop.top + deltaNormY, 0, Math.max(0, 1 - height));
    return {
      left: nextLeft,
      top: nextTop,
      right: nextLeft + width,
      bottom: nextTop + height,
    };
  }

  let { left, top, right, bottom } = startCrop;

  if (mode === 'tl' || mode === 'bl' || mode === 'left') {
    left = clamp(startCrop.left + deltaNormX, 0, startCrop.right - MIN_CROP_WIDTH);
  }
  if (mode === 'tr' || mode === 'br' || mode === 'right') {
    right = clamp(startCrop.right + deltaNormX, startCrop.left + MIN_CROP_WIDTH, 1);
  }
  if (mode === 'tl' || mode === 'tr' || mode === 'top') {
    top = clamp(startCrop.top + deltaNormY, 0, startCrop.bottom - MIN_CROP_HEIGHT);
  }
  if (mode === 'bl' || mode === 'br' || mode === 'bottom') {
    bottom = clamp(startCrop.bottom + deltaNormY, startCrop.top + MIN_CROP_HEIGHT, 1);
  }

  return { left, top, right, bottom };
}

function isBoxModified(box: CropBoxNormalized): boolean {
  return box.left > 0.005 || box.top > 0.005 || box.right < 0.995 || box.bottom < 0.995;
}

export interface CroppedReceiptPreviewProps {
  readonly uri: string;
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly crop: ReceiptNormalizedCrop | null;
  readonly containerHeight: number;
  readonly onPress?: () => void;
}

export function CroppedReceiptPreview({
  uri,
  imageWidth,
  imageHeight,
  crop,
  containerHeight,
  onPress,
}: CroppedReceiptPreviewProps): React.JSX.Element {
  const [containerWidth, setContainerWidth] = useState(0);

  const handleLayout = (event: LayoutChangeEvent): void => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - containerWidth) > 0.5) {
      setContainerWidth(nextWidth);
    }
  };

  const hasCustomCrop = isCustomReceiptCrop(crop);

  let content: React.JSX.Element;
  if (hasCustomCrop && containerWidth > 0) {
    const effectiveImgW = crop.imageWidth > 0 ? crop.imageWidth : imageWidth || 900;
    const effectiveImgH = crop.imageHeight > 0 ? crop.imageHeight : imageHeight || 1200;
    const cropPixelW = Math.max(1, effectiveImgW * (crop.right - crop.left));
    const cropPixelH = Math.max(1, effectiveImgH * (crop.bottom - crop.top));
    const scale = Math.min(containerWidth / cropPixelW, containerHeight / cropPixelH);
    const viewportW = Math.max(1, cropPixelW * scale);
    const viewportH = Math.max(1, cropPixelH * scale);

    content = (
      <View
        style={[
          styles.croppedViewport,
          {
            width: viewportW,
            height: viewportH,
          },
        ]}
      >
        <Image
          source={{ uri }}
          resizeMode="stretch"
          style={{
            position: 'absolute',
            width: effectiveImgW * scale,
            height: effectiveImgH * scale,
            left: -(crop.left * effectiveImgW * scale),
            top: -(crop.top * effectiveImgH * scale),
          }}
        />
      </View>
    );
  } else {
    content = (
      <Image
        source={{ uri }}
        style={{ width: '100%', height: containerHeight }}
        resizeMode="contain"
      />
    );
  }

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tocar para recortar imagen"
        onPress={onPress}
        onLayout={handleLayout}
        style={[styles.previewContainer, { height: containerHeight }]}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View onLayout={handleLayout} style={[styles.previewContainer, { height: containerHeight }]}>
      {content}
    </View>
  );
}

export interface ReceiptImageCropModalProps {
  readonly visible: boolean;
  readonly imageUri: string;
  readonly imageWidth: number;
  readonly imageHeight: number;
  readonly initialCrop: ReceiptNormalizedCrop | null;
  readonly title: string;
  readonly onCancel: () => void;
  readonly onApply: (crop: ReceiptNormalizedCrop | null) => void;
}

export function ReceiptImageCropModal({
  visible,
  imageUri,
  imageWidth,
  imageHeight,
  initialCrop,
  title,
  onCancel,
  onApply,
}: ReceiptImageCropModalProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [resolvedDimensions, setResolvedDimensions] = useState({
    width: imageWidth > 0 ? imageWidth : 900,
    height: imageHeight > 0 ? imageHeight : 1200,
  });
  const [cropBox, setCropBox] = useState<CropBoxNormalized>(() =>
    isCustomReceiptCrop(initialCrop)
      ? {
          left: initialCrop.left,
          top: initialCrop.top,
          right: initialCrop.right,
          bottom: initialCrop.bottom,
        }
      : FULL_CROP_BOX,
  );

  const cropBoxRef = useRef<CropBoxNormalized>(cropBox);
  cropBoxRef.current = cropBox;

  useEffect(() => {
    if (!visible) {
      return;
    }
    const nextBox = isCustomReceiptCrop(initialCrop)
      ? {
          left: initialCrop.left,
          top: initialCrop.top,
          right: initialCrop.right,
          bottom: initialCrop.bottom,
        }
      : FULL_CROP_BOX;
    cropBoxRef.current = nextBox;
    setCropBox(nextBox);

    if (imageWidth > 0 && imageHeight > 0) {
      setResolvedDimensions({ width: imageWidth, height: imageHeight });
      return;
    }

    let isMounted = true;
    if (typeof Image.getSize === 'function' && imageUri) {
      Image.getSize(
        imageUri,
        (w, h) => {
          if (isMounted && w > 0 && h > 0) {
            setResolvedDimensions({ width: w, height: h });
          }
        },
        () => {
          if (isMounted) {
            setResolvedDimensions({ width: 900, height: 1200 });
          }
        },
      );
    }
    return () => {
      isMounted = false;
    };
  }, [visible, imageUri, imageWidth, imageHeight, initialCrop]);

  const imageRect = useMemo(
    () =>
      stageSize.width > 0 && stageSize.height > 0
        ? computeContainedImageRect(
            stageSize.width,
            stageSize.height,
            resolvedDimensions.width,
            resolvedDimensions.height,
          )
        : null,
    [stageSize.width, stageSize.height, resolvedDimensions.width, resolvedDimensions.height],
  );

  const imageRectRef = useRef<RenderedImageRect | null>(imageRect);
  imageRectRef.current = imageRect;

  const dragStateRef = useRef<{
    mode: CropDragMode | null;
    startCrop: CropBoxNormalized;
  }>({
    mode: null,
    startCrop: FULL_CROP_BOX,
  });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const rect = imageRectRef.current;
          if (!rect) {
            dragStateRef.current = { mode: null, startCrop: cropBoxRef.current };
            return;
          }
          const { locationX, locationY } = event.nativeEvent;
          const mode = detectCropDragMode(locationX, locationY, rect, cropBoxRef.current);
          dragStateRef.current = {
            mode,
            startCrop: cropBoxRef.current,
          };
        },
        onPanResponderMove: (_event, gestureState) => {
          const rect = imageRectRef.current;
          const { mode, startCrop } = dragStateRef.current;
          if (!rect || !mode) {
            return;
          }
          const deltaNormX = gestureState.dx / Math.max(1, rect.width);
          const deltaNormY = gestureState.dy / Math.max(1, rect.height);
          const updated = computeUpdatedCropBox(startCrop, mode, deltaNormX, deltaNormY);
          cropBoxRef.current = updated;
          setCropBox(updated);
        },
        onPanResponderRelease: () => {
          dragStateRef.current = { mode: null, startCrop: cropBoxRef.current };
        },
        onPanResponderTerminate: () => {
          dragStateRef.current = { mode: null, startCrop: cropBoxRef.current };
        },
      }),
    [],
  );

  const handleStageLayout = (event: LayoutChangeEvent): void => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setStageSize((prev) =>
        Math.abs(prev.width - width) > 0.5 || Math.abs(prev.height - height) > 0.5
          ? { width, height }
          : prev,
      );
    }
  };

  const handleReset = (): void => {
    cropBoxRef.current = FULL_CROP_BOX;
    setCropBox(FULL_CROP_BOX);
  };

  const handleConfirm = (): void => {
    const candidate: ReceiptNormalizedCrop = {
      left: cropBox.left,
      top: cropBox.top,
      right: cropBox.right,
      bottom: cropBox.bottom,
      imageWidth: resolvedDimensions.width,
      imageHeight: resolvedDimensions.height,
    };
    onApply(isCustomReceiptCrop(candidate) ? candidate : null);
  };

  const canReset = isBoxModified(cropBox);

  const boxLeft = imageRect ? imageRect.left + cropBox.left * imageRect.width : 0;
  const boxTop = imageRect ? imageRect.top + cropBox.top * imageRect.height : 0;
  const boxWidth = imageRect ? (cropBox.right - cropBox.left) * imageRect.width : 0;
  const boxHeight = imageRect ? (cropBox.bottom - cropBox.top) * imageRect.height : 0;
  const boxRight = boxLeft + boxWidth;
  const boxBottom = boxTop + boxHeight;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View
        style={[
          styles.modalRoot,
          {
            paddingTop: Math.max(insets.top, spacing.md),
            paddingBottom: Math.max(insets.bottom, spacing.md),
          },
        ]}
      >
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancelar recorte"
            onPress={onCancel}
            style={styles.topBarAction}
          >
            <Text style={styles.topBarActionText}>Cancelar</Text>
          </Pressable>

          <Text style={styles.topBarTitle} numberOfLines={1}>
            {title}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Restablecer recorte"
            disabled={!canReset}
            onPress={handleReset}
            style={[styles.topBarAction, !canReset && styles.topBarActionDisabled]}
          >
            <Text style={styles.topBarActionText}>Restablecer</Text>
          </Pressable>
        </View>

        <Text style={styles.instructions}>
          Arrastrá las esquinas o los bordes para dejar solo el ticket.
        </Text>

        <View
          style={styles.stage}
          onLayout={handleStageLayout}
          {...panResponder.panHandlers}
        >
          {imageRect ? (
            <>
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: imageRect.left,
                  top: imageRect.top,
                  width: imageRect.width,
                  height: imageRect.height,
                }}
              >
                <Image
                  source={{ uri: imageUri }}
                  resizeMode="stretch"
                  style={{ width: '100%', height: '100%' }}
                />
              </View>

              {/* Outside dark masks clipped strictly to the displayed image */}
              <View
                pointerEvents="none"
                style={[
                  styles.mask,
                  {
                    left: imageRect.left,
                    top: imageRect.top,
                    width: imageRect.width,
                    height: Math.max(0, boxTop - imageRect.top),
                  },
                ]}
              />
              <View
                pointerEvents="none"
                style={[
                  styles.mask,
                  {
                    left: imageRect.left,
                    top: boxBottom,
                    width: imageRect.width,
                    height: Math.max(0, imageRect.top + imageRect.height - boxBottom),
                  },
                ]}
              />
              <View
                pointerEvents="none"
                style={[
                  styles.mask,
                  {
                    left: imageRect.left,
                    top: boxTop,
                    width: Math.max(0, boxLeft - imageRect.left),
                    height: boxHeight,
                  },
                ]}
              />
              <View
                pointerEvents="none"
                style={[
                  styles.mask,
                  {
                    left: boxRight,
                    top: boxTop,
                    width: Math.max(0, imageRect.left + imageRect.width - boxRight),
                    height: boxHeight,
                  },
                ]}
              />

              {/* Crop frame + 3x3 rule-of-thirds grid + corner & edge handles */}
              <View
                pointerEvents="none"
                style={[
                  styles.cropFrame,
                  {
                    left: boxLeft,
                    top: boxTop,
                    width: boxWidth,
                    height: boxHeight,
                  },
                ]}
              >
                <View style={[styles.gridHorizontal, { top: '33.33%' }]} />
                <View style={[styles.gridHorizontal, { top: '66.66%' }]} />
                <View style={[styles.gridVertical, { left: '33.33%' }]} />
                <View style={[styles.gridVertical, { left: '66.66%' }]} />

                <View style={[styles.cornerHandle, styles.cornerTL]} />
                <View style={[styles.cornerHandle, styles.cornerTR]} />
                <View style={[styles.cornerHandle, styles.cornerBL]} />
                <View style={[styles.cornerHandle, styles.cornerBR]} />

                <View style={[styles.edgeBarHorizontal, styles.edgeTop]} />
                <View style={[styles.edgeBarHorizontal, styles.edgeBottom]} />
                <View style={[styles.edgeBarVertical, styles.edgeLeft]} />
                <View style={[styles.edgeBarVertical, styles.edgeRight]} />
              </View>
            </>
          ) : null}
        </View>

        <View style={styles.bottomBar}>
          <Pressable
            accessibilityRole="button"
            onPress={onCancel}
            style={[styles.footerButton, styles.footerSecondaryButton]}
          >
            <Text style={styles.footerSecondaryText}>Cancelar</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={handleConfirm}
            style={[styles.footerButton, styles.footerPrimaryButton]}
          >
            <Text style={styles.footerPrimaryText}>Aplicar recorte</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  previewContainer: {
    width: '100%',
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  croppedViewport: {
    overflow: 'hidden',
    borderRadius: radii.sm,
    backgroundColor: '#111613',
  },
  modalRoot: {
    flex: 1,
    backgroundColor: '#0B120E',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    gap: spacing.sm,
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: typography.body,
    fontWeight: '700',
  },
  topBarAction: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
  },
  topBarActionDisabled: {
    opacity: 0.35,
  },
  topBarActionText: {
    color: '#D5E9DC',
    fontSize: typography.small,
    fontWeight: '600',
  },
  instructions: {
    color: '#B6C9BD',
    fontSize: typography.small,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
  },
  stage: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  mask: {
    position: 'absolute',
    backgroundColor: 'rgba(0, 0, 0, 0.64)',
  },
  cropFrame: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  gridHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  gridVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  cornerHandle: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderColor: '#FFFFFF',
  },
  cornerTL: {
    top: -3,
    left: -3,
    borderTopWidth: 4,
    borderLeftWidth: 4,
  },
  cornerTR: {
    top: -3,
    right: -3,
    borderTopWidth: 4,
    borderRightWidth: 4,
  },
  cornerBL: {
    bottom: -3,
    left: -3,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
  },
  cornerBR: {
    bottom: -3,
    right: -3,
    borderBottomWidth: 4,
    borderRightWidth: 4,
  },
  edgeBarHorizontal: {
    position: 'absolute',
    left: '50%',
    marginLeft: -16,
    width: 32,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  edgeTop: {
    top: -3,
  },
  edgeBottom: {
    bottom: -3,
  },
  edgeBarVertical: {
    position: 'absolute',
    top: '50%',
    marginTop: -16,
    width: 4,
    height: 32,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  edgeLeft: {
    left: -3,
  },
  edgeRight: {
    right: -3,
  },
  bottomBar: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  footerButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  footerSecondaryButton: {
    backgroundColor: '#1E2A23',
    borderWidth: 1,
    borderColor: '#364A3E',
  },
  footerSecondaryText: {
    color: '#E5EFE8',
    fontSize: typography.body,
    fontWeight: '600',
  },
  footerPrimaryButton: {
    backgroundColor: colors.primary,
  },
  footerPrimaryText: {
    color: colors.onPrimary,
    fontSize: typography.body,
    fontWeight: '700',
  },
});
