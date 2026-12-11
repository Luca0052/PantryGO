import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  CommonProductSuggestion,
  suggestCommonProducts,
} from '../../../domain/constants/commonProducts';
import {
  MEASUREMENT_UNITS,
  MeasurementUnit,
  MS_PER_DAY,
  STORAGE_LOCATIONS,
  StorageLocation,
} from '../../../domain/constants/pantryConstants';
import { InventoryItemDraft } from '../../../domain/entities/InventoryItem';
import { esAR } from '../../i18n/esAR';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { inventoryFormSchema, parsePresentationInput } from '../../validation/inputSchemas';
import { Button } from '../ui/Button';
import { ErrorBanner } from '../ui/ErrorBanner';
import { TextField } from '../ui/TextField';
import { formatDisplayDate } from './InventoryCard';

export interface InventoryFormExtraOptions {
  readonly markAsEssential: boolean;
}

interface InventoryFormProps {
  readonly initialValues?: Partial<InventoryItemDraft>;
  readonly initialIsEssential?: boolean;
  readonly submitLabel: string;
  readonly isSubmitting: boolean;
  readonly onSubmit: (
    draft: InventoryItemDraft,
    extra: InventoryFormExtraOptions,
  ) => Promise<void>;
}

function offsetIsoDate(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * MS_PER_DAY).toISOString().slice(0, 10);
}

const EXPIRATION_SHORTCUTS = [
  { label: 'Mañana', days: 1 },
  { label: '+3 días', days: 3 },
  { label: '+1 semana', days: 7 },
  { label: '+15 días', days: 15 },
  { label: '+1 mes', days: 30 },
] as const;

export function InventoryForm({
  initialValues,
  initialIsEssential = false,
  submitLabel,
  isSubmitting,
  onSubmit,
}: InventoryFormProps): React.JSX.Element {
  const layout = useResponsiveLayout();
  const isCreateMode = initialValues === undefined;
  const [name, setName] = useState(initialValues?.name ?? '');
  const [quantityText, setQuantityText] = useState(
    initialValues?.quantity !== undefined && initialValues.quantity !== null
      ? String(initialValues.quantity)
      : '1',
  );
  const [unit, setUnit] = useState<MeasurementUnit | null>(initialValues?.unit ?? 'unidad');
  const [location, setLocation] = useState<StorageLocation>(initialValues?.location ?? 'pantry');
  const [purchasedAt, setPurchasedAt] = useState(
    initialValues?.purchasedAt ?? (isCreateMode ? offsetIsoDate(0) : ''),
  );
  const [expirationDate, setExpirationDate] = useState(initialValues?.expirationDate ?? '');
  const [showCustomDates, setShowCustomDates] = useState(false);
  const [notes, setNotes] = useState(initialValues?.notes ?? '');
  const [markAsEssential, setMarkAsEssential] = useState(initialIsEssential);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const suggestions = useMemo(() => suggestCommonProducts(name, 5), [name]);

  const applySuggestion = (suggestion: CommonProductSuggestion): void => {
    setName(suggestion.name);
    setQuantityText(String(suggestion.defaultQuantity));
    setUnit(suggestion.defaultUnit);
    setLocation(suggestion.defaultLocation);
  };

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
      await onSubmit(validated, { markAsEssential });
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Revisá los campos antes de guardar.',
      );
    }
  };

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={[
        styles.container,
        {
          paddingHorizontal: layout.horizontalPadding,
          paddingBottom: Math.max(layout.insets.bottom, spacing.md) + spacing.lg,
          maxWidth: layout.contentMaxWidth,
        },
      ]}
    >
      <ErrorBanner message={errorMessage} />

      <TextField
        label="Nombre del alimento *"
        placeholder="Escribí ej. Leche, Huevos, Yerba..."
        value={name}
        onChangeText={setName}
      />

      {suggestions.length > 0 ? (
        <View style={styles.suggestionsBox}>
          <Text style={styles.helperCaption}>Sugerencias rápidas (completa unidad y ubicación):</Text>
          <View style={styles.chipRow}>
            {suggestions.map((s) => (
              <Pressable
                key={s.normalizedName}
                accessibilityRole="button"
                onPress={() => applySuggestion(s)}
                style={styles.suggestionChip}
              >
                <Text style={styles.suggestionChipText}>
                  + {s.name} ({s.defaultQuantity} {esAR.units[s.defaultUnit]} ·{' '}
                  {esAR.locations[s.defaultLocation]})
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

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

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: markAsEssential }}
        onPress={() => setMarkAsEssential((prev) => !prev)}
        style={[styles.essentialCard, markAsEssential && styles.essentialCardActive]}
      >
        <Text style={[styles.essentialTitle, markAsEssential && styles.essentialTitleActive]}>
          {markAsEssential ? '★ Es un Básico del hogar' : '☆ Marcar como Básico del hogar'}
        </Text>
        <Text style={styles.helperCaption}>
          Cuando se termine por completo y no quede otro en casa, se agregará solo a Compras.
        </Text>
      </Pressable>

      <Text style={styles.sectionLabel}>
        Vencimiento confirmado{' '}
        {expirationDate ? `(${formatDisplayDate(expirationDate)})` : '(opcional)'}
      </Text>
      <View style={styles.chipRow}>
        {EXPIRATION_SHORTCUTS.map((shortcut) => {
          const targetIso = offsetIsoDate(shortcut.days);
          const active = expirationDate === targetIso;
          return (
            <Pressable
              key={shortcut.label}
              accessibilityRole="button"
              onPress={() => setExpirationDate(active ? '' : targetIso)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {shortcut.label}
              </Text>
            </Pressable>
          );
        })}
        {expirationDate ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setExpirationDate('')}
            style={styles.clearChip}
          >
            <Text style={styles.clearChipText}>Sin fecha</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.sectionLabel}>
        Fecha de compra {purchasedAt ? `(${formatDisplayDate(purchasedAt)})` : '(opcional)'}
      </Text>
      <View style={styles.chipRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setPurchasedAt(offsetIsoDate(0))}
          style={[styles.chip, purchasedAt === offsetIsoDate(0) && styles.chipActive]}
        >
          <Text
            style={[
              styles.chipText,
              purchasedAt === offsetIsoDate(0) && styles.chipTextActive,
            ]}
          >
            Hoy
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setPurchasedAt(offsetIsoDate(-1))}
          style={[styles.chip, purchasedAt === offsetIsoDate(-1) && styles.chipActive]}
        >
          <Text
            style={[
              styles.chipText,
              purchasedAt === offsetIsoDate(-1) && styles.chipTextActive,
            ]}
          >
            Ayer
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowCustomDates((prev) => !prev)}
          style={styles.chip}
        >
          <Text style={styles.chipText}>
            {showCustomDates ? 'Ocultar fecha exacta' : 'Otra fecha exacta...'}
          </Text>
        </Pressable>
      </View>

      {showCustomDates ? (
        <View>
          <TextField
            label="Vencimiento exacto (AAAA-MM-DD)"
            placeholder="Ej. 2026-12-28"
            value={expirationDate}
            onChangeText={setExpirationDate}
          />
          <TextField
            label="Compra exacta (AAAA-MM-DD)"
            placeholder="Ej. 2026-12-11"
            value={purchasedAt}
            onChangeText={setPurchasedAt}
          />
        </View>
      ) : null}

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
    width: '100%',
    alignSelf: 'center',
    paddingTop: spacing.lg,
  },
  sectionLabel: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  helperCaption: {
    fontSize: typography.small,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  suggestionsBox: {
    marginBottom: spacing.sm,
  },
  suggestionChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  suggestionChipText: {
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.primary,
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
  clearChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.dangerSoft,
  },
  clearChipText: {
    fontSize: typography.caption,
    color: colors.danger,
    fontWeight: '600',
  },
  essentialCard: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: 2,
  },
  essentialCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  essentialTitle: {
    fontSize: typography.caption,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  essentialTitleActive: {
    color: colors.primary,
  },
});
