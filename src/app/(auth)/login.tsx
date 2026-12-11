import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '../../presentation/components/ui/Button';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { TextField } from '../../presentation/components/ui/TextField';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { esAR } from '../../presentation/i18n/esAR';
import { colors, spacing, typography } from '../../presentation/theme/tokens';

export default function LoginScreen(): React.JSX.Element {
  const { signIn } = useAppContext();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleLogin = async (): Promise<void> => {
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      await signIn(email, password);
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.brand}>{esAR.appName}</Text>
        <Text style={styles.tagline}>{esAR.tagline}</Text>
        <Text style={styles.title}>{esAR.auth.loginTitle}</Text>

        <ErrorBanner message={errorMessage} />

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
          placeholder="••••••••"
          value={password}
          onChangeText={setPassword}
        />

        <Button
          label={esAR.auth.loginAction}
          loading={isSubmitting}
          onPress={() => void handleLogin()}
        />

        <Button
          label={esAR.auth.forgotPassword}
          variant="ghost"
          onPress={() => router.replace('/(auth)/forgot-password')}
          style={styles.secondaryAction}
        />

        <Button
          label={esAR.auth.goToRegister}
          variant="ghost"
          onPress={() => router.replace('/(auth)/register')}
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
  brand: {
    fontSize: 30,
    fontWeight: '800',
    color: colors.primary,
    marginBottom: spacing.xs,
  },
  tagline: {
    fontSize: typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.xl,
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
});
