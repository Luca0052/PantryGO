import React, { useCallback, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { StorageLocation } from '../../domain/constants/pantryConstants';
import { ShoppingItem, ShoppingList } from '../../domain/entities/ShoppingList';
import { ShoppingItemRow } from '../../presentation/components/shopping/ShoppingItemRow';
import { ActionDialog } from '../../presentation/components/ui/ActionDialog';
import { Button } from '../../presentation/components/ui/Button';
import { EmptyState } from '../../presentation/components/ui/EmptyState';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { parsePresentationInput, shoppingItemFormSchema } from '../../presentation/validation/inputSchemas';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';

export default function ShoppingScreen(): React.JSX.Element {
  const { container, household } = useAppContext();

  const [list, setList] = useState<ShoppingList | null>(null);
  const [items, setItems] = useState<readonly ShoppingItem[]>([]);
  const [newName, setNewName] = useState('');
  const [newQuantity, setNewQuantity] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<ShoppingItem | null>(null);

  const loadShopping = useCallback(async () => {
    if (!container || !household) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const snapshot = await container.getShoppingList.execute(household.id);
      setList(snapshot.list);
      setItems(snapshot.items);
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [container, household]);

  useFocusEffect(
    useCallback(() => {
      void loadShopping();
    }, [loadShopping]),
  );

  const handleAddItem = async (): Promise<void> => {
    if (!container || !household || !list) return;
    setErrorMessage(null);
    setIsAdding(true);
    try {
      const validated = parsePresentationInput(shoppingItemFormSchema, {
        name: newName,
        quantity: newQuantity,
        unit: newQuantity.trim() ? 'unidad' : null,
      });
      await container.manageShoppingItem.addItem({
        householdId: household.id,
        shoppingListId: list.id,
        ...validated,
      });
      setNewName('');
      setNewQuantity('');
      await loadShopping();
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsAdding(false);
    }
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
      setErrorMessage(presentErrorMessage(error));
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.composer}>
        <ErrorBanner message={errorMessage} />
        <View style={styles.inputRow}>
          <TextInput
            accessibilityLabel="Nuevo artículo de compra"
            placeholder="Agregar a la lista..."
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
        <Button label="Agregar artículo" loading={isAdding} onPress={() => void handleAddItem()} />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        refreshing={isLoading}
        onRefresh={() => void loadShopping()}
        contentContainerStyle={styles.listContent}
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
    padding: spacing.lg,
    gap: spacing.sm,
  },
  inputRow: {
    flexDirection: 'row',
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
  },
  qtyInput: {
    width: 78,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
});
