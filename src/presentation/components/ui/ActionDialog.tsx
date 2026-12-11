import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { Button, ButtonVariant } from './Button';

export interface DialogAction {
  readonly label: string;
  readonly variant?: ButtonVariant;
  readonly onPress: () => void;
}

interface ActionDialogProps {
  readonly visible: boolean;
  readonly title: string;
  readonly message: string;
  readonly actions: readonly DialogAction[];
  readonly onClose: () => void;
}

export function ActionDialog({
  visible,
  title,
  message,
  actions,
  onClose,
}: ActionDialogProps): React.JSX.Element {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={() => undefined}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.message}>{message}</Text>
            <View style={styles.actions}>
              {actions.map((action) => (
                <Button
                  key={action.label}
                  label={action.label}
                  variant={action.variant ?? 'secondary'}
                  onPress={() => {
                    onClose();
                    action.onPress();
                  }}
                />
              ))}
              <Button label="Cancelar" variant="ghost" onPress={onClose} />
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(22, 36, 27, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '86%',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
  },
  scrollContent: {
    gap: spacing.md,
  },
  title: {
    fontSize: typography.subtitle,
    lineHeight: 24,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  message: {
    fontSize: typography.caption,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
