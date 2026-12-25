import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { isPasswordRecoveryDeepLink } from '../../infrastructure/supabase/recoveryLink';
import { Button } from '../../presentation/components/ui/Button';
import { ErrorBanner } from '../../presentation/components/ui/ErrorBanner';
import { TextField } from '../../presentation/components/ui/TextField';
import { useAppContext } from '../../presentation/context/AppContext';
import { presentErrorMessage } from '../../presentation/errors/presentError';
import { useBlockHardwareBack } from '../../presentation/hooks/useBlockHardwareBack';
import { useResponsiveLayout } from '../../presentation/hooks/useResponsiveLayout';
import { esAR } from '../../presentation/i18n/esAR';
import { colors, radii, spacing, typography } from '../../presentation/theme/tokens';

const LINK_WAIT_MS = 1500;

let lastConsumedNativeLinkingUrl: string | null = null;

export function resetConsumedNativeLinkingUrlForTests(): void {
  lastConsumedNativeLinkingUrl = null;
}

type RecoveryPhase =
  | { readonly kind: 'checking' }
  | { readonly kind: 'ready' }
  | { readonly kind: 'invalid'; readonly message: string };

interface RecoveryCandidate {
  readonly key: string;
  readonly url: string;
  readonly pendingId: number | null;
  readonly markNativeUrl?: string;
}

export default function ResetPasswordScreen(): React.JSX.Element {
  useBlockHardwareBack();
  const {
    beginPasswordRecovery,
    completePasswordReset,
    pendingRecoveryLink,
    consumePendingRecoveryLink,
  } = useAppContext();
  const router = useRouter();
  const layout = useResponsiveLayout();
  const { link } = useLocalSearchParams<{ link?: string }>();
  const expoLinkingUrl =
    typeof Linking.useLinkingURL === 'function' ? Linking.useLinkingURL() : null;

  const [phase, setPhase] = useState<RecoveryPhase>({ kind: 'checking' });
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // A recovery link carries a one-time refresh token: each incoming link must be consumed only once.
  const consumedKeyRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const activeRequestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let candidate: RecoveryCandidate | null = null;

    if (typeof link === 'string' && link.trim().length > 0) {
      candidate = { key: `param:${link}`, url: link, pendingId: null };
    } else if (pendingRecoveryLink !== null) {
      candidate = {
        key: `pending:${pendingRecoveryLink.id}`,
        url: pendingRecoveryLink.url,
        pendingId: pendingRecoveryLink.id,
        markNativeUrl: pendingRecoveryLink.url,
      };
    } else if (
      isPasswordRecoveryDeepLink(expoLinkingUrl) &&
      expoLinkingUrl !== lastConsumedNativeLinkingUrl
    ) {
      candidate = {
        key: `native:${expoLinkingUrl}`,
        url: expoLinkingUrl,
        pendingId: null,
        markNativeUrl: expoLinkingUrl,
      };
    }

    if (candidate === null) {
      if (consumedKeyRef.current !== null) {
        return undefined;
      }
      const timer = setTimeout(() => {
        beginPasswordRecovery(null).catch((error) =>
          setPhase({ kind: 'invalid', message: presentErrorMessage(error) }),
        );
      }, LINK_WAIT_MS);
      return () => clearTimeout(timer);
    }

    if (consumedKeyRef.current === candidate.key) {
      return undefined;
    }

    consumedKeyRef.current = candidate.key;
    if (candidate.pendingId !== null) {
      consumePendingRecoveryLink(candidate.pendingId);
    }
    if (candidate.markNativeUrl) {
      lastConsumedNativeLinkingUrl = candidate.markNativeUrl;
    }

    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;
    setPhase({ kind: 'checking' });
    setErrorMessage(null);

    beginPasswordRecovery(candidate.url)
      .then(() => {
        if (mountedRef.current && activeRequestIdRef.current === requestId) {
          setPhase({ kind: 'ready' });
        }
      })
      .catch((error) => {
        if (mountedRef.current && activeRequestIdRef.current === requestId) {
          setPhase({ kind: 'invalid', message: presentErrorMessage(error) });
        }
      });

    return undefined;
  }, [
    link,
    pendingRecoveryLink,
    expoLinkingUrl,
    beginPasswordRecovery,
    consumePendingRecoveryLink,
  ]);

  const handleSave = async (): Promise<void> => {
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      await completePasswordReset(newPassword, confirmation);
      router.replace('/(tabs)');
    } catch (error) {
      setErrorMessage(presentErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (phase.kind === 'checking') {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.checkingText}>Verificando el enlace...</Text>
      </View>
    );
  }

  if (phase.kind === 'invalid') {
    return (
      <View style={styles.center}>
        <View style={styles.card} accessibilityRole="alert">
          <Text style={styles.title}>{esAR.auth.forgotTitle}</Text>
          <Text style={styles.help}>{phase.message}</Text>
          <Button
            label={esAR.auth.resetLinkProblem}
            onPress={() => router.replace('/(auth)/forgot-password')}
          />
          <Button
            label={esAR.auth.backToLogin}
            variant="ghost"
            onPress={() => router.replace('/(auth)/login')}
          />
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
          <Text style={styles.title}>{esAR.auth.resetTitle}</Text>

          <ErrorBanner message={errorMessage} />

          <TextField
            label={esAR.auth.newPasswordLabel}
            secureTextEntry
            placeholder="Mínimo 8 caracteres"
            value={newPassword}
            onChangeText={setNewPassword}
          />

          <TextField
            label={esAR.auth.confirmPasswordLabel}
            secureTextEntry
            placeholder="Repetí la contraseña"
            value={confirmation}
            onChangeText={setConfirmation}
          />

          <Button
            label={esAR.auth.resetAction}
            loading={isSubmitting}
            onPress={() => void handleSave()}
          />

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
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
    gap: spacing.md,
    backgroundColor: colors.background,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    fontSize: typography.title,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  help: {
    fontSize: typography.caption,
    color: colors.textSecondary,
  },
  checkingText: {
    width: '100%',
    textAlign: 'center',
    fontSize: typography.caption,
    color: colors.textSecondary,
    paddingHorizontal: spacing.md,
  },
  secondaryAction: {
    marginTop: spacing.md,
  },
});
