import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { StorageLocation } from '../../domain/constants/pantryConstants';
import { InventoryItem } from '../../domain/entities/InventoryItem';
import { InventoryCard } from '../../presentation/components/inventory/InventoryCard';
import { ActionDialog, DialogAction } from '../../presentation/components/ui/ActionDialog';
import { Button } from '../../presentation/components/ui/Button';
import { EmptyState } from '../../presentation/components/ui/EmptyState';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { esAR } from '../../presentation/i18n/esAR';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';

const LOCATION_TABS: readonly (StorageLocation | 'all')[] = [
  'all',
  'fridge',
  'freezer',
  'pantry',
  'other',
];

export default function KitchenScreen(): React.JSX.Element {
  const { container, household } = useAppContext();
  const router = useRouter();

  const [items, setItems] = useState<readonly InventoryItem[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<StorageLocation | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [consumeTarget, setConsumeTarget] = useState<InventoryItem | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);

  const loadItems = useCallback(async () => {
    if (!container || !household) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const result = await container.listInventory.execute({
        householdId: household.id,
        location: selectedLocation,
        searchQuery,
      });
      setItems(result.items);
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [container, household, selectedLocation, searchQuery]);

  useFocusEffect(
    useCallback(() => {
      void loadItems();
    }, [loadItems]),
  );

  const runConsume = (item: InventoryItem, amountConsumed: number | null): void => {
    if (!container || !household) return;
    void container.consumeInventoryItem
      .consume({
        householdId: household.id,
        itemId: item.id,
        amountConsumed,
      })
      .then(loadItems)
      .catch((err) => setErrorMessage(presentErrorMessage(err)));
  };

  const consumeActions: DialogAction[] = consumeTarget
    ? [
        ...(consumeTarget.quantity !== null && consumeTarget.quantity > 1
          ? [
              {
                label: 'Restar 1',
                variant: 'secondary' as const,
                onPress: () => runConsume(consumeTarget, 1),
              },
            ]
          : []),
        {
          label: 'Todo consumido',
          variant: 'primary' as const,
          onPress: () => runConsume(consumeTarget, null),
        },
      ]
    : [];

  return (
    <View style={styles.screen}>
      <View style={styles.topControls}>
        <TextInput
          accessibilityLabel="Buscar alimentos"
          placeholder="Buscar alimento..."
          placeholderTextColor={colors.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={styles.searchInput}
        />

        <View style={styles.filterRow}>
          {LOCATION_TABS.map((loc) => {
            const active = selectedLocation === loc;
            return (
              <Pressable
                key={loc}
                accessibilityRole="button"
                onPress={() => setSelectedLocation(loc)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {esAR.locations[loc]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.quickActions}>
          <Button
            label="Agregar"
            onPress={() => router.push('/inventory/add')}
            style={styles.halfButton}
          />
          <Button
            label="Escanear ticket"
            variant="secondary"
            onPress={() => router.push('/receipt/capture')}
            style={styles.halfButton}
          />
        </View>

        <ErrorBanner message={errorMessage} />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        refreshing={isLoading}
        onRefresh={() => void loadItems()}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            title="Sin alimentos en esta vista"
            description="Agregá alimentos manualmente o escaneá un ticket de compra."
          />
        }
        renderItem={({ item }) => (
          <InventoryCard
            item={item}
            referenceDateIso={todayIso}
            onConsume={setConsumeTarget}
            onEdit={(target) => router.push(`/inventory/${target.id}`)}
          />
        )}
      />

      <ActionDialog
        visible={consumeTarget !== null}
        title={consumeTarget ? `Consumir "${consumeTarget.name}"` : ''}
        message="¿Querés marcarlo como consumido por completo o restar 1?"
        actions={consumeActions}
        onClose={() => setConsumeTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topControls: {
    padding: spacing.lg,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  searchInput: {
    minHeight: 46,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: typography.body,
    color: colors.textPrimary,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterText: {
    fontSize: typography.small,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  filterTextActive: {
    color: colors.onPrimary,
  },
  quickActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  halfButton: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
});
