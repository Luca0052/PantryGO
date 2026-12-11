import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '../../presentation/components/ui/Button';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { TextField } from '../../presentation/components/ui/TextField';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { useBlockHardwareBack } from '../../presentation/hooks/useBlockHardwareBack';
import { useResponsiveLayout } from '../../presentation/hooks/useResponsiveLayout';
import { esAR } from '../../presentation/i18n/esAR';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';

type HouseholdSetupMode = 'create' | 'join';

export default function RegisterScreen(): React.JSX.Element {
  useBlockHardwareBack();
  const { signUp, demoSampleInviteCode } = useAppContext();
  const router = useRouter();
  const layout = useResponsiveLayout();
  const [setupMode, setSetupMode] = useState<HouseholdSetupMode>('create');
  const [displayName, setDisplayName] = useState('');
  const [householdName, setHouseholdName] = useState('Mi hogar');
  const [inviteCode, setInviteCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [emailPendingConfirmation, setEmailPendingConfirmation] = useState<string | null>(null);

  const handleRegister = async (): Promise<void> => {
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const feedback = await signUp({
        email,
        password,
        displayName,
        householdName,
        inviteCode: setupMode === 'join' ? inviteCode : null,
      });
      if (feedback.status === 'confirmation_required') {
        setEmailPendingConfirmation(feedback.email);
      }
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (emailPendingConfirmation !== null) {
    return (
      <View
        style={[
          styles.confirmationScreen,
          { paddingHorizontal: layout.horizontalPadding, paddingVertical: layout.verticalPadding },
        ]}
      >
        <View
          style={[styles.confirmationCard, { maxWidth: layout.formMaxWidth }]}
          accessibilityRole="alert"
        >
          <Text style={styles.title}>{esAR.auth.confirmEmailTitle}</Text>
          <Text style={styles.confirmationBody}>
            {esAR.auth.confirmEmailBody.replace('{email}', emailPendingConfirmation)}
          </Text>
          <Button label={esAR.auth.backToLogin} onPress={() => router.replace('/(auth)/login')} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.container,
          {
            paddingHorizontal: layout.horizontalPadding,
            paddingVertical: layout.verticalPadding,
            justifyContent: layout.isShortHeight ? 'flex-start' : 'center',
          },
        ]}
      >
        <View style={[styles.inner, { maxWidth: layout.formMaxWidth }]}>
          <Text style={styles.title}>{esAR.auth.registerTitle}</Text>

        <ErrorBanner message={errorMessage} />

        <TextField
          label={esAR.auth.displayNameLabel}
          placeholder="Ej. Sofía"
          value={displayName}
          onChangeText={setDisplayName}
        />

        <View style={styles.modeSwitchRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSetupMode('create')}
            style={[styles.modeChip, setupMode === 'create' && styles.modeChipActive]}
          >
            <Text style={[styles.modeChipText, setupMode === 'create' && styles.modeChipTextActive]}>
              Crear hogar nuevo
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSetupMode('join')}
            style={[styles.modeChip, setupMode === 'join' && styles.modeChipActive]}
          >
            <Text style={[styles.modeChipText, setupMode === 'join' && styles.modeChipTextActive]}>
              Tengo un código
            </Text>
          </Pressable>
        </View>

        {setupMode === 'create' ? (
          <TextField
            label={esAR.auth.householdNameLabel}
            placeholder="Ej. Casa Palermo"
            value={householdName}
            onChangeText={setHouseholdName}
          />
        ) : (
          <View>
            <TextField
              label="Código de invitación *"
              autoCapitalize="characters"
              placeholder="Ej. K7M9-P4X2"
              value={inviteCode}
              onChangeText={setInviteCode}
            />
            {demoSampleInviteCode ? (
              <Text style={styles.demoHint}>
                Código de prueba en Modo Demo: {demoSampleInviteCode}
              </Text>
            ) : null}
          </View>
        )}

        <TextField
          label={esAR.auth.emailLabel}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="tu@correo.com"
          value={email}
          onChangeText={setEmail}
        />

        <TextField
          label={esAR.auth.passwordLabel}
          secureTextEntry
          placeholder="Mínimo 8 caracteres"
          value={password}
          onChangeText={setPassword}
        />

        <Button
          label={setupMode === 'join' ? 'Crear cuenta y unirme' : esAR.auth.registerAction}
          loading={isSubmitting}
          onPress={() => void handleRegister()}
        />

        <Button
          label={esAR.auth.goToLogin}
          variant="ghost"
          onPress={() => router.replace('/(auth)/login')}
          style={styles.secondaryAction}
        />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flexGrow: 1,
  },
  inner: {
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    fontSize: typography.title,
    lineHeight: 30,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  modeChip: {
    flex: 1,
    minWidth: 135,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  modeChipText: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.textPrimary,
    textAlign: 'center',
    paddingHorizontal: 2,
  },
  modeChipTextActive: {
    color: colors.onPrimary,
  },
  demoHint: {
    fontSize: typography.small,
    color: colors.primary,
    fontWeight: '600',
    marginTop: -spacing.xs,
    marginBottom: spacing.md,
  },
  secondaryAction: {
    marginTop: spacing.sm,
  },
  confirmationScreen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.background,
  },
  confirmationCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  confirmationBody: {
    fontSize: typography.body,
    lineHeight: 22,
    color: colors.textSecondary,
  },
});
