import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { InventoryItem } from '../../domain/entities/InventoryItem';
import { ShoppingItem } from '../../domain/entities/ShoppingList';
import { Button } from '../../presentation/components/ui/Button';
import { EmptyState } from '../../presentation/components/ui/EmptyState';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { useResponsiveLayout } from '../../presentation/hooks/useResponsiveLayout';
import { esAR } from '../../presentation/i18n/esAR';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';

export default function HomeScreen(): React.JSX.Element {
  const { container, session, household, handleHouseholdError } = useAppContext();
  const router = useRouter();
  const layout = useResponsiveLayout();

  const [totalActiveCount, setTotalActiveCount] = useState(0);
  const [expiringItems, setExpiringItems] = useState<readonly InventoryItem[]>([]);
  const [pendingShopping, setPendingShopping] = useState<readonly ShoppingItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadSummary = useCallback(async () => {
    if (!container || !household) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [inventorySummary, shoppingSnapshot] = await Promise.all([
        container.listInventory.execute({ householdId: household.id }),
        container.getShoppingList.execute(household.id),
      ]);
      setTotalActiveCount(inventorySummary.totalActiveCount);
      setExpiringItems(inventorySummary.expiringSoonItems);
      setPendingShopping(shoppingSnapshot.items.filter((item) => !item.isCompleted).slice(0, 5));
    } catch (error) {
      if (await handleHouseholdError(error)) {
        setTotalActiveCount(0);
        setExpiringItems([]);
        setPendingShopping([]);
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [container, household, handleHouseholdError]);

  useFocusEffect(
    useCallback(() => {
      void loadSummary();
    }, [loadSummary]),
  );

  const greetingName = session?.displayName ? `, ${session.displayName}` : '';

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        {
          paddingHorizontal: layout.horizontalPadding,
          maxWidth: layout.contentMaxWidth,
        },
      ]}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void loadSummary()} />}
    >
      <Text style={styles.greeting}>Hola{greetingName}</Text>
      <Text style={styles.householdName}>{household?.name ?? 'Mi hogar'}</Text>

      <ErrorBanner message={errorMessage} />

      <View style={styles.summaryCard}>
        <Text style={styles.summaryCount}>{totalActiveCount}</Text>
        <Text style={styles.summaryLabel}>{esAR.home.activeItemsLabel}</Text>
      </View>

      <View style={styles.ctaStack}>
        <Button
          label={esAR.home.scanReceiptCta}
          onPress={() => router.navigate('/receipt/capture')}
        />
        <Button
          label={esAR.home.addFoodCta}
          variant="secondary"
          onPress={() => router.navigate('/inventory/add')}
        />
      </View>

      <Text style={styles.sectionTitle}>{esAR.home.expiringTitle}</Text>
      {expiringItems.length === 0 ? (
        <EmptyState
          title="Sin vencimientos próximos"
          description={esAR.home.expiringEmpty}
        />
      ) : (
        expiringItems.map((item) => (
          <View key={item.id} style={styles.rowCard}>
            <Text style={styles.rowTitle}>{item.name}</Text>
            <Text style={styles.rowMeta}>
              {esAR.locations[item.location]} · Vence {item.expirationDate}
            </Text>
          </View>
        ))
      )}

      <Text style={styles.sectionTitle}>{esAR.home.shoppingPreviewTitle}</Text>
      {pendingShopping.length === 0 ? (
        <EmptyState title="Todo comprado" description={esAR.home.shoppingPreviewEmpty} />
      ) : (
        pendingShopping.map((item) => (
          <View key={item.id} style={styles.rowCard}>
            <Text style={styles.rowTitle}>{item.name}</Text>
            {item.quantity !== null ? (
              <Text style={styles.rowMeta}>
                {item.quantity}
                {item.unit ? ` ${esAR.units[item.unit]}` : ''}
              </Text>
            ) : null}
          </View>
        ))
      )}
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
    paddingVertical: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  greeting: {
    fontSize: typography.title,
    lineHeight: 30,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  householdName: {
    fontSize: typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  summaryCard: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.lg,
    padding: spacing.lg,
    alignItems: 'center',
  },
  summaryCount: {
    fontSize: 36,
    fontWeight: '800',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.primary,
  },
  ctaStack: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: typography.subtitle,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.sm,
  },
  rowCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  rowTitle: {
    fontSize: typography.body,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  rowMeta: {
    fontSize: typography.small,
    color: colors.textSecondary,
    marginTop: 2,
  },
});
