import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { InventoryItem } from '../../../src/domain/entities/InventoryItem';
import { InventoryCard } from '../../../src/presentation/components/inventory/InventoryCard';

describe('InventoryCard component', () => {
  const sampleItem: InventoryItem = {
    id: 'item-1',
    householdId: 'hh-1',
    productId: null,
    name: 'Queso cremoso',
    quantity: 500,
    unit: 'g',
    location: 'fridge',
    purchasedAt: '2026-12-08',
    expirationDate: '2026-12-12',
    notes: null,
    status: 'active',
    idempotencyKey: null,
    createdBy: 'user-1',
    createdAt: '2026-12-08T10:00:00.000Z',
    updatedAt: '2026-12-08T10:00:00.000Z',
  };

  it('should_render_item_details_expiration_warning_and_trigger_actions', () => {
    // Arrange
    const onConsume = jest.fn();
    const onEdit = jest.fn();

    // Act
    const { getByText, getByLabelText } = render(
      <InventoryCard
        item={sampleItem}
        referenceDateIso="2026-12-10"
        onConsume={onConsume}
        onEdit={onEdit}
      />,
    );

    // Assert
    expect(getByText('Queso cremoso')).toBeTruthy();
    expect(getByText('500 g')).toBeTruthy();
    expect(getByText('Heladera')).toBeTruthy();
    expect(getByText('Conviene usar pronto: 2026-12-12')).toBeTruthy();

    fireEvent.press(getByLabelText('Marcar Queso cremoso como consumido'));
    expect(onConsume).toHaveBeenCalledWith(sampleItem);

    fireEvent.press(getByLabelText('Editar Queso cremoso'));
    expect(onEdit).toHaveBeenCalledWith(sampleItem);
  });
});
