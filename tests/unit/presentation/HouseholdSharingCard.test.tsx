import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { HouseholdSharingCard } from '../../../src/presentation/components/households/HouseholdSharingCard';

describe('HouseholdSharingCard duration picker', () => {
  it('should_prompt_for_1_day_1_month_or_unlimited_duration_when_generating_invite', async () => {
    // Arrange
    const onGenerateInvite = jest.fn(async () => undefined);
    const { getByText } = render(
      <HouseholdSharingCard
        activeHouseholdId="hh-1"
        activeHouseholdName="Casa Luca"
        overview={{
          currentUserId: 'user-1',
          currentUserRole: 'owner',
          members: [
            {
              userId: 'user-1',
              displayName: 'Luca',
              role: 'owner',
              joinedAt: '2026-12-10T10:00:00.000Z',
              accessExpiresAt: null,
            },
          ],
          activeInvite: null,
          userHouseholds: [],
        }}
        demoSampleInviteCode={null}
        onSwitchHousehold={async () => undefined}
        onGenerateInvite={onGenerateInvite}
        onRevokeInvite={async () => undefined}
        onJoinWithCode={async () => undefined}
        onRequestRemoveMember={() => undefined}
        onRequestLeaveHousehold={() => undefined}
      />,
    );

    // Act & Assert: open duration dialog and select 1 month
    fireEvent.press(getByText('Generar código de invitación'));
    expect(getByText('¿Por cuánto tiempo querés compartir?')).toBeTruthy();
    expect(getByText('1 día (24 horas)')).toBeTruthy();
    expect(getByText('1 mes (30 días)')).toBeTruthy();
    expect(getByText('Indefinido (sin vencimiento)')).toBeTruthy();

    fireEvent.press(getByText('1 mes (30 días)'));
    await waitFor(() => {
      expect(onGenerateInvite).toHaveBeenCalledWith('1_month');
    });
  });
});
