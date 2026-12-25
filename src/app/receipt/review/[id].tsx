import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Receipt, splitReceiptStoragePaths } from '../../../domain/entities/Receipt';
import {
  EditableReceiptLineState,
  ReceiptReviewLineCard,
  toEditableReceiptLine,
} from '../../../presentation/components/receipts/ReceiptReviewLineCard';
import { Button } from '../../../presentation/components/ui/Button';
import { ErrorBanner } from '../../../presentation/components/ui/ErrorBanner';
import { useAppContext } from '../../../presentation/context/AppContext';
import { presentErrorMessage } from '../../../presentation/errors/presentError';
import { useBlockHardwareBack } from '../../../presentation/hooks/useBlockHardwareBack';
import { useResponsiveLayout } from '../../../presentation/hooks/useResponsiveLayout';
import { esAR } from '../../../presentation/i18n/esAR';
import { colors, radii, spacing, typography } from '../../../presentation/theme/tokens';

export default function ReceiptReviewScreen(): React.JSX.Element {
  useBlockHardwareBack();
  const layout = useResponsiveLayout();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { container, household, handleHouseholdError } = useAppContext();
  const router = useRouter();

  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [lines, setLines] = useState<readonly EditableReceiptLineState[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadReview = useCallback(async () => {
    if (!container || !household || !id) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await container.getReceiptReview.getForReview(household.id, id);
      setReceipt(data.receipt);
      const orderedLines = data.items.map(toEditableReceiptLine);
      setLines(orderedLines);
    } catch (error) {
      if (await handleHouseholdError(error)) {
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [container, household, id, handleHouseholdError]);

  useEffect(() => {
    void loadReview();
  }, [loadReview]);

  const handleUpdateLine = (updated: EditableReceiptLineState): void => {
    setLines((prev) =>
      prev.map((line) => (line.receiptItemId === updated.receiptItemId ? updated : line)),
    );
  };

  const handleSelectAll = (): void => {
    setLines((prev) => prev.map((line) => ({ ...line, isSelected: true })));
  };

  const handleDeselectAll = (): void => {
    setLines((prev) => prev.map((line) => ({ ...line, isSelected: false })));
  };

  const handleConfirmSelected = async (): Promise<void> => {
    if (!container || !household || !receipt) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await container.confirmReceipt.execute({
        householdId: household.id,
        receiptId: receipt.id,
        items: lines.map((line) => {
          const parsedQty = line.quantityText.trim().replace(',', '.');
          const numericQty = parsedQty === '' ? null : Number(parsedQty);
          const quantity =
            numericQty === null ? null : Number.isFinite(numericQty) ? numericQty : Number.NaN;
          return {
            receiptItemId: line.receiptItemId,
            isSelected: line.isSelected,
            name: line.name,
            quantity,
            unit: line.unit,
            location: line.location,
          };
        }),
      });
      if (result.addedItems.length >= 0) {
        router.replace('/(tabs)/kitchen');
      }
    } catch (error) {
      if (await handleHouseholdError(error)) {
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDiscard = async (): Promise<void> => {
    if (!container || !household || !receipt) return;
    setIsSubmitting(true);
    try {
      await container.discardOrDeleteReceipt.discard(household.id, receipt.id);
      router.replace('/(tabs)');
    } catch (error) {
      if (await handleHouseholdError(error)) {
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetry = async (): Promise<void> => {
    if (!container || !household || !receipt) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await container.uploadAndProcessReceipt.retryProcessing(household.id, receipt.id);
      await loadReview();
    } catch (error) {
      if (await handleHouseholdError(error)) {
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const reviewCount = lines.filter((line) => line.needsReview).length;
  const selectedCount = lines.filter((line) => line.isSelected).length;
  const photoCount = receipt ? splitReceiptStoragePaths(receipt.storagePath).length : 1;

  return (
    <ScrollView
      style={styles.screen}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: layout.horizontalPadding,
          paddingBottom: Math.max(layout.insets.bottom, spacing.md) + spacing.lg,
          maxWidth: layout.contentMaxWidth,
        },
      ]}
    >
      {receipt?.merchant || photoCount > 1 ? (
        <Text style={styles.meta}>
          {receipt?.merchant ? `Comercio: ${receipt.merchant}` : 'Ticket largo'}
          {receipt?.purchaseDate ? ` · ${receipt.purchaseDate}` : ''}
          {photoCount > 1 ? ` · Unificado de ${photoCount} fotos` : ''}
        </Text>
      ) : null}

      <View style={styles.summaryBanner}>
        <Text style={styles.summaryText}>
          {reviewCount > 0
            ? `${reviewCount} ${reviewCount === 1 ? 'línea marcada para revisar' : 'líneas marcadas para revisar'} · ${selectedCount} seleccionados`
            : `Todas las líneas claras · ${selectedCount} seleccionados`}
        </Text>
      </View>

      <ErrorBanner message={errorMessage} />

      {lines.length > 0 ? (
        <View style={styles.bulkRow}>
          <Button
            label="Seleccionar todos"
            variant="secondary"
            disabled={isSubmitting || selectedCount === lines.length}
            onPress={handleSelectAll}
            style={styles.bulkButton}
          />
          <Button
            label="Deseleccionar todos"
            variant="secondary"
            disabled={isSubmitting || selectedCount === 0}
            onPress={handleDeselectAll}
            style={styles.bulkButton}
          />
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No encontramos productos en este ticket</Text>
          <Text style={styles.emptyText}>
            Tocá &quot;{esAR.receipts.retryProcessing}&quot; para volver a leer la foto o descartá
            el ticket para sacar una imagen más clara.
          </Text>
        </View>
      )}

      {lines.map((line) => (
        <ReceiptReviewLineCard key={line.receiptItemId} line={line} onChange={handleUpdateLine} />
      ))}

      <View style={styles.actions}>
        <Button
          label={`${esAR.receipts.confirmSelected} (${selectedCount})`}
          loading={isSubmitting}
          onPress={() => void handleConfirmSelected()}
        />
        <Button
          label={esAR.receipts.retryProcessing}
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => void handleRetry()}
        />
        <Button
          label={esAR.receipts.discardTicket}
          variant="danger"
          disabled={isSubmitting}
          onPress={() => void handleDiscard()}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    width: '100%',
    alignSelf: 'center',
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  meta: {
    fontSize: typography.caption,
    color: colors.textSecondary,
  },
  summaryBanner: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.xs,
  },
  summaryText: {
    color: colors.primary,
    fontSize: typography.small,
    fontWeight: '700',
  },
  bulkRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  bulkButton: {
    flex: 1,
    minWidth: 140,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  emptyTitle: {
    fontSize: typography.body,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  emptyText: {
    fontSize: typography.caption,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});
