import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { InventoryItem, InventoryItemDraft } from '../../domain/entities/InventoryItem';
import { InventoryForm } from '../../presentation/components/inventory/InventoryForm';
import { ActionDialog } from '../../presentation/components/ui/ActionDialog';
import { Button } from '../../presentation/components/ui/Button';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { colors, spacing } from '../../presentation/theme/tokens';

export default function EditInventoryScreen(): React.JSX.Element {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { container, household } = useAppContext();
  const router = useRouter();

  const [item, setItem] = useState<InventoryItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!container || !household || !id) return;
    setIsLoading(true);
    container.listInventory
      .execute({ householdId: household.id })
      .then((res) => {
        const found = res.items.find((entry) => entry.id === id) ?? null;
        setItem(found);
        if (!found) {
          setErrorMessage('No encontramos el alimento solicitado.');
        }
      })
      .catch((error) => setErrorMessage(presentErrorMessage(error)))
      .finally(() => setIsLoading(false));
  }, [container, household, id]);

  const handleSave = async (draft: InventoryItemDraft): Promise<void> => {
    if (!container || !household || !item) return;
    setIsSaving(true);
    try {
      await container.updateInventoryItem.execute({
        householdId: household.id,
        itemId: item.id,
        patch: draft,
      });
      router.back();
    } finally {
      setIsSaving(false);
    }
  };

  const runDelete = (): void => {
    if (!container || !household || !item) return;
    void container.consumeInventoryItem
      .remove(household.id, item.id)
      .then(() => router.back())
      .catch((error) => setErrorMessage(presentErrorMessage(error)));
  };

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ErrorBanner message={errorMessage} />
      {item ? (
        <>
          <InventoryForm
            initialValues={item}
            submitLabel="Guardar cambios"
            isSubmitting={isSaving}
            onSubmit={handleSave}
          />
          <View style={styles.deleteWrapper}>
            <Button
              label="Eliminar del inventario"
              variant="danger"
              onPress={() => setConfirmDelete(true)}
            />
          </View>
          <ActionDialog
            visible={confirmDelete}
            title="Eliminar alimento"
            message={`¿Querés eliminar "${item.name}" del inventario?`}
            actions={[{ label: 'Eliminar', variant: 'danger', onPress: runDelete }]}
            onClose={() => setConfirmDelete(false)}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  deleteWrapper: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
});
