import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface SnackbarProps {
  readonly message: string | null;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly onDismiss: () => void;
}

export function Snackbar({
  message,
  actionLabel,
  onAction,
  onDismiss,
}: SnackbarProps): React.JSX.Element | null {
  if (!message) {
    return null;
  }

  return (
    <View accessibilityRole="alert" style={styles.container} testID="kitchen-snackbar">
      <Text style={styles.message} numberOfLines={2}>
        {message}
      </Text>
      <View style={styles.actions}>
        {actionLabel && onAction ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onAction();
              onDismiss();
            }}
            style={styles.actionButton}
          >
            <Text style={styles.actionText}>{actionLabel}</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar mensaje"
          onPress={onDismiss}
          style={styles.closeButton}
        >
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: spacing.md,
    left: spacing.md,
    right: spacing.md,
    backgroundColor: colors.textPrimary,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  message: {
    flex: 1,
    color: colors.onPrimary,
    fontSize: typography.caption,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  actionText: {
    color: colors.onPrimary,
    fontSize: typography.small,
    fontWeight: '700',
  },
  closeButton: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
  },
  closeText: {
    color: colors.border,
    fontSize: typography.caption,
    fontWeight: '700',
  },
});
