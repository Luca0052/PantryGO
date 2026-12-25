import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { ErrorBoundaryProps, Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { InAppNotificationBanner } from '../presentation/components/notifications/InAppNotificationBanner';
import { Button } from '../presentation/components/ui/Button';
import { Snackbar } from '../presentation/components/ui/Snackbar';
import { AppProvider, useAppContext } from '../presentation/context/AppContext';
import { colors, spacing, typography } from '../presentation/theme/tokens';

function RootNavigator(): React.JSX.Element {
  const {
    container,
    session,
    household,
    isInitializing,
    pendingRecoveryLink,
    configError,
    revocationNotice,
    dismissRevocationNotice,
    enableDemoMode,
  } = useAppContext();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isInitializing || configError) {
      return;
    }

    const segmentList: readonly string[] = segments;
    const inAuthGroup = segmentList[0] === '(auth)';
    // The recovery screen must stay reachable even if an old session is still active.
    const onPasswordResetScreen = inAuthGroup && segmentList[1] === 'reset-password';
    if (pendingRecoveryLink !== null && !onPasswordResetScreen) {
      router.replace('/(auth)/reset-password');
      return;
    }
    if (!session && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (session && inAuthGroup && !onPasswordResetScreen) {
      router.replace('/(tabs)');
    }
  }, [session, isInitializing, pendingRecoveryLink, configError, segments, router]);

  useEffect(() => {
    if (!container || !household) {
      return;
    }
    void container.syncExpirationReminders.syncSilently(household.id);
  }, [container, household]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(() => {
      router.navigate('/(tabs)/kitchen');
    });
    return () => {
      subscription.remove();
    };
  }, [router]);

  if (configError) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>Modo Supabase sin configurar</Text>
        <Text style={styles.errorText}>
          No encontramos las variables de Supabase en .env ({configError}). Podés probar toda la
          aplicación ahora mismo usando el Modo Demo local en memoria.
        </Text>
        <Button label="Probar Modo Demo local" onPress={enableDemoMode} />
      </View>
    );
  }

  if (isInitializing) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <InAppNotificationBanner onOpenKitchen={() => router.navigate('/(tabs)/kitchen')} />
      <Stack
        key={household?.id ?? 'unauthenticated'}
        screenOptions={{
          headerTintColor: colors.primary,
          headerStyle: { backgroundColor: colors.surface },
          headerTitleStyle: { color: colors.textPrimary, fontWeight: '700' },
          headerShadowVisible: false,
          gestureEnabled: false,
        }}
      >
        <Stack.Screen name="(auth)" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen
          name="inventory/add"
          options={{ title: 'Agregar alimento', gestureEnabled: false }}
        />
        <Stack.Screen
          name="inventory/[id]"
          options={{ title: 'Editar alimento', gestureEnabled: false }}
        />
        <Stack.Screen
          name="receipt/capture"
          options={{ title: 'Escanear ticket', gestureEnabled: false }}
        />
        <Stack.Screen
          name="receipt/review/[id]"
          options={{ title: 'Revisar ticket', gestureEnabled: false }}
        />
      </Stack>
      <Snackbar message={revocationNotice} onDismiss={dismissRevocationNotice} />
    </View>
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps): React.JSX.Element {
  return (
    <View style={styles.center}>
      <Text style={styles.errorTitle}>Algo salió mal al abrir esta pantalla</Text>
      <Text style={styles.errorText}>
        {error.message?.trim() || 'Ocurrió un error inesperado. Podés reintentar sin perder tus datos.'}
      </Text>
      <Button label="Reintentar" onPress={() => void retry()} />
    </View>
  );
}

export default function RootLayout(): React.JSX.Element {
  return (
    <AppProvider>
      <RootNavigator />
    </AppProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
    backgroundColor: colors.background,
  },
  errorTitle: {
    fontSize: typography.subtitle,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  errorText: {
    fontSize: typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 420,
  },
});
