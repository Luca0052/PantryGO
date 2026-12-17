import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { ConsumeWithRestockResult } from '../../application/use-cases/inventory/ConsumeInventoryItemUseCase';
import { normalizeProductName } from '../../domain/constants/commonProducts';
import { StorageLocation } from '../../domain/constants/pantryConstants';
import { InventoryItem } from '../../domain/entities/InventoryItem';
import { InventoryCard } from '../../presentation/components/inventory/InventoryCard';
import { ActionDialog, DialogAction } from '../../presentation/components/ui/ActionDialog';
import { Button } from '../../presentation/components/ui/Button';
import { EmptyState } from '../../presentation/components/ui/EmptyState';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { Snackbar } from '../../presentation/components/ui/Snackbar';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { useResponsiveLayout } from '../../presentation/hooks/useResponsiveLayout';
import { esAR } from '../../presentation/i18n/esAR';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';

const LOCATION_TABS: readonly (StorageLocation | 'all')[] = [
  'all',
  'fridge',
  'freezer',
  'pantry',
  'other',
];

interface SnackbarState {
  readonly message: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

export default function KitchenScreen(): React.JSX.Element {
  const { container, household, handleHouseholdError } = useAppContext();
  const router = useRouter();
  const layout = useResponsiveLayout();

  const [items, setItems] = useState<readonly InventoryItem[]>([]);
  const [essentialNames, setEssentialNames] = useState<ReadonlySet<string>>(new Set());
  const [selectedLocation, setSelectedLocation] = useState<StorageLocation | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [consumeTarget, setConsumeTarget] = useState<InventoryItem | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);

  const loadItems = useCallback(async () => {
    if (!container || !household) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [result, essentials] = await Promise.all([
        container.listInventory.execute({
          householdId: household.id,
          location: selectedLocation,
          searchQuery,
        }),
        container.manageEssentialItems.listNormalizedNames(household.id),
      ]);
      setItems(result.items);
      setEssentialNames(essentials);
    } catch (error) {
      if (await handleHouseholdError(error)) {
        setItems([]);
        setEssentialNames(new Set());
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [container, household, selectedLocation, searchQuery, handleHouseholdError]);

  useFocusEffect(
    useCallback(() => {
      void loadItems();
    }, [loadItems]),
  );

  const handleRestockFeedback = (outcome: ConsumeWithRestockResult): void => {
    if (!container || !household || !outcome.reachedZero) {
      return;
    }

    if (outcome.autoAddedShoppingItem && outcome.autoAddedListId) {
      const addedId = outcome.autoAddedShoppingItem.id;
      const listId = outcome.autoAddedListId;
      setSnackbar({
        message: `★ "${outcome.item.name}" se terminó y se sumó a Compras.`,
        actionLabel: 'Deshacer',
        onAction: () => {
          void container.manageShoppingItem
            .deleteItem(household.id, listId, addedId)
            .catch((err) => setErrorMessage(presentErrorMessage(err)));
        },
      });
      return;
    }

    if (!outcome.isEssential) {
      setSnackbar({
        message: `"${outcome.item.name}" consumido.`,
        actionLabel: '+ A compras',
        onAction: () => {
          void container.getShoppingList
            .execute(household.id)
            .then((snap) =>
              container.manageShoppingItem.addItem({
                householdId: household.id,
                shoppingListId: snap.list.id,
                name: outcome.item.name,
                quantity: 1,
                unit:
                  outcome.item.unit === 'g' || outcome.item.unit === 'ml'
                    ? 'unidad'
                    : (outcome.item.unit ?? 'unidad'),
              }),
            )
            .then(() => {
              setSnackbar({ message: `"${outcome.item.name}" agregado a Compras.` });
            })
            .catch((err) => setErrorMessage(presentErrorMessage(err)));
        },
      });
    }
  };

  const runConsume = (item: InventoryItem, amountConsumed: number | null): void => {
    if (!container || !household) return;
    void container.consumeInventoryItem
      .consumeWithRestockCheck({
        householdId: household.id,
        itemId: item.id,
        amountConsumed,
      })
      .then(async (outcome) => {
        await loadItems();
        handleRestockFeedback(outcome);
      })
      .catch((err) => setErrorMessage(presentErrorMessage(err)));
  };

  const handlePressConsume = (item: InventoryItem): void => {
    if (item.quantity === null || item.quantity <= 1) {
      runConsume(item, null);
      return;
    }
    setConsumeTarget(item);
  };

  const handleQuickIncrement = (item: InventoryItem): void => {
    if (!container || !household) return;
    void container.consumeInventoryItem
      .incrementQuantity(household.id, item.id, 1)
      .then(loadItems)
      .catch((err) => setErrorMessage(presentErrorMessage(err)));
  };

  const handleToggleEssential = (item: InventoryItem): void => {
    if (!container || !household) return;
    void container.manageEssentialItems
      .toggleEssential(household.id, item.name, item.unit)
      .then(async (res) => {
        await loadItems();
        setSnackbar({
          message: res.isEssential
            ? `★ "${item.name}" marcado como Básico (se repondrá al terminarse).`
            : `"${item.name}" quitado de Básicos.`,
        });
      })
      .catch((err) => setErrorMessage(presentErrorMessage(err)));
  };

  const consumeActions: DialogAction[] = consumeTarget
    ? [
        {
          label: 'Restar 1',
          variant: 'secondary',
          onPress: () => runConsume(consumeTarget, 1),
        },
        {
          label: 'Todo consumido',
          variant: 'primary',
          onPress: () => runConsume(consumeTarget, null),
        },
      ]
    : [];

  return (
    <View style={styles.screen}>
      <View
        style={[
          styles.topControls,
          {
            paddingHorizontal: layout.horizontalPadding,
            maxWidth: layout.contentMaxWidth,
          },
        ]}
      >
        <TextInput
          accessibilityLabel="Buscar alimentos"
          placeholder="Buscar alimento..."
          placeholderTextColor={colors.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={styles.searchInput}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.filterRow}
        >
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
        </ScrollView>

        <View style={styles.quickActions}>
          <Button
            label="Agregar"
            onPress={() => router.navigate('/inventory/add')}
            style={styles.halfButton}
          />
          <Button
            label="Escanear ticket"
            variant="secondary"
            onPress={() => router.navigate('/receipt/capture')}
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
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.listContent,
          {
            paddingHorizontal: layout.horizontalPadding,
            maxWidth: layout.contentMaxWidth,
          },
        ]}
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
            isEssential={essentialNames.has(normalizeProductName(item.name))}
            onConsume={handlePressConsume}
            onEdit={(target) => router.navigate(`/inventory/${target.id}`)}
            onToggleEssential={handleToggleEssential}
            onQuickDecrement={(target) => runConsume(target, 1)}
            onQuickIncrement={handleQuickIncrement}
          />
        )}
      />

      <Snackbar
        message={snackbar?.message ?? null}
        actionLabel={snackbar?.actionLabel}
        onAction={snackbar?.onAction}
        onDismiss={() => setSnackbar(null)}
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
    width: '100%',
    alignSelf: 'center',
    paddingTop: spacing.md,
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
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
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
    paddingHorizontal: 2,
  },
  filterTextActive: {
    color: colors.onPrimary,
  },
  quickActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  halfButton: {
    flex: 1,
    minWidth: 135,
  },
  listContent: {
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 88,
  },
});
