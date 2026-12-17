import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { HouseholdSharingOverview } from '../../application/use-cases/households/ManageHouseholdSharingUseCase';
import { ExpirationReminderSettingsSnapshot } from '../../application/use-cases/notifications/ManageExpirationRemindersUseCase';
import { InviteAccessDuration, ReceiptStatus } from '../../domain/constants/pantryConstants';
import {
  DEFAULT_REMINDER_PREFERENCES,
  ReminderPreferences,
} from '../../domain/entities/ExpirationReminder';
import { HouseholdMemberSummary } from '../../domain/entities/Household';
import { Receipt } from '../../domain/entities/Receipt';
import { HouseholdSharingCard } from '../../presentation/components/households/HouseholdSharingCard';
import { ActionDialog } from '../../presentation/components/ui/ActionDialog';
import { Button } from '../../presentation/components/ui/Button';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { Snackbar } from '../../presentation/components/ui/Snackbar';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { useResponsiveLayout } from '../../presentation/hooks/useResponsiveLayout';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';
import {
  parsePresentationInput,
  reminderPreferencesFormSchema,
} from '../../presentation/validation/inputSchemas';

const DAYS_BEFORE_OPTIONS = [1, 2, 3, 5, 7] as const;
const SCHEDULE_TIME_OPTIONS = [
  { label: '09:00', hour: 9, minute: 0 },
  { label: '10:00', hour: 10, minute: 0 },
  { label: '18:30', hour: 18, minute: 30 },
  { label: '20:00', hour: 20, minute: 0 },
] as const;

const RECEIPT_STATUS_LABELS: Record<ReceiptStatus, string> = {
  uploaded: 'Subido',
  processing: 'Procesando',
  needs_review: 'Pendiente de revisión',
  confirmed: 'Confirmado',
  failed: 'Con error',
  discarded: 'Descartado',
};

export default function AccountScreen(): React.JSX.Element {
  const {
    container,
    session,
    household,
    isDemoMode,
    demoSampleInviteCode,
    signOut,
    switchHousehold,
    joinHouseholdByCode,
    leaveCurrentHousehold,
    deleteHouseholdData,
    handleHouseholdError,
  } = useAppContext();
  const router = useRouter();
  const layout = useResponsiveLayout();

  const [receipts, setReceipts] = useState<readonly Receipt[]>([]);
  const [sharingOverview, setSharingOverview] = useState<HouseholdSharingOverview | null>(null);
  const [reminderSnapshot, setReminderSnapshot] =
    useState<ExpirationReminderSettingsSnapshot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isTestingReminder, setIsTestingReminder] = useState(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [receiptToDelete, setReceiptToDelete] = useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<HouseholdMemberSummary | null>(null);
  const [confirmLeaveHousehold, setConfirmLeaveHousehold] = useState(false);
  const [confirmDeleteHousehold, setConfirmDeleteHousehold] = useState(false);

  const loadAccountData = useCallback(async () => {
    if (!container || !household) return;
    setErrorMessage(null);
    try {
      const [list, settings, sharing] = await Promise.all([
        container.getReceiptReview.listRecent(household.id),
        container.manageExpirationReminders.getSettings(household.id),
        container.manageHouseholdSharing.getSharingOverview(household.id),
      ]);
      setReceipts(list);
      setReminderSnapshot(settings);
      setSharingOverview(sharing);
    } catch (error) {
      if (await handleHouseholdError(error)) {
        setReceipts([]);
        setSharingOverview(null);
        return;
      }
      setErrorMessage(presentErrorMessage(error));
    }
  }, [container, household, handleHouseholdError]);

  useFocusEffect(
    useCallback(() => {
      void loadAccountData();
    }, [loadAccountData]),
  );

  const prefs: ReminderPreferences =
    reminderSnapshot?.preferences ?? DEFAULT_REMINDER_PREFERENCES;
  const isOwner = sharingOverview?.currentUserRole !== 'member';

  const updateReminderPreferences = async (patch: Partial<ReminderPreferences>): Promise<void> => {
    if (!container || !household) return;
    setErrorMessage(null);
    try {
      const validated = parsePresentationInput(reminderPreferencesFormSchema, {
        ...prefs,
        ...patch,
      });
      const updated = await container.manageExpirationReminders.updateSettings(
        household.id,
        validated,
      );
      setReminderSnapshot(updated);
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    }
  };

  const handleSendTestReminder = async (): Promise<void> => {
    if (!container || !household) return;
    setErrorMessage(null);
    setIsTestingReminder(true);
    try {
      await container.manageExpirationReminders.sendPreviewNow(household.id);
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsTestingReminder(false);
    }
  };

  const handleCheckAppUpdate = async (): Promise<void> => {
    if (!container) return;
    setErrorMessage(null);
    setIsCheckingUpdate(true);
    try {
      const result = await container.appUpdates.execute();
      if (result.status === 'not_supported') {
        setSnackbarMessage(
          'Las actualizaciones remotas funcionan en el APK instalado en tu celular.',
        );
      } else if (result.status === 'up_to_date') {
        setSnackbarMessage('Ya tenés la última versión instalada.');
      }
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handleGenerateInvite = async (duration: InviteAccessDuration): Promise<void> => {
    if (!container || !household) return;
    setErrorMessage(null);
    try {
      await container.manageHouseholdSharing.generateInvite(household.id, duration);
      await loadAccountData();
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    }
  };

  const handleRevokeInvite = async (inviteId: string): Promise<void> => {
    if (!container || !household) return;
    setErrorMessage(null);
    try {
      await container.manageHouseholdSharing.revokeInvite(household.id, inviteId);
      await loadAccountData();
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    }
  };

  const handleJoinWithCode = async (rawCode: string): Promise<void> => {
    setErrorMessage(null);
    try {
      const joined = await joinHouseholdByCode(rawCode);
      setSnackbarMessage(`Te uniste a "${joined.name}".`);
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    }
  };

  const handleSwitchHousehold = async (householdId: string): Promise<void> => {
    setErrorMessage(null);
    try {
      await switchHousehold(householdId);
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    }
  };

  const confirmRemoveMember = (): void => {
    if (!container || !household || !memberToRemove) return;
    void container.manageHouseholdSharing
      .removeMember(household.id, memberToRemove.userId)
      .then(() => {
        setSnackbarMessage('Miembro quitado del hogar.');
        return loadAccountData();
      })
      .catch((error) => setErrorMessage(presentErrorMessage(error)));
  };

  const runLeaveHousehold = (): void => {
    void leaveCurrentHousehold()
      .then((next) => {
        setSnackbarMessage(`Saliste del hogar compartido. Hogar activo: "${next.name}".`);
      })
      .catch((error) => setErrorMessage(presentErrorMessage(error)));
  };

  const confirmDeleteReceipt = (): void => {
    if (!container || !household || !receiptToDelete) return;
    void container.discardOrDeleteReceipt
      .deletePermanently(household.id, receiptToDelete)
      .then(loadAccountData)
      .catch((error) => setErrorMessage(presentErrorMessage(error)));
  };

  const runDeleteHouseholdData = (): void => {
    setIsBusy(true);
    void deleteHouseholdData()
      .catch((error) => setErrorMessage(presentErrorMessage(error)))
      .finally(() => setIsBusy(false));
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: layout.horizontalPadding,
            maxWidth: layout.contentMaxWidth,
          },
        ]}
      >
        <ErrorBanner message={errorMessage} />

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Tu cuenta</Text>
          <Text selectable style={styles.meta}>
            Correo: {session?.email}
          </Text>
          <Text selectable style={styles.meta}>
            Hogar activo: {household?.name}
          </Text>
          {isDemoMode ? (
            <Text style={styles.demoBadge}>Modo Demo local activo (datos en memoria)</Text>
          ) : null}
          <Button
            label="Buscar actualizaciones de la app"
            variant="secondary"
            loading={isCheckingUpdate}
            onPress={() => void handleCheckAppUpdate()}
          />
        </View>

        {household ? (
          <HouseholdSharingCard
            activeHouseholdId={household.id}
            activeHouseholdName={household.name}
            overview={sharingOverview}
            demoSampleInviteCode={demoSampleInviteCode}
            onSwitchHousehold={handleSwitchHousehold}
            onGenerateInvite={handleGenerateInvite}
            onRevokeInvite={handleRevokeInvite}
            onJoinWithCode={handleJoinWithCode}
            onRequestRemoveMember={setMemberToRemove}
            onRequestLeaveHousehold={() => setConfirmLeaveHousehold(true)}
          />
        ) : null}

        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.switchTextCol}>
              <Text style={styles.sectionTitle}>Recordatorios de vencimiento</Text>
              <Text style={styles.meta}>
                1 resumen diario solo para alimentos activos con fecha confirmada.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Activar recordatorios de vencimiento"
              value={prefs.enabled}
              onValueChange={(enabled) => void updateReminderPreferences({ enabled })}
              trackColor={{ false: colors.border, true: colors.primarySoft }}
              thumbColor={prefs.enabled ? colors.primary : colors.textSecondary}
            />
          </View>

          {prefs.enabled ? (
            <View style={styles.reminderControls}>
              <Text style={styles.subLabel}>Avisar desde cuántos días antes:</Text>
              <View style={styles.chipRow}>
                {DAYS_BEFORE_OPTIONS.map((days) => {
                  const active = prefs.daysBefore === days;
                  return (
                    <Pressable
                      key={days}
                      accessibilityRole="button"
                      onPress={() => void updateReminderPreferences({ daysBefore: days })}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {days === 1 ? '1 día' : `${days} días`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.subLabel}>Horario del resumen diario:</Text>
              <View style={styles.chipRow}>
                {SCHEDULE_TIME_OPTIONS.map((slot) => {
                  const active =
                    prefs.notifyHour === slot.hour && prefs.notifyMinute === slot.minute;
                  return (
                    <Pressable
                      key={slot.label}
                      accessibilityRole="button"
                      onPress={() =>
                        void updateReminderPreferences({
                          notifyHour: slot.hour,
                          notifyMinute: slot.minute,
                        })
                      }
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {slot.label} hs
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.scheduleSummary}>
                {reminderSnapshot && reminderSnapshot.upcomingDigestCount > 0
                  ? `Avisos diarios programados (próximos 14 días): ${reminderSnapshot.upcomingDigestCount}`
                  : 'No hay avisos programados por ahora (ningún alimento vence pronto).'}
              </Text>
            </View>
          ) : null}

          <Button
            label="Probar notificación ahora"
            variant="secondary"
            loading={isTestingReminder}
            onPress={() => void handleSendTestReminder()}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Tickets recientes</Text>
          {receipts.length === 0 ? (
            <Text style={styles.meta}>Todavía no subiste tickets.</Text>
          ) : (
            receipts.slice(0, 8).map((receipt) => (
              <View key={receipt.id} style={styles.receiptRow}>
                <View style={styles.receiptInfo}>
                  <Text style={styles.receiptTitle}>
                    {receipt.merchant ?? 'Ticket'} · {RECEIPT_STATUS_LABELS[receipt.status]}
                  </Text>
                  <Text style={styles.meta}>{receipt.createdAt.slice(0, 10)}</Text>
                </View>
                <View style={styles.receiptActions}>
                  {receipt.status === 'needs_review' ? (
                    <Button
                      label="Revisar"
                      variant="secondary"
                      onPress={() => router.navigate(`/receipt/review/${receipt.id}`)}
                    />
                  ) : null}
                  <Button
                    label="Borrar"
                    variant="ghost"
                    onPress={() => setReceiptToDelete(receipt.id)}
                  />
                </View>
              </View>
            ))
          )}
        </View>

        <Button label="Cerrar sesión" variant="secondary" onPress={() => void signOut()} />
        {isOwner ? (
          <Button
            label="Eliminar datos del hogar y tickets"
            variant="danger"
            loading={isBusy}
            onPress={() => setConfirmDeleteHousehold(true)}
          />
        ) : null}
      </ScrollView>

      <Snackbar message={snackbarMessage} onDismiss={() => setSnackbarMessage(null)} />

      <ActionDialog
        visible={memberToRemove !== null}
        title="Quitar miembro del hogar"
        message={`¿Querés quitar a "${memberToRemove?.displayName ?? 'este miembro'}" de ${household?.name ?? 'tu hogar'}? Ya no podrá ver ni editar el inventario.`}
        actions={[{ label: 'Quitar miembro', variant: 'danger', onPress: confirmRemoveMember }]}
        onClose={() => setMemberToRemove(null)}
      />

      <ActionDialog
        visible={confirmLeaveHousehold}
        title="Salir del hogar compartido"
        message={`Vas a dejar de tener acceso a "${household?.name ?? 'este hogar'}". Los datos seguirán disponibles para los demás miembros.`}
        actions={[{ label: 'Salir del hogar', variant: 'danger', onPress: runLeaveHousehold }]}
        onClose={() => setConfirmLeaveHousehold(false)}
      />

      <ActionDialog
        visible={receiptToDelete !== null}
        title="Eliminar ticket e imagen"
        message="Se borrará el ticket y su fotografía privada de forma permanente."
        actions={[{ label: 'Eliminar', variant: 'danger', onPress: confirmDeleteReceipt }]}
        onClose={() => setReceiptToDelete(null)}
      />

      <ActionDialog
        visible={confirmDeleteHousehold}
        title="Eliminar datos del hogar"
        message="Esta acción eliminará el inventario, listas de compras y tickets del hogar."
        actions={[{ label: 'Eliminar todo', variant: 'danger', onPress: runDeleteHouseholdData }]}
        onClose={() => setConfirmDeleteHousehold(false)}
      />
    </View>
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
    paddingVertical: spacing.md,
    gap: spacing.md,
    paddingBottom: 88,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: typography.subtitle,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  meta: {
    fontSize: typography.caption,
    color: colors.textSecondary,
  },
  demoBadge: {
    marginTop: spacing.xs,
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.primary,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  switchTextCol: {
    flex: 1,
    gap: 2,
  },
  reminderControls: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  subLabel: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: typography.small,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  chipTextActive: {
    color: colors.onPrimary,
  },
  scheduleSummary: {
    fontSize: typography.small,
    fontWeight: '600',
    color: colors.primary,
  },
  receiptRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
    gap: spacing.xs,
  },
  receiptInfo: {
    gap: 2,
  },
  receiptTitle: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  receiptActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
