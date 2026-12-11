import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '../../presentation/components/ui/Button';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { TextField } from '../../presentation/components/ui/TextField';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { useResponsiveLayout } from '../../presentation/hooks/useResponsiveLayout';
import { esAR } from '../../presentation/i18n/esAR';
import { colors, spacing, typography } from '../../presentation/theme/tokens';

export default function LoginScreen(): React.JSX.Element {
  const { signIn } = useAppContext();
  const router = useRouter();
  const layout = useResponsiveLayout();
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
          <Text style={[styles.brand, layout.isCompactWidth && styles.brandCompact]}>
            {esAR.appName}
          </Text>
          <Text style={styles.tagline}>{esAR.tagline}</Text>
          <Text style={styles.title}>{esAR.auth.loginTitle}</Text>

          <ErrorBanner message={errorMessage} />

          <TextField
            label={esAR.auth.emailLabel}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="tu@correo.com"
            value={email}
            onChangeText={setEmail}
          />

          <TextField
            label={esAR.auth.passwordLabel}
            secureTextEntry
            autoComplete="password"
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
  brand: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    color: colors.primary,
    marginBottom: spacing.xs,
  },
  brandCompact: {
    fontSize: 26,
    lineHeight: 32,
  },
  tagline: {
    fontSize: typography.caption,
    lineHeight: 20,
    color: colors.textSecondary,
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: typography.title,
    lineHeight: 30,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  secondaryAction: {
    marginTop: spacing.sm,
  },
});
