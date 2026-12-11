import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ShoppingItem } from '../../../domain/entities/ShoppingList';
import { esAR } from '../../i18n/esAR';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface ShoppingItemRowProps {
  readonly item: ShoppingItem;
  readonly onToggleCompleted: (item: ShoppingItem) => void;
  readonly onMoveToInventory: (item: ShoppingItem) => void;
  readonly onDelete: (item: ShoppingItem) => void;
}

export function ShoppingItemRow({
  item,
  onToggleCompleted,
  onMoveToInventory,
  onDelete,
}: ShoppingItemRowProps): React.JSX.Element {
  const quantityText =
    item.quantity !== null
      ? `${item.quantity}${item.unit ? ` ${esAR.units[item.unit]}` : ''}`
      : null;

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: item.isCompleted }}
          onPress={() => onToggleCompleted(item)}
          style={styles.checkboxRow}
        >
          <View style={[styles.checkbox, item.isCompleted && styles.checkboxChecked]}>
            {item.isCompleted ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <View style={styles.textBlock}>
            <Text style={[styles.name, item.isCompleted && styles.nameCompleted]}>
              {item.name}
            </Text>
            {quantityText ? <Text style={styles.quantity}>{quantityText}</Text> : null}
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Eliminar ${item.name}`}
          onPress={() => onDelete(item)}
          style={styles.deleteButton}
        >
          <Text style={styles.deleteText}>Quitar</Text>
        </Pressable>
      </View>

      {item.isCompleted && !item.addedToInventory ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onMoveToInventory(item)}
          style={styles.moveCta}
        >
          <Text style={styles.moveCtaText}>¿Lo compraste? Agregar a Mi cocina</Text>
        </Pressable>
      ) : null}

      {item.addedToInventory ? (
        <Text style={styles.addedHint}>Ya agregado al inventario</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: spacing.md,
  },
  checkbox: {
    width: 24,
    height: 24,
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
    fontSize: 14,
  },
  textBlock: {
    flex: 1,
  },
  name: {
    fontSize: typography.body,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  nameCompleted: {
    textDecorationLine: 'line-through',
    color: colors.textSecondary,
  },
  quantity: {
    fontSize: typography.small,
    color: colors.textSecondary,
  },
  deleteButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  deleteText: {
    color: colors.danger,
    fontSize: typography.small,
    fontWeight: '600',
  },
  moveCta: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  moveCtaText: {
    color: colors.primary,
    fontSize: typography.caption,
    fontWeight: '700',
  },
  addedHint: {
    color: colors.primary,
    fontSize: typography.small,
    fontWeight: '600',
  },
});
