import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  MEASUREMENT_UNITS,
  MeasurementUnit,
  STORAGE_LOCATIONS,
  StorageLocation,
} from '../../../domain/constants/pantryConstants';
import { ReceiptItem } from '../../../domain/entities/Receipt';
import { esAR } from '../../i18n/esAR';
import { colors, radii, spacing, typography } from '../../theme/tokens';

export interface EditableReceiptLineState {
  readonly receiptItemId: string;
  readonly rawLine: string;
  readonly needsReview: boolean;
  readonly price: number | null;
  readonly isSelected: boolean;
  readonly name: string;
  readonly quantityText: string;
  readonly unit: MeasurementUnit | null;
  readonly location: StorageLocation;
}

export function toEditableReceiptLine(item: ReceiptItem): EditableReceiptLineState {
  const initialQty = item.confirmedQuantity ?? item.quantity;
  return {
    receiptItemId: item.id,
    rawLine: item.rawLine,
    needsReview: item.needsReview,
    price: item.price,
    isSelected: item.isSelected,
    name: item.confirmedName ?? item.detectedName ?? '',
    quantityText: initialQty !== null ? String(initialQty) : '',
    unit: item.confirmedUnit ?? item.unit,
    location: item.confirmedLocation,
  };
}

interface ReceiptReviewLineCardProps {
  readonly line: EditableReceiptLineState;
  readonly onChange: (updated: EditableReceiptLineState) => void;
}

export function ReceiptReviewLineCard({
  line,
  onChange,
}: ReceiptReviewLineCardProps): React.JSX.Element {
  return (
    <View style={[styles.card, !line.isSelected && styles.cardDeselected]}>
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: line.isSelected }}
          onPress={() => onChange({ ...line, isSelected: !line.isSelected })}
          style={styles.toggleRow}
        >
          <View style={[styles.checkbox, line.isSelected && styles.checkboxChecked]}>
            {line.isSelected ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.rawLine} numberOfLines={1}>
            Ticket: {line.rawLine}
          </Text>
        </Pressable>

        {line.price !== null ? <Text style={styles.price}>${line.price.toFixed(0)}</Text> : null}
      </View>

      {line.needsReview ? (
        <View style={styles.warningPill}>
          <Text style={styles.warningText}>{esAR.receipts.reviewWarning}</Text>
        </View>
      ) : null}

      <TextInput
        accessibilityLabel="Nombre del producto"
        placeholder="Nombre del producto"
        value={line.name}
        onChangeText={(name) => onChange({ ...line, name })}
        style={styles.input}
      />

      <View style={styles.qtyRow}>
        <TextInput
          accessibilityLabel="Cantidad"
          placeholder="Cantidad"
          keyboardType="decimal-pad"
          value={line.quantityText}
          onChangeText={(quantityText) => onChange({ ...line, quantityText })}
          style={[styles.input, styles.qtyInput]}
        />
        <View style={styles.unitChips}>
          {MEASUREMENT_UNITS.map((unitCandidate) => {
            const active = line.unit === unitCandidate;
            return (
              <Pressable
                key={unitCandidate}
                onPress={() => onChange({ ...line, unit: active ? null : unitCandidate })}
                style={[styles.smallChip, active && styles.smallChipActive]}
              >
                <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                  {esAR.units[unitCandidate]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.locationRow}>
        {STORAGE_LOCATIONS.map((loc) => {
          const active = line.location === loc;
          return (
            <Pressable
              key={loc}
              onPress={() => onChange({ ...line, location: loc })}
              style={[styles.smallChip, active && styles.smallChipActive]}
            >
              <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                {esAR.locations[loc]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  cardDeselected: {
    opacity: 0.6,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: spacing.sm,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
  },
  checkmark: {
    color: colors.onPrimary,
    fontWeight: '700',
    fontSize: 13,
  },
  rawLine: {
    flex: 1,
    fontSize: typography.small,
    color: colors.textSecondary,
  },
  price: {
    fontSize: typography.caption,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  warningPill: {
    backgroundColor: colors.warningSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
  },
  warningText: {
    color: colors.warning,
    fontSize: typography.small,
    fontWeight: '700',
  },
  input: {
    minHeight: 42,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    fontSize: typography.caption,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  qtyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  qtyInput: {
    width: 86,
  },
  unitChips: {
    flex: 1,
    minWidth: 170,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  locationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  smallChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  smallChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  smallChipText: {
    fontSize: typography.small,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  smallChipTextActive: {
    color: colors.onPrimary,
  },
});
