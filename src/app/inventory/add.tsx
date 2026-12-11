import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { normalizeProductName } from '../../domain/constants/commonProducts';
import { InventoryItemDraft } from '../../domain/entities/InventoryItem';
import {
  InventoryForm,
  InventoryFormExtraOptions,
} from '../../presentation/components/inventory/InventoryForm';
import { useAppContext } from '../../presentation/context/AppContext';
import { useBlockHardwareBack } from '../../presentation/hooks/useBlockHardwareBack';
import { colors } from '../../presentation/theme/tokens';

export default function AddInventoryScreen(): React.JSX.Element {
  useBlockHardwareBack();
  const { container, household } = useAppContext();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (
    draft: InventoryItemDraft,
    extra: InventoryFormExtraOptions,
  ): Promise<void> => {
    if (!container || !household) return;
    setIsSubmitting(true);
    try {
      await container.addInventoryItem.execute({
        ...draft,
        householdId: household.id,
      });

      if (extra.markAsEssential) {
        const currentEssentials = await container.manageEssentialItems.listNormalizedNames(
          household.id,
        );
        if (!currentEssentials.has(normalizeProductName(draft.name))) {
          await container.manageEssentialItems.toggleEssential(
            household.id,
            draft.name,
            draft.unit,
          );
        }
      }

      router.back();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.screen}>
      <InventoryForm
        submitLabel="Guardar alimento"
        isSubmitting={isSubmitting}
        onSubmit={handleSubmit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
