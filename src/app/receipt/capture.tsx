import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { Button } from '../../presentation/components/ui/Button';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { useBlockHardwareBack } from '../../presentation/hooks/useBlockHardwareBack';
import { useResponsiveLayout } from '../../presentation/hooks/useResponsiveLayout';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';
import { parsePresentationInput, receiptCaptureSchema } from '../../presentation/validation/inputSchemas';

interface SelectedImageAsset {
  readonly uri: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly idempotencyKey: string;
  readonly base64Data: string | null;
}

const DEMO_SAMPLE_RECEIPT_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="100%" height="100%" fill="#ffffff"/><text x="24" y="40" font-family="monospace" font-size="16" fill="#16241B">SUPERMERCADO DEMO AR</text><text x="24" y="84" font-family="monospace" font-size="14" fill="#16241B">LECHE DESC 1L      $1550</text><text x="24" y="114" font-family="monospace" font-size="14" fill="#16241B">FIDEOS MATARAZZO   $1850</text><text x="24" y="144" font-family="monospace" font-size="14" fill="#16241B">BOLSA ECOLOGICA     $350</text></svg>',
  );

export default function ReceiptCaptureScreen(): React.JSX.Element {
  useBlockHardwareBack();
  const { container, household, isDemoMode, handleHouseholdError } = useAppContext();
  const router = useRouter();
  const layout = useResponsiveLayout();

  const [asset, setAsset] = useState<SelectedImageAsset | null>(null);
  const [cropBeforeScan, setCropBeforeScan] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAssetSelection = (result: ImagePicker.ImagePickerResult): void => {
    if (result.canceled || !result.assets[0]) {
      return;
    }
    const picked = result.assets[0];
    const base64Data = picked.base64 ?? null;
    const estimatedBytes =
      picked.fileSize && picked.fileSize > 0
        ? picked.fileSize
        : base64Data
          ? Math.max(1, Math.floor((base64Data.length * 3) / 4))
          : 0;
    setErrorMessage(null);
    setAsset({
      uri: picked.uri,
      mimeType: picked.mimeType ?? 'image/jpeg',
      fileSize: estimatedBytes,
      idempotencyKey: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      base64Data,
    });
  };

  const pickFromLibrary = async (): Promise<void> => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErrorMessage('Necesitamos permiso para acceder a tus imágenes.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: cropBeforeScan,
      quality: 0.92,
      exif: false,
      base64: true,
    });
    handleAssetSelection(result);
  };

  const takePhoto = async (): Promise<void> => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setErrorMessage('Necesitamos permiso para usar la cámara.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: cropBeforeScan,
      quality: 0.92,
      exif: false,
      base64: true,
    });
    handleAssetSelection(result);
  };

  const selectDemoSample = (): void => {
    setErrorMessage(null);
    setAsset({
      uri: DEMO_SAMPLE_RECEIPT_URI,
      mimeType: 'image/png',
      fileSize: 2048,
      idempotencyKey: `demo-${Date.now()}`,
      base64Data: null,
    });
  };

  const handleUploadAndProcess = async (): Promise<void> => {
    if (!container || !household || !asset) return;
    setErrorMessage(null);
    setIsProcessing(true);
    try {
      const validated = parsePresentationInput(receiptCaptureSchema, {
        localUri: asset.uri,
        mimeType: asset.mimeType,
        fileSizeBytes: asset.fileSize > 0 ? asset.fileSize : 1,
      });

      const receipt = await container.uploadAndProcessReceipt.execute({
        householdId: household.id,
        localUri: validated.localUri,
        mimeType: validated.mimeType,
        fileSizeBytes: validated.fileSizeBytes,
        idempotencyKey: asset.idempotencyKey,
        base64Data: asset.base64Data,
      });

      router.replace(`/receipt/review/${receipt.id}`);
    } catch (error) {
      if (await handleHouseholdError(error)) {
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: layout.horizontalPadding,
          paddingBottom: Math.max(layout.insets.bottom, spacing.md) + spacing.lg,
          maxWidth: layout.contentMaxWidth,
        },
      ]}
    >
      <Text style={styles.subtitle}>
        Sacá una foto clara del ticket. Se lee directo en tu celular y vas a poder revisar toda la
        lista antes de sumarla a Mi cocina.
      </Text>
      <View style={styles.tipBox}>
        <Text style={styles.tipText}>
          Tip: apoyá el ticket bien estirado, de frente y con buena luz para detectar todos los
          renglones al instante.
        </Text>
      </View>

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: cropBeforeScan }}
        onPress={() => setCropBeforeScan((prev) => !prev)}
        style={styles.cropToggleCard}
      >
        <View style={[styles.cropCheckbox, cropBeforeScan && styles.cropCheckboxChecked]}>
          {cropBeforeScan ? <Text style={styles.cropCheckmark}>✓</Text> : null}
        </View>
        <View style={styles.cropToggleCopy}>
          <Text style={styles.cropToggleTitle}>Recortar bordes antes de leer (recomendado)</Text>
          <Text style={styles.cropToggleSubtitle}>
            Quitá encabezados de pantalla, dedos o fondo para que la lectura sea más exacta.
          </Text>
        </View>
      </Pressable>

      <ErrorBanner message={errorMessage} />

      <View style={styles.buttonRow}>
        <Button label="Tomar foto" onPress={() => void takePhoto()} style={styles.flexButton} />
        <Button
          label="Elegir imagen"
          variant="secondary"
          onPress={() => void pickFromLibrary()}
          style={styles.flexButton}
        />
      </View>

      {isDemoMode ? (
        <Button
          label="Usar ticket de ejemplo (Demo)"
          variant="secondary"
          onPress={selectDemoSample}
        />
      ) : null}

      {asset ? (
        <View style={styles.previewBox}>
          <Image
            source={{ uri: asset.uri }}
            style={[styles.previewImage, { minHeight: layout.isShortHeight ? 200 : 280 }]}
            resizeMode="contain"
          />
          <Button
            label={isProcessing ? 'Procesando ticket...' : 'Procesar ticket'}
            loading={isProcessing}
            onPress={() => void handleUploadAndProcess()}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    alignSelf: 'center',
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  subtitle: {
    fontSize: typography.caption,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  tipBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  tipText: {
    fontSize: typography.small,
    lineHeight: 18,
    color: colors.primary,
    fontWeight: '600',
  },
  cropToggleCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  cropCheckbox: {
    width: 22,
    height: 22,
    marginTop: 2,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropCheckboxChecked: {
    backgroundColor: colors.primary,
  },
  cropCheckmark: {
    color: colors.onPrimary,
    fontWeight: '700',
    fontSize: 13,
  },
  cropToggleCopy: {
    flex: 1,
    gap: 2,
  },
  cropToggleTitle: {
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cropToggleSubtitle: {
    fontSize: typography.small,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
    minWidth: 140,
  },
  previewBox: {
    flexGrow: 1,
    gap: spacing.md,
  },
  previewImage: {
    flexGrow: 1,
    width: '100%',
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceMuted,
  },
});
