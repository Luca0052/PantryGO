import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  CommonProductSuggestion,
  suggestCommonProducts,
} from '../../domain/constants/commonProducts';
import { MeasurementUnit, StorageLocation } from '../../domain/constants/pantryConstants';
import { ShoppingItem, ShoppingList } from '../../domain/entities/ShoppingList';
import { ShoppingItemRow } from '../../presentation/components/shopping/ShoppingItemRow';
import { ActionDialog } from '../../presentation/components/ui/ActionDialog';
import { Button } from '../../presentation/components/ui/Button';
import { EmptyState } from '../../presentation/components/ui/EmptyState';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { useResponsiveLayout } from '../../presentation/hooks/useResponsiveLayout';
import { esAR } from '../../presentation/i18n/esAR';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';
import { parsePresentationInput, shoppingItemFormSchema } from '../../presentation/validation/inputSchemas';

export default function ShoppingScreen(): React.JSX.Element {
  const { container, household, handleHouseholdError } = useAppContext();
  const layout = useResponsiveLayout();

  const [list, setList] = useState<ShoppingList | null>(null);
  const [items, setItems] = useState<readonly ShoppingItem[]>([]);
  const [newName, setNewName] = useState('');
  const [newQuantity, setNewQuantity] = useState('');
  const [selectedUnit, setSelectedUnit] = useState<MeasurementUnit | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<ShoppingItem | null>(null);

  const suggestions = useMemo(() => suggestCommonProducts(newName, 4), [newName]);

  const loadShopping = useCallback(async () => {
    if (!container || !household) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const snapshot = await container.getShoppingList.execute(household.id);
      setList(snapshot.list);
      setItems(snapshot.items);
    } catch (error) {
      if (await handleHouseholdError(error)) {
        setList(null);
        setItems([]);
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [container, household, handleHouseholdError]);

  useFocusEffect(
    useCallback(() => {
      void loadShopping();
    }, [loadShopping]),
  );

  const submitNewItem = async (
    nameValue: string,
    qtyValue: string | number,
    unitValue: MeasurementUnit | null,
  ): Promise<void> => {
    if (!container || !household || !list) return;
    setErrorMessage(null);
    setIsAdding(true);
    try {
      const validated = parsePresentationInput(shoppingItemFormSchema, {
        name: nameValue,
        quantity: qtyValue,
        unit: unitValue,
      });
      await container.manageShoppingItem.addItem({
        householdId: household.id,
        shoppingListId: list.id,
        ...validated,
      });
      setNewName('');
      setNewQuantity('');
      setSelectedUnit(null);
      await loadShopping();
    } catch (error) {
      if (await handleHouseholdError(error)) {
        setList(null);
        setItems([]);
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsAdding(false);
    }
  };

  const handleAddFromInput = async (): Promise<void> => {
    const resolvedUnit = selectedUnit ?? (newQuantity.trim() ? 'unidad' : null);
    await submitNewItem(newName, newQuantity, resolvedUnit);
  };

  const handleQuickAddSuggestion = (suggestion: CommonProductSuggestion): void => {
    void submitNewItem(
      suggestion.name,
      suggestion.defaultQuantity,
      suggestion.defaultUnit,
    );
  };

  const handleToggleCompleted = async (item: ShoppingItem): Promise<void> => {
    if (!container || !household || !list) return;
    try {
      await container.manageShoppingItem.toggleCompleted(
        household.id,
        list.id,
        item.id,
        !item.isCompleted,
      );
      await loadShopping();
    } catch (error) {
      if (await handleHouseholdError(error)) {
        setList(null);
        setItems([]);
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    }
  };

  const chooseLocation = (location: StorageLocation): void => {
    if (!container || !household || !list || !moveTarget) return;
    void container.manageShoppingItem
      .confirmAddCompletedToInventory({
        householdId: household.id,
        shoppingListId: list.id,
        itemId: moveTarget.id,
        location,
      })
      .then(loadShopping)
      .catch((error) => setErrorMessage(presentErrorMessage(error)));
  };

  const handleDelete = async (item: ShoppingItem): Promise<void> => {
    if (!container || !household || !list) return;
    try {
      await container.manageShoppingItem.deleteItem(household.id, list.id, item.id);
      await loadShopping();
    } catch (error) {
      if (await handleHouseholdError(error)) {
        setList(null);
        setItems([]);
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    }
  };

  return (
    <View style={styles.screen}>
      <View
        style={[
          styles.composer,
          {
            paddingHorizontal: layout.horizontalPadding,
            maxWidth: layout.contentMaxWidth,
          },
        ]}
      >
        <ErrorBanner message={errorMessage} />
        <View style={styles.inputRow}>
          <TextInput
            accessibilityLabel="Nuevo artículo de compra"
            placeholder="Agregar a la lista (ej. Leche, Huevos...)"
            placeholderTextColor={colors.textSecondary}
            value={newName}
            onChangeText={setNewName}
            style={[styles.input, styles.nameInput]}
          />
          <TextInput
            accessibilityLabel="Cantidad"
            placeholder="Cant."
            keyboardType="decimal-pad"
            placeholderTextColor={colors.textSecondary}
            value={newQuantity}
            onChangeText={setNewQuantity}
            style={[styles.input, styles.qtyInput]}
          />
        </View>

        {suggestions.length > 0 ? (
          <View style={styles.suggestionRow}>
            {suggestions.map((s) => (
              <Pressable
                key={s.normalizedName}
                accessibilityRole="button"
                onPress={() => handleQuickAddSuggestion(s)}
                style={styles.suggestionChip}
              >
                <Text style={styles.suggestionText}>
                  + {s.name} ({s.defaultQuantity} {esAR.units[s.defaultUnit]})
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Button
          label="Agregar artículo"
          loading={isAdding}
          onPress={() => void handleAddFromInput()}
        />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        refreshing={isLoading}
        onRefresh={() => void loadShopping()}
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
            title="Lista vacía"
            description="Anotá acá lo que falta comprar para tu hogar."
          />
        }
        renderItem={({ item }) => (
          <ShoppingItemRow
            item={item}
            onToggleCompleted={(target) => void handleToggleCompleted(target)}
            onMoveToInventory={setMoveTarget}
            onDelete={(target) => void handleDelete(target)}
          />
        )}
      />

      <ActionDialog
        visible={moveTarget !== null}
        title={moveTarget ? `Agregar "${moveTarget.name}" a Mi cocina` : ''}
        message="Elegí dónde lo vas a guardar:"
        actions={[
          { label: 'Heladera', variant: 'primary', onPress: () => chooseLocation('fridge') },
          { label: 'Freezer', variant: 'secondary', onPress: () => chooseLocation('freezer') },
          { label: 'Alacena', variant: 'secondary', onPress: () => chooseLocation('pantry') },
        ]}
        onClose={() => setMoveTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  composer: {
    width: '100%',
    alignSelf: 'center',
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  inputRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  input: {
    minHeight: 46,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: typography.body,
    color: colors.textPrimary,
  },
  nameInput: {
    flex: 1,
    minWidth: 170,
  },
  qtyInput: {
    width: 88,
  },
  suggestionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  suggestionChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  suggestionText: {
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.primary,
  },
  listContent: {
    width: '100%',
    alignSelf: 'center',
    paddingBottom: spacing.xl,
  },
});
