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
  readonly onConsume: (item: InventoryItem) => void;
  readonly onEdit: (item: InventoryItem) => void;
}

export function InventoryCard({
  item,
  referenceDateIso,
  onConsume,
  onEdit,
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
        <View style={styles.locationBadge}>
          <Text style={styles.locationText}>{esAR.locations[item.location]}</Text>
        </View>
      </View>

      <Text style={styles.meta}>{quantityLabel}</Text>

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
                : `Vence: ${item.expirationDate}`}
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
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  name: {
    fontSize: typography.subtitle,
    fontWeight: '700',
    color: colors.textPrimary,
    flex: 1,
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
  meta: {
    fontSize: typography.caption,
    color: colors.textSecondary,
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
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  consumeButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consumeButtonText: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: typography.caption,
  },
  editButton: {
    minWidth: 96,
    minHeight: 42,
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
  },
});
