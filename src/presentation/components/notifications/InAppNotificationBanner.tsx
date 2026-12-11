import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  InAppNotificationPayload,
  subscribeToInAppNotifications,
} from '../../../infrastructure/notifications/InAppNotificationBus';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface InAppNotificationBannerProps {
  readonly onOpenKitchen: () => void;
}

export function InAppNotificationBanner({
  onOpenKitchen,
}: InAppNotificationBannerProps): React.JSX.Element | null {
  const insets = useSafeAreaInsets();
  const [activeNotification, setActiveNotification] = useState<InAppNotificationPayload | null>(
    null,
  );

  useEffect(() => {
    return subscribeToInAppNotifications((payload) => {
      setActiveNotification(payload);
    });
  }, []);

  if (!activeNotification) {
    return null;
  }

  return (
    <View
      accessibilityRole="alert"
      style={[styles.wrapper, { top: Math.max(insets.top, spacing.md) + spacing.xs }]}
      testID="in-app-notification-banner"
    >
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.badge}>RECORDATORIO PANTRYGO</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar aviso"
            onPress={() => setActiveNotification(null)}
          >
            <Text style={styles.dismissText}>Cerrar</Text>
          </Pressable>
        </View>

        <Text style={styles.title}>{activeNotification.digest.title}</Text>
        <Text style={styles.body}>{activeNotification.digest.body}</Text>

        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setActiveNotification(null);
            onOpenKitchen();
          }}
          style={styles.ctaButton}
        >
          <Text style={styles.ctaText}>Ver en Mi cocina</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    top: spacing.lg,
    left: spacing.md,
    right: spacing.md,
    zIndex: 1000,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: colors.textPrimary,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.xs,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    fontSize: typography.small,
    fontWeight: '800',
    color: colors.primarySoft,
    letterSpacing: 0.6,
  },
  dismissText: {
    fontSize: typography.small,
    fontWeight: '600',
    color: colors.border,
  },
  title: {
    fontSize: typography.body,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  body: {
    fontSize: typography.caption,
    color: colors.surfaceMuted,
  },
  ctaButton: {
    marginTop: spacing.xs,
    alignSelf: 'flex-start',
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
  },
  ctaText: {
    color: colors.onPrimary,
    fontSize: typography.caption,
    fontWeight: '700',
  },
});
