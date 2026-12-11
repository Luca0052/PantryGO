import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  MEASUREMENT_UNITS,
  MeasurementUnit,
  STORAGE_LOCATIONS,
  StorageLocation,
} from '../../../domain/constants/pantryConstants';
import { InventoryItemDraft } from '../../../domain/entities/InventoryItem';
import { esAR } from '../../i18n/esAR';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { inventoryFormSchema, parsePresentationInput } from '../../validation/inputSchemas';
import { Button } from '../ui/Button';
import { ErrorBanner } from '../ui/ErrorBanner';
import { TextField } from '../ui/TextField';

interface InventoryFormProps {
  readonly initialValues?: Partial<InventoryItemDraft>;
  readonly submitLabel: string;
  readonly isSubmitting: boolean;
  readonly onSubmit: (draft: InventoryItemDraft) => Promise<void>;
}

export function InventoryForm({
  initialValues,
  submitLabel,
  isSubmitting,
  onSubmit,
}: InventoryFormProps): React.JSX.Element {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [quantityText, setQuantityText] = useState(
    initialValues?.quantity !== undefined && initialValues.quantity !== null
      ? String(initialValues.quantity)
      : '1',
  );
  const [unit, setUnit] = useState<MeasurementUnit | null>(initialValues?.unit ?? 'unidad');
  const [location, setLocation] = useState<StorageLocation>(initialValues?.location ?? 'pantry');
  const [purchasedAt, setPurchasedAt] = useState(initialValues?.purchasedAt ?? '');
  const [expirationDate, setExpirationDate] = useState(initialValues?.expirationDate ?? '');
  const [notes, setNotes] = useState(initialValues?.notes ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handlePressSubmit = async (): Promise<void> => {
    setErrorMessage(null);
    try {
      const validated = parsePresentationInput(inventoryFormSchema, {
        name,
        quantity: quantityText,
        unit,
        location,
        purchasedAt,
        expirationDate,
        notes,
      });
      await onSubmit(validated);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Revisá los campos antes de guardar.',
      );
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ErrorBanner message={errorMessage} />

      <TextField
        label="Nombre del alimento *"
        placeholder="Ej. Leche entera"
        value={name}
        onChangeText={setName}
      />

      <TextField
        label="Cantidad"
        placeholder="Ej. 1"
        keyboardType="decimal-pad"
        value={quantityText}
        onChangeText={setQuantityText}
      />

      <Text style={styles.sectionLabel}>Unidad</Text>
      <View style={styles.chipRow}>
        {MEASUREMENT_UNITS.map((candidate) => {
          const active = unit === candidate;
          return (
            <Pressable
              key={candidate}
              accessibilityRole="button"
              onPress={() => setUnit(active ? null : candidate)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {esAR.units[candidate]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionLabel}>Ubicación *</Text>
      <View style={styles.chipRow}>
        {STORAGE_LOCATIONS.map((candidate) => {
          const active = location === candidate;
          return (
            <Pressable
              key={candidate}
              accessibilityRole="button"
              onPress={() => setLocation(candidate)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {esAR.locations[candidate]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <TextField
        label="Fecha de compra (opcional, AAAA-MM-DD)"
        placeholder="2026-12-10"
        value={purchasedAt}
        onChangeText={setPurchasedAt}
      />

      <TextField
        label="Fecha de vencimiento confirmada (opcional, AAAA-MM-DD)"
        placeholder="Dejar vacío si no figura en el envase"
        value={expirationDate}
        onChangeText={setExpirationDate}
      />

      <TextField
        label="Notas (opcional)"
        placeholder="Ej. Envase abierto"
        value={notes}
        onChangeText={setNotes}
        multiline
      />

      <Button label={submitLabel} loading={isSubmitting} onPress={() => void handlePressSubmit()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  sectionLabel: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: typography.caption,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  chipTextActive: {
    color: colors.onPrimary,
  },
});
