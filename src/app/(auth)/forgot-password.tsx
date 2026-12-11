import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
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

export default function ForgotPasswordScreen(): React.JSX.Element {
  useBlockHardwareBack();
  const { requestPasswordReset, demoRecoveryLink } = useAppContext();
  const router = useRouter();
  const layout = useResponsiveLayout();
  const [email, setEmail] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [wasSent, setWasSent] = useState(false);

  const handleSend = async (): Promise<void> => {
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      await requestPasswordReset(email);
      setWasSent(true);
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
          <Text style={styles.title}>{esAR.auth.forgotTitle}</Text>
        <Text style={styles.help}>{esAR.auth.forgotHelp}</Text>

        <ErrorBanner message={errorMessage} />

        {wasSent ? (
          <View style={styles.sentBox} accessibilityRole="alert">
            <Text style={styles.sentText}>{esAR.auth.forgotSent}</Text>
          </View>
        ) : null}

        <TextField
          label={esAR.auth.emailLabel}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="tu@correo.com"
          value={email}
          onChangeText={setEmail}
        />

        <Button
          label={esAR.auth.forgotAction}
          loading={isSubmitting}
          onPress={() => void handleSend()}
        />

        {wasSent && demoRecoveryLink ? (
          <Button
            label="Simular apertura del enlace del correo (demo)"
            variant="secondary"
            onPress={() =>
              router.replace({
                pathname: '/(auth)/reset-password',
                params: { link: demoRecoveryLink },
              })
            }
            style={styles.secondaryAction}
          />
        ) : null}

        <Button
          label={esAR.auth.backToLogin}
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
    marginBottom: spacing.sm,
  },
  help: {
    fontSize: typography.caption,
    lineHeight: 20,
    color: colors.textSecondary,
    marginBottom: spacing.lg,
  },
  sentBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  sentText: {
    fontSize: typography.caption,
    fontWeight: '600',
    color: colors.primary,
  },
  secondaryAction: {
    marginTop: spacing.md,
  },
});
