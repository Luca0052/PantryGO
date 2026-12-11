import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  calculateExpirationUrgency,
  InventoryItem,
} from '../../../domain/entities/InventoryItem';
import { esAR } from '../../i18n/esAR';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface InventoryCardProps {
  readonly item: InventoryItem;
  readonly referenceDateIso: string;
  readonly isEssential?: boolean;
  readonly onConsume: (item: InventoryItem) => void;
  readonly onEdit: (item: InventoryItem) => void;
  readonly onToggleEssential?: (item: InventoryItem) => void;
  readonly onQuickDecrement?: (item: InventoryItem) => void;
  readonly onQuickIncrement?: (item: InventoryItem) => void;
}

export function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return isoDate;
  }
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function InventoryCard({
  item,
  referenceDateIso,
  isEssential = false,
  onConsume,
  onEdit,
  onToggleEssential,
  onQuickDecrement,
  onQuickIncrement,
}: InventoryCardProps): React.JSX.Element {
  const urgency = calculateExpirationUrgency(item.expirationDate, referenceDateIso);
  const quantityLabel =
    item.quantity !== null
      ? `${item.quantity}${item.unit ? ` ${esAR.units[item.unit]}` : ''}`
      : 'Cantidad sin especificar';

  return (
    <View style={styles.card} testID={`inventory-card-${item.id}`}>
      <View style={styles.headerRow}>
        <Text style={styles.name}>{item.name}</Text>
        <View style={styles.badgesRight}>
          {onToggleEssential ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isEssential
                  ? `Quitar ${item.name} de básicos`
                  : `Marcar ${item.name} como básico`
              }
              onPress={() => onToggleEssential(item)}
              style={[styles.essentialChip, isEssential && styles.essentialChipActive]}
            >
              <Text style={[styles.essentialText, isEssential && styles.essentialTextActive]}>
                {isEssential ? '★ Básico' : '☆ Básico'}
              </Text>
            </Pressable>
          ) : null}
          <View style={styles.locationBadge}>
            <Text style={styles.locationText}>{esAR.locations[item.location]}</Text>
          </View>
        </View>
      </View>

      <View style={styles.quantityRow}>
        <Text style={styles.meta}>{quantityLabel}</Text>
        {onQuickDecrement && onQuickIncrement ? (
          <View style={styles.stepperGroup}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Restar 1 a ${item.name}`}
              onPress={() => onQuickDecrement(item)}
              style={styles.stepperButton}
            >
              <Text style={styles.stepperText}>−1</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Sumar 1 a ${item.name}`}
              onPress={() => onQuickIncrement(item)}
              style={styles.stepperButton}
            >
              <Text style={styles.stepperText}>+1</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {item.expirationDate ? (
        <View
          style={[
            styles.expirationBadge,
            urgency === 'expired'
              ? styles.expiredBadge
              : urgency === 'expiring_soon'
                ? styles.soonBadge
                : styles.freshBadge,
          ]}
        >
          <Text
            style={[
              styles.expirationText,
              urgency === 'expired'
                ? styles.expiredText
                : urgency === 'expiring_soon'
                  ? styles.soonText
                  : styles.freshText,
            ]}
          >
            {urgency === 'expired'
              ? `${esAR.expiration.expired}: ${item.expirationDate}`
              : urgency === 'expiring_soon'
                ? `${esAR.expiration.expiringSoon}: ${item.expirationDate}`
                : `Vence: ${formatDisplayDate(item.expirationDate)}`}
          </Text>
        </View>
      ) : null}

      <View style={styles.actionsRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Marcar ${item.name} como consumido`}
          onPress={() => onConsume(item)}
          style={styles.consumeButton}
        >
          <Text style={styles.consumeButtonText}>Consumido</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Editar ${item.name}`}
          onPress={() => onEdit(item)}
          style={styles.editButton}
        >
          <Text style={styles.editButtonText}>Editar</Text>
        </Pressable>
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
    padding: spacing.lg,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  badgesRight: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    fontSize: typography.subtitle,
    lineHeight: 24,
    fontWeight: '700',
    color: colors.textPrimary,
    flex: 1,
    minWidth: 140,
  },
  essentialChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  essentialChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  essentialText: {
    fontSize: typography.small,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  essentialTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  locationBadge: {
    backgroundColor: colors.neutralBadge,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
  },
  locationText: {
    fontSize: typography.small,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  quantityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  meta: {
    fontSize: typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
    flexShrink: 1,
  },
  stepperGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  stepperButton: {
    minWidth: 40,
    minHeight: 32,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperText: {
    fontSize: typography.caption,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  expirationBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
  },
  expiredBadge: {
    backgroundColor: colors.dangerSoft,
  },
  soonBadge: {
    backgroundColor: colors.warningSoft,
  },
  freshBadge: {
    backgroundColor: colors.primarySoft,
  },
  expirationText: {
    fontSize: typography.small,
    fontWeight: '700',
  },
  expiredText: {
    color: colors.danger,
  },
  soonText: {
    color: colors.warning,
  },
  freshText: {
    color: colors.primary,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  consumeButton: {
    flex: 1,
    minWidth: 110,
    minHeight: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consumeButtonText: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: typography.caption,
    textAlign: 'center',
    paddingHorizontal: 2,
  },
  editButton: {
    minWidth: 88,
    minHeight: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editButtonText: {
    color: colors.textPrimary,
    fontWeight: '600',
    fontSize: typography.caption,
    textAlign: 'center',
    paddingHorizontal: 2,
  },
});
