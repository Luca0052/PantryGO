import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { InventoryItemDraft } from '../../domain/entities/InventoryItem';
import { InventoryForm } from '../../presentation/components/inventory/InventoryForm';
import { useAppContext } from '../../presentation/context/AppContext';
import { colors } from '../../presentation/theme/tokens';

export default function AddInventoryScreen(): React.JSX.Element {
  const { container, household } = useAppContext();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (draft: InventoryItemDraft): Promise<void> => {
    if (!container || !household) return;
    setIsSubmitting(true);
    try {
      await container.addInventoryItem.execute({
        ...draft,
        householdId: household.id,
      });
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
