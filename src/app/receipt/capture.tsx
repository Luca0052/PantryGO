import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { MAX_RECEIPT_IMAGES_PER_SCAN } from '../../domain/constants/pantryConstants';
import { isCustomReceiptCrop, ReceiptNormalizedCrop } from '../../domain/entities/Receipt';
import {
  CroppedReceiptPreview,
  ReceiptImageCropModal,
} from '../../presentation/components/receipts/ReceiptImageCropModal';
import { Button } from '../../presentation/components/ui/Button';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { useBlockHardwareBack } from '../../presentation/hooks/useBlockHardwareBack';
import { useResponsiveLayout } from '../../presentation/hooks/useResponsiveLayout';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';
import {
  multiReceiptCaptureSchema,
  parsePresentationInput,
} from '../../presentation/validation/inputSchemas';

interface SelectedImageAsset {
  readonly localId: string;
  readonly uri: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly base64Data: string | null;
  readonly width: number;
  readonly height: number;
  readonly crop: ReceiptNormalizedCrop | null;
}

const DEMO_SAMPLE_RECEIPT_URI_PART_1 =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="100%" height="100%" fill="#ffffff"/><text x="24" y="40" font-family="monospace" font-size="16" fill="#16241B">SUPERMERCADO DEMO AR (1/2)</text><text x="24" y="84" font-family="monospace" font-size="14" fill="#16241B">LECHE DESC 1L      $1550</text><text x="24" y="114" font-family="monospace" font-size="14" fill="#16241B">PAN LACTAL 500G    $2350</text><text x="24" y="144" font-family="monospace" font-size="14" fill="#16241B">TOMATE PERITA      $2100</text></svg>',
  );

const DEMO_SAMPLE_RECEIPT_URI_PART_2 =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="100%" height="100%" fill="#ffffff"/><text x="24" y="40" font-family="monospace" font-size="16" fill="#16241B">SUPERMERCADO DEMO AR (2/2)</text><text x="24" y="84" font-family="monospace" font-size="14" fill="#16241B">YOGUR BEBIBLE 1L   $1980</text><text x="24" y="114" font-family="monospace" font-size="14" fill="#16241B">ARROZ LARGO 1KG    $2290</text><text x="24" y="156" font-family="monospace" font-size="15" fill="#16241B">TOTAL             $10270</text></svg>',
  );

const CAMERA_PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: false,
  quality: 0.82,
  exif: false,
  base64: false,
};

const TRANSIENT_CAMERA_ERROR_REGEX =
  /rejected permissions|current activity|not available|launcher|failed to pick/i;

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitForAppActive(timeoutMs = 600): Promise<void> {
  if (AppState.currentState === 'active') {
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      subscription?.remove();
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        finish();
      }
    });
  });
}

function createBatchKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function toSelectedAsset(picked: ImagePicker.ImagePickerAsset, idx: number): SelectedImageAsset {
  const base64Data = picked.base64 ?? null;
  const estimatedBytes =
    picked.fileSize && picked.fileSize > 0
      ? picked.fileSize
      : base64Data
        ? Math.max(1, Math.floor((base64Data.length * 3) / 4))
        : 1;
  return {
    localId: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
    uri: picked.uri,
    mimeType: picked.mimeType ?? 'image/jpeg',
    fileSize: estimatedBytes,
    base64Data,
    width: typeof picked.width === 'number' && picked.width > 0 ? picked.width : 0,
    height: typeof picked.height === 'number' && picked.height > 0 ? picked.height : 0,
    crop: null,
  };
}

function getPartBadgeLabel(index: number, total: number): string {
  if (total === 1) {
    return 'Foto única';
  }
  if (index === 0) {
    return 'Parte 1 · Inicio';
  }
  if (index === total - 1) {
    return `Parte ${index + 1} · Final`;
  }
  return `Parte ${index + 1}`;
}

export default function ReceiptCaptureScreen(): React.JSX.Element {
  useBlockHardwareBack();
  const { container, household, isDemoMode, handleHouseholdError } = useAppContext();
  const router = useRouter();
  const layout = useResponsiveLayout();

  const [assets, setAssets] = useState<readonly SelectedImageAsset[]>([]);
  const [batchIdempotencyKey, setBatchIdempotencyKey] = useState<string>(createBatchKey);
  const [cropBeforeScan, setCropBeforeScan] = useState(true);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [activePicker, setActivePicker] = useState<'camera' | 'library' | null>(null);
  const [showOpenSettingsAction, setShowOpenSettingsAction] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const assetsRef = useRef<readonly SelectedImageAsset[]>(assets);
  assetsRef.current = assets;
  const cropBeforeScanRef = useRef(cropBeforeScan);
  cropBeforeScanRef.current = cropBeforeScan;
  const isPickerBusyRef = useRef(false);
  const lastPickerClosedAtRef = useRef(0);

  const remainingSlots = Math.max(0, MAX_RECEIPT_IMAGES_PER_SCAN - assets.length);
  const isUiBusy = isProcessing || activePicker !== null;

  const appendPickedAssets = useCallback(
    (
      pickedAssets: readonly ImagePicker.ImagePickerAsset[],
      options?: { readonly autoOpenCropIfSingle?: boolean },
    ): void => {
      if (pickedAssets.length === 0) {
        return;
      }

      const available = MAX_RECEIPT_IMAGES_PER_SCAN - assetsRef.current.length;
      if (available <= 0) {
        setErrorMessage(
          `Ya llegaste al máximo de ${MAX_RECEIPT_IMAGES_PER_SCAN} fotos para este ticket.`,
        );
        return;
      }

      const sliced = pickedAssets.slice(0, available);
      const nextEntries = sliced.map((picked, idx) => toSelectedAsset(picked, idx));
      const truncated = pickedAssets.length > available;

      setAssets((prev) => [...prev, ...nextEntries]);
      setBatchIdempotencyKey(createBatchKey());
      setShowOpenSettingsAction(false);
      setErrorMessage(
        truncated
          ? `Agregamos las primeras ${available} fotos (máximo ${MAX_RECEIPT_IMAGES_PER_SCAN} por ticket).`
          : null,
      );

      if (
        options?.autoOpenCropIfSingle &&
        cropBeforeScanRef.current &&
        nextEntries.length === 1 &&
        nextEntries[0]
      ) {
        setEditingAssetId(nextEntries[0].localId);
      }
    },
    [],
  );

  // Recover captured photo if Android destroyed MainActivity while the system camera was open
  useEffect(() => {
    let isMounted = true;
    const recoverPending = async (): Promise<void> => {
      if (typeof ImagePicker.getPendingResultAsync !== 'function') {
        return;
      }
      try {
        const pending = await ImagePicker.getPendingResultAsync();
        if (!isMounted || !Array.isArray(pending) || pending.length === 0) {
          return;
        }
        const recoveredAssets: ImagePicker.ImagePickerAsset[] = [];
        for (const item of pending) {
          if (
            item &&
            typeof item === 'object' &&
            !('code' in item) &&
            !item.canceled &&
            Array.isArray(item.assets)
          ) {
            recoveredAssets.push(...item.assets);
          }
        }
        if (recoveredAssets.length > 0) {
          appendPickedAssets(recoveredAssets, { autoOpenCropIfSingle: false });
        }
      } catch {
        // Ignore unavailable pending results on non-Android platforms
      }
    };
    void recoverPending();
    return () => {
      isMounted = false;
    };
  }, [appendPickedAssets]);

  const waitForActivityReady = async (minCooldownMs = 280): Promise<void> => {
    const elapsed = Date.now() - lastPickerClosedAtRef.current;
    if (lastPickerClosedAtRef.current > 0 && elapsed < minCooldownMs) {
      await delayMs(minCooldownMs - elapsed);
    }
    await waitForAppActive(600);
  };

  const ensureCameraPermission = async (): Promise<'granted' | 'denied' | 'blocked'> => {
    if (typeof ImagePicker.getCameraPermissionsAsync === 'function') {
      const existing = await ImagePicker.getCameraPermissionsAsync();
      if (existing.granted) {
        return 'granted';
      }
      if (!existing.canAskAgain) {
        return 'blocked';
      }
    }
    const requested = await ImagePicker.requestCameraPermissionsAsync();
    if (!requested.granted) {
      return requested.canAskAgain ? 'denied' : 'blocked';
    }
    // Give Android time to finish closing GrantPermissionsActivity before opening Camera
    await delayMs(260);
    await waitForAppActive(600);
    return 'granted';
  };

  const ensureLibraryPermission = async (): Promise<'granted' | 'denied' | 'blocked'> => {
    if (typeof ImagePicker.getMediaLibraryPermissionsAsync === 'function') {
      const existing = await ImagePicker.getMediaLibraryPermissionsAsync();
      if (existing.granted) {
        return 'granted';
      }
      if (!existing.canAskAgain) {
        return 'blocked';
      }
    }
    const requested = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!requested.granted) {
      return requested.canAskAgain ? 'denied' : 'blocked';
    }
    await delayMs(200);
    return 'granted';
  };

  const launchCameraWithTransientRetry = async (): Promise<ImagePicker.ImagePickerResult> => {
    try {
      return await ImagePicker.launchCameraAsync(CAMERA_PICKER_OPTIONS);
    } catch (firstError) {
      const errorText = firstError instanceof Error ? firstError.message : String(firstError);
      const isTransientText = TRANSIENT_CAMERA_ERROR_REGEX.test(errorText);
      const stillGranted =
        typeof ImagePicker.getCameraPermissionsAsync === 'function'
          ? await ImagePicker.getCameraPermissionsAsync()
              .then((perm) => perm.granted)
              .catch(() => false)
          : false;

      if (stillGranted || isTransientText) {
        await delayMs(320);
        await waitForAppActive(600);
        return ImagePicker.launchCameraAsync(CAMERA_PICKER_OPTIONS);
      }
      throw firstError;
    }
  };

  const pickMultipleFromLibrary = async (): Promise<void> => {
    if (isPickerBusyRef.current || isProcessing) {
      return;
    }
    const availableSlots = Math.max(0, MAX_RECEIPT_IMAGES_PER_SCAN - assetsRef.current.length);
    if (availableSlots <= 0) {
      setErrorMessage(`Podés cargar hasta ${MAX_RECEIPT_IMAGES_PER_SCAN} fotos por ticket.`);
      return;
    }

    isPickerBusyRef.current = true;
    setActivePicker('library');
    setErrorMessage(null);
    setShowOpenSettingsAction(false);

    try {
      const permStatus = await ensureLibraryPermission();
      if (permStatus === 'blocked') {
        setErrorMessage(
          'El permiso de galería está desactivado para PantryGO. Habilitalo desde los ajustes del teléfono.',
        );
        setShowOpenSettingsAction(true);
        return;
      }
      if (permStatus === 'denied') {
        setErrorMessage('Necesitamos permiso para acceder a tus imágenes.');
        return;
      }

      await waitForActivityReady(220);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        orderedSelection: true,
        selectionLimit: availableSlots,
        allowsEditing: false,
        quality: 0.82,
        exif: false,
        base64: false,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        appendPickedAssets(result.assets, { autoOpenCropIfSingle: false });
      }
    } catch {
      setErrorMessage(
        'No pudimos abrir la galería en este momento. Esperá un segundo e intentá nuevamente.',
      );
    } finally {
      lastPickerClosedAtRef.current = Date.now();
      isPickerBusyRef.current = false;
      setActivePicker(null);
    }
  };

  const takePhoto = async (): Promise<void> => {
    if (isPickerBusyRef.current || isProcessing) {
      return;
    }
    const availableSlots = Math.max(0, MAX_RECEIPT_IMAGES_PER_SCAN - assetsRef.current.length);
    if (availableSlots <= 0) {
      setErrorMessage(`Podés cargar hasta ${MAX_RECEIPT_IMAGES_PER_SCAN} fotos por ticket.`);
      return;
    }

    isPickerBusyRef.current = true;
    setActivePicker('camera');
    setErrorMessage(null);
    setShowOpenSettingsAction(false);

    try {
      const permStatus = await ensureCameraPermission();
      if (permStatus === 'blocked') {
        setErrorMessage(
          'El permiso de cámara está desactivado para PantryGO. Habilitalo desde los ajustes del teléfono.',
        );
        setShowOpenSettingsAction(true);
        return;
      }
      if (permStatus === 'denied') {
        setErrorMessage('Necesitamos permiso para usar la cámara.');
        return;
      }

      await waitForActivityReady(280);
      const result = await launchCameraWithTransientRetry();
      if (!result.canceled && result.assets && result.assets.length > 0) {
        appendPickedAssets(result.assets, { autoOpenCropIfSingle: true });
      }
    } catch {
      setErrorMessage(
        'No pudimos abrir la cámara en este momento. Esperá un segundo y tocá el botón nuevamente.',
      );
    } finally {
      lastPickerClosedAtRef.current = Date.now();
      isPickerBusyRef.current = false;
      setActivePicker(null);
    }
  };

  const addDemoSamplePart = (): void => {
    if (remainingSlots <= 0) {
      return;
    }
    setErrorMessage(null);
    const nextIndex = assets.length;
    setAssets((prev) => [
      ...prev,
      {
        localId: `demo-${Date.now()}-${nextIndex}`,
        uri: nextIndex % 2 === 0 ? DEMO_SAMPLE_RECEIPT_URI_PART_1 : DEMO_SAMPLE_RECEIPT_URI_PART_2,
        mimeType: 'image/png',
        fileSize: 2048,
        base64Data: null,
        width: 320,
        height: 240,
        crop: null,
      },
    ]);
    setBatchIdempotencyKey(`demo-${Date.now()}`);
  };

  const moveAsset = (index: number, direction: -1 | 1): void => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= assets.length) {
      return;
    }
    setAssets((prev) => {
      const next = [...prev];
      const current = next[index]!;
      next[index] = next[targetIndex]!;
      next[targetIndex] = current;
      return next;
    });
    setBatchIdempotencyKey(createBatchKey());
  };

  const removeAsset = (localId: string): void => {
    setAssets((prev) => prev.filter((item) => item.localId !== localId));
    setBatchIdempotencyKey(createBatchKey());
    setErrorMessage(null);
  };

  const clearAllAssets = (): void => {
    setAssets([]);
    setEditingAssetId(null);
    setBatchIdempotencyKey(createBatchKey());
    setErrorMessage(null);
  };

  const handleApplyCrop = (crop: ReceiptNormalizedCrop | null): void => {
    if (!editingAssetId) {
      return;
    }
    setAssets((prev) =>
      prev.map((item) => (item.localId === editingAssetId ? { ...item, crop } : item)),
    );
    setBatchIdempotencyKey(createBatchKey());
    setEditingAssetId(null);
  };

  const handleUploadAndProcess = async (): Promise<void> => {
    if (!container || !household || assets.length === 0) return;
    setErrorMessage(null);
    setIsProcessing(true);
    try {
      const validated = parsePresentationInput(
        multiReceiptCaptureSchema,
        assets.map((entry) => ({
          localUri: entry.uri,
          mimeType: entry.mimeType,
          fileSizeBytes: entry.fileSize > 0 ? entry.fileSize : 1,
        })),
      );

      const receipt = await container.uploadAndProcessReceipt.execute({
        householdId: household.id,
        idempotencyKey: batchIdempotencyKey,
        images: validated.map((item, idx) => ({
          localUri: item.localUri,
          mimeType: item.mimeType,
          fileSizeBytes: item.fileSizeBytes,
          base64Data: assets[idx]?.base64Data ?? null,
          crop: assets[idx]?.crop ?? null,
        })),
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
      keyboardShouldPersistTaps="handled"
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
        Sacá una foto clara o sumá varias partes en orden (de arriba hacia abajo) si el ticket es
        largo. Se leen en tu celular desde la primera hasta la última foto.
      </Text>
      <View style={styles.tipBox}>
        <Text style={styles.tipText}>
          Tip: si un ticket no entra en una sola foto, sacalo en 2 o más partes dejando 1 o 2
          renglones repetidos en el corte; PantryGO los une en orden sin duplicar productos.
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
            Al sacar una foto abre enseguida el editor de recorte. También podés tocar &quot;✂
            Recortar&quot; en cualquier imagen cargada.
          </Text>
        </View>
      </Pressable>

      <ErrorBanner message={errorMessage} />

      {showOpenSettingsAction ? (
        <Button
          label="Abrir ajustes de permisos"
          variant="secondary"
          onPress={() => void Linking.openSettings()}
        />
      ) : null}

      <View style={styles.buttonRow}>
        <Button
          label={
            activePicker === 'camera'
              ? 'Abriendo cámara...'
              : assets.length > 0
                ? '+ Foto cámara'
                : 'Tomar foto'
          }
          loading={activePicker === 'camera'}
          disabled={isUiBusy || remainingSlots === 0}
          onPress={() => void takePhoto()}
          style={styles.flexButton}
        />
        <Button
          label={
            activePicker === 'library'
              ? 'Abriendo galería...'
              : assets.length > 0
                ? '+ Elegir fotos'
                : 'Elegir fotos'
          }
          variant="secondary"
          loading={activePicker === 'library'}
          disabled={isUiBusy || remainingSlots === 0}
          onPress={() => void pickMultipleFromLibrary()}
          style={styles.flexButton}
        />
      </View>

      {isDemoMode && remainingSlots > 0 ? (
        <Button
          label={
            assets.length > 0
              ? 'Agregar parte 2 de ejemplo (Demo)'
              : 'Usar ticket de ejemplo (Demo)'
          }
          variant="secondary"
          disabled={isUiBusy}
          onPress={addDemoSamplePart}
        />
      ) : null}

      {assets.length > 0 ? (
        <View style={styles.queueSection}>
          <View style={styles.queueHeader}>
            <Text style={styles.queueTitle}>
              Orden de lectura ({assets.length}/{MAX_RECEIPT_IMAGES_PER_SCAN})
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={isUiBusy}
              onPress={clearAllAssets}
              style={styles.clearButton}
            >
              <Text style={styles.clearButtonText}>Vaciar</Text>
            </Pressable>
          </View>

          {assets.length === 1 ? (
            <Text style={styles.queueHint}>
              ¿El ticket sigue más abajo? Tocá &quot;+ Foto cámara&quot; o &quot;+ Elegir
              fotos&quot; para sumar la siguiente parte.
            </Text>
          ) : (
            <Text style={styles.queueHint}>
              Se va a escanear de arriba hacia abajo: Parte 1 primero hasta Parte {assets.length}.
              Podés reordenar con Subir / Bajar si hace falta.
            </Text>
          )}

          {assets.map((entry, index) => {
            const isCropped = isCustomReceiptCrop(entry.crop);
            const previewHeight =
              assets.length === 1
                ? layout.isShortHeight
                  ? 200
                  : 260
                : layout.isShortHeight
                  ? 130
                  : 160;
            return (
              <View key={entry.localId} style={styles.photoCard}>
                <View style={styles.photoCardHeader}>
                  <View style={styles.orderBadge}>
                    <Text style={styles.orderBadgeText}>
                      {getPartBadgeLabel(index, assets.length)}
                      {isCropped ? ' · Recortada' : ''}
                    </Text>
                  </View>
                  <View style={styles.photoCardControls}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Recortar parte ${index + 1}`}
                      disabled={isUiBusy}
                      onPress={() => setEditingAssetId(entry.localId)}
                      style={[
                        styles.controlChip,
                        styles.cropChip,
                        isUiBusy && styles.controlChipDisabled,
                      ]}
                    >
                      <Text style={styles.cropChipText}>✂ Recortar</Text>
                    </Pressable>
                    {assets.length > 1 ? (
                      <>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Subir parte ${index + 1}`}
                          disabled={isUiBusy || index === 0}
                          onPress={() => moveAsset(index, -1)}
                          style={[
                            styles.controlChip,
                            (isUiBusy || index === 0) && styles.controlChipDisabled,
                          ]}
                        >
                          <Text style={styles.controlChipText}>↑ Subir</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Bajar parte ${index + 1}`}
                          disabled={isUiBusy || index === assets.length - 1}
                          onPress={() => moveAsset(index, 1)}
                          style={[
                            styles.controlChip,
                            (isUiBusy || index === assets.length - 1) &&
                              styles.controlChipDisabled,
                          ]}
                        >
                          <Text style={styles.controlChipText}>↓ Bajar</Text>
                        </Pressable>
                      </>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Quitar parte ${index + 1}`}
                      disabled={isUiBusy}
                      onPress={() => removeAsset(entry.localId)}
                      style={[styles.controlChip, styles.removeChip]}
                    >
                      <Text style={styles.removeChipText}>✕ Quitar</Text>
                    </Pressable>
                  </View>
                </View>

                <CroppedReceiptPreview
                  uri={entry.uri}
                  imageWidth={entry.width}
                  imageHeight={entry.height}
                  crop={entry.crop}
                  containerHeight={previewHeight}
                  onPress={isUiBusy ? undefined : () => setEditingAssetId(entry.localId)}
                />

                <Text style={styles.photoCardHint}>
                  {isCropped
                    ? 'Recorte aplicado · Tocá "✂ Recortar" si querés reajustar los bordes.'
                    : 'Tocá "✂ Recortar" o la imagen para acomodar los bordes del ticket.'}
                </Text>
              </View>
            );
          })}

          <Button
            label={
              isProcessing
                ? assets.length > 1
                  ? `Procesando ${assets.length} fotos...`
                  : 'Procesando ticket...'
                : assets.length > 1
                  ? `Procesar ticket (${assets.length} fotos en orden)`
                  : 'Procesar ticket'
            }
            loading={isProcessing}
            disabled={isUiBusy}
            onPress={() => void handleUploadAndProcess()}
          />
        </View>
      ) : null}

      {(() => {
        const editingIndex = editingAssetId
          ? assets.findIndex((item) => item.localId === editingAssetId)
          : -1;
        const editingAsset = editingIndex >= 0 ? assets[editingIndex] : null;
        if (!editingAsset) {
          return null;
        }
        return (
          <ReceiptImageCropModal
            visible
            imageUri={editingAsset.uri}
            imageWidth={editingAsset.width}
            imageHeight={editingAsset.height}
            initialCrop={editingAsset.crop}
            title={`Recortar ${getPartBadgeLabel(editingIndex, assets.length)}`}
            onCancel={() => setEditingAssetId(null)}
            onApply={handleApplyCrop}
          />
        );
      })()}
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
  queueSection: {
    gap: spacing.sm,
  },
  queueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  queueTitle: {
    fontSize: typography.body,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  queueHint: {
    fontSize: typography.small,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  clearButton: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
  },
  clearButtonText: {
    fontSize: typography.small,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  photoCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  photoCardHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  orderBadge: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.pill,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  orderBadgeText: {
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.primary,
  },
  photoCardControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  controlChip: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  controlChipDisabled: {
    opacity: 0.4,
  },
  controlChipText: {
    fontSize: typography.small,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  cropChip: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  cropChipText: {
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.primary,
  },
  removeChip: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerSoft,
  },
  removeChipText: {
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.danger,
  },
  photoCardHint: {
    fontSize: typography.small,
    color: colors.textSecondary,
  },
});
