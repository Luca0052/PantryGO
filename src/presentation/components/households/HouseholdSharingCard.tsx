import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { HouseholdSharingOverview } from '../../../application/use-cases/households/ManageHouseholdSharingUseCase';
import { InviteAccessDuration } from '../../../domain/constants/pantryConstants';
import {
  formatInviteCodeForDisplay,
  HouseholdInvite,
  HouseholdMemberSummary,
} from '../../../domain/entities/Household';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { formatDisplayDate } from '../inventory/InventoryCard';
import { ActionDialog } from '../ui/ActionDialog';
import { Button } from '../ui/Button';

interface HouseholdSharingCardProps {
  readonly activeHouseholdId: string;
  readonly activeHouseholdName: string;
  readonly overview: HouseholdSharingOverview | null;
  readonly demoSampleInviteCode: string | null;
  readonly onSwitchHousehold: (householdId: string) => Promise<void>;
  readonly onGenerateInvite: (duration: InviteAccessDuration) => Promise<void>;
  readonly onRevokeInvite: (inviteId: string) => Promise<void>;
  readonly onJoinWithCode: (rawCode: string) => Promise<void>;
  readonly onRequestRemoveMember: (member: HouseholdMemberSummary) => void;
  readonly onRequestLeaveHousehold: () => void;
}

function describeDurationLabel(duration: InviteAccessDuration | undefined): string {
  switch (duration) {
    case '1_day':
      return '1 día';
    case '1_month':
      return '1 mes';
    case 'unlimited':
    default:
      return 'Indefinido';
  }
}

function describeInviteSummary(invite: HouseholdInvite): string {
  const durationLabel = describeDurationLabel(invite.accessDuration);
  if (!invite.expiresAt || invite.accessDuration === 'unlimited') {
    return `Duración: ${durationLabel} (sin vencimiento) · Pasalo por WhatsApp`;
  }
  const isoDate = invite.expiresAt.slice(0, 10);
  return `Duración: ${durationLabel} · Vence ${formatDisplayDate(isoDate)} · Pasalo por WhatsApp`;
}

function describeMemberRoleBadge(member: HouseholdMemberSummary): string {
  if (member.role === 'owner') {
    return 'Propietario';
  }
  if (!member.accessExpiresAt) {
    return 'Miembro · Indefinido';
  }
  return `Miembro · Hasta ${formatDisplayDate(member.accessExpiresAt.slice(0, 10))}`;
}

export function HouseholdSharingCard({
  activeHouseholdId,
  activeHouseholdName,
  overview,
  demoSampleInviteCode,
  onSwitchHousehold,
  onGenerateInvite,
  onRevokeInvite,
  onJoinWithCode,
  onRequestRemoveMember,
  onRequestLeaveHousehold,
}: HouseholdSharingCardProps): React.JSX.Element {
  const [joinCode, setJoinCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [showDurationPicker, setShowDurationPicker] = useState(false);

  const isOwner = overview?.currentUserRole === 'owner';
  const activeInvite = overview?.activeInvite ?? null;

  const handleShareOrCopyCode = async (invite: HouseholdInvite): Promise<void> => {
    const formatted = formatInviteCodeForDisplay(invite.code);
    const durationText =
      invite.accessDuration === '1_day'
        ? 'acceso por 1 día'
        : invite.accessDuration === '1_month'
          ? 'acceso por 1 mes'
          : 'acceso indefinido';
    const shareText = `Sumate a "${activeHouseholdName}" en PANTRYGO (${durationText}) con este código: ${formatted}`;

    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(formatted);
        setShareFeedback(`Código ${formatted} copiado al portapapeles.`);
        return;
      }
      setShareFeedback(`Compartí este código: ${formatted}`);
      return;
    }

    await Share.share({ message: shareText });
  };

  const runBusy = async (task: () => Promise<void>): Promise<void> => {
    setShareFeedback(null);
    setIsBusy(true);
    try {
      await task();
    } finally {
      setIsBusy(false);
    }
  };

  const selectDurationAndGenerate = (duration: InviteAccessDuration): void => {
    void runBusy(() => onGenerateInvite(duration));
  };

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>Hogar compartido</Text>

      {overview && overview.userHouseholds.length > 1 ? (
        <View style={styles.block}>
          <Text style={styles.subTitle}>Cambiar de hogar activo:</Text>
          <View style={styles.chipRow}>
            {overview.userHouseholds.map((hh) => {
              const isActive = hh.id === activeHouseholdId;
              return (
                <Pressable
                  key={hh.id}
                  accessibilityRole="button"
                  onPress={() => {
                    if (!isActive) {
                      void runBusy(() => onSwitchHousehold(hh.id));
                    }
                  }}
                  style={[styles.chip, isActive && styles.chipActive]}
                >
                  <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                    {isActive ? `✓ ${hh.name}` : hh.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={styles.block}>
        <Text style={styles.subTitle}>
          Miembros de {activeHouseholdName} ({overview?.members.length ?? 1}):
        </Text>
        {(overview?.members ?? []).map((member) => {
          const isMe = member.userId === overview?.currentUserId;
          const label = member.displayName ?? (isMe ? 'Vos' : 'Conviviente');
          return (
            <View key={member.userId} style={styles.memberRow}>
              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>
                  {label}
                  {isMe ? ' (vos)' : ''}
                </Text>
                <Text style={styles.roleBadge}>{describeMemberRoleBadge(member)}</Text>
              </View>
              {isOwner && !isMe ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar a ${label}`}
                  onPress={() => onRequestRemoveMember(member)}
                  style={styles.removeMemberButton}
                >
                  <Text style={styles.removeMemberText}>Quitar</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>

      {isOwner ? (
        <View style={styles.inviteBox}>
          <Text style={styles.subTitle}>Invitar conviviente por código:</Text>
          {activeInvite ? (
            <>
              <Text selectable style={styles.inviteCodeText}>
                {formatInviteCodeForDisplay(activeInvite.code)}
              </Text>
              <Text style={styles.meta}>{describeInviteSummary(activeInvite)}</Text>
              {shareFeedback ? <Text style={styles.feedbackText}>{shareFeedback}</Text> : null}
              <View style={styles.inviteActions}>
                <Button
                  label={Platform.OS === 'web' ? 'Copiar código' : 'Compartir código'}
                  onPress={() => void handleShareOrCopyCode(activeInvite)}
                  style={styles.flexButton}
                />
                <Button
                  label="Cambiar tiempo"
                  variant="secondary"
                  disabled={isBusy}
                  onPress={() => setShowDurationPicker(true)}
                />
                <Button
                  label="Revocar"
                  variant="ghost"
                  disabled={isBusy}
                  onPress={() => void runBusy(() => onRevokeInvite(activeInvite.id))}
                />
              </View>
            </>
          ) : (
            <Button
              label="Generar código de invitación"
              variant="secondary"
              loading={isBusy}
              onPress={() => setShowDurationPicker(true)}
            />
          )}
        </View>
      ) : null}

      <View style={styles.joinBox}>
        <Text style={styles.subTitle}>Unirme a otro hogar con código:</Text>
        <View style={styles.joinRow}>
          <TextInput
            accessibilityLabel="Código de invitación"
            autoCapitalize="characters"
            placeholder="Ej. K7M9-P4X2"
            placeholderTextColor={colors.textSecondary}
            value={joinCode}
            onChangeText={setJoinCode}
            style={styles.codeInput}
          />
          <Button
            label="Unirme"
            loading={isBusy}
            onPress={() =>
              void runBusy(async () => {
                await onJoinWithCode(joinCode);
                setJoinCode('');
              })
            }
          />
        </View>
        {demoSampleInviteCode ? (
          <Text style={styles.demoHint}>
            Demo: probá escribir {demoSampleInviteCode} para sumarte a "Depto Belgrano (Compartido)".
          </Text>
        ) : null}
      </View>

      {overview && overview.currentUserRole === 'member' ? (
        <Button
          label="Salir de este hogar compartido"
          variant="danger"
          disabled={isBusy}
          onPress={onRequestLeaveHousehold}
        />
      ) : null}

      <ActionDialog
        visible={showDurationPicker}
        title="¿Por cuánto tiempo querés compartir?"
        message="Elegí cuánto tiempo durará el código y el acceso compartido a tu hogar para la persona invitada:"
        actions={[
          {
            label: '1 día (24 horas)',
            variant: 'secondary',
            onPress: () => selectDurationAndGenerate('1_day'),
          },
          {
            label: '1 mes (30 días)',
            variant: 'secondary',
            onPress: () => selectDurationAndGenerate('1_month'),
          },
          {
            label: 'Indefinido (sin vencimiento)',
            variant: 'primary',
            onPress: () => selectDurationAndGenerate('unlimited'),
          },
        ]}
        onClose={() => setShowDurationPicker(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionTitle: {
    fontSize: typography.subtitle,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  block: {
    gap: spacing.xs,
  },
  subTitle: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  meta: {
    fontSize: typography.small,
    color: colors.textSecondary,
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
    backgroundColor: colors.background,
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
  memberRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceMuted,
  },
  memberInfo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 150,
  },
  memberName: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
    flexShrink: 1,
  },
  roleBadge: {
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.primary,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  removeMemberButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  removeMemberText: {
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.danger,
  },
  inviteBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  inviteCodeText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: colors.primary,
  },
  feedbackText: {
    fontSize: typography.small,
    fontWeight: '700',
    color: colors.primary,
  },
  inviteActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  flexButton: {
    flex: 1,
    minWidth: 150,
  },
  joinBox: {
    gap: spacing.xs,
  },
  joinRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
  },
  codeInput: {
    flex: 1,
    minWidth: 150,
    minHeight: 46,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: typography.body,
    color: colors.textPrimary,
  },
  demoHint: {
    fontSize: typography.small,
    color: colors.primary,
    fontWeight: '600',
  },
});
