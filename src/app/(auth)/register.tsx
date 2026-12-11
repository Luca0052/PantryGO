import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '../../presentation/components/ui/Button';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { TextField } from '../../presentation/components/ui/TextField';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { esAR } from '../../presentation/i18n/esAR';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';

export default function RegisterScreen(): React.JSX.Element {
  const { signUp } = useAppContext();
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [householdName, setHouseholdName] = useState('Mi hogar');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [emailPendingConfirmation, setEmailPendingConfirmation] = useState<string | null>(null);

  const handleRegister = async (): Promise<void> => {
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const feedback = await signUp({ email, password, displayName, householdName });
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
      <View style={styles.confirmationScreen}>
        <View style={styles.confirmationCard} accessibilityRole="alert">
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
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>{esAR.auth.registerTitle}</Text>

        <ErrorBanner message={errorMessage} />

        <TextField
          label={esAR.auth.displayNameLabel}
          placeholder="Ej. Sofía"
          value={displayName}
          onChangeText={setDisplayName}
        />

        <TextField
          label={esAR.auth.householdNameLabel}
          placeholder="Ej. Casa Palermo"
          value={householdName}
          onChangeText={setHouseholdName}
        />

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
          label={esAR.auth.registerAction}
          loading={isSubmitting}
          onPress={() => void handleRegister()}
        />

        <Button
          label={esAR.auth.goToLogin}
          variant="ghost"
          onPress={() => router.back()}
          style={styles.secondaryAction}
        />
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
    justifyContent: 'center',
    padding: spacing.xl,
  },
  title: {
    fontSize: typography.title,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.lg,
  },
  secondaryAction: {
    marginTop: spacing.md,
  },
  confirmationScreen: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  confirmationCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  confirmationBody: {
    fontSize: typography.body,
    color: colors.textSecondary,
  },
});
