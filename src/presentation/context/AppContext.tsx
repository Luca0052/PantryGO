import React, { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Linking from 'expo-linking';
import { Household } from '../../domain/entities/Household';
import { UserSession } from '../../domain/entities/User';
import { ForbiddenError } from '../../domain/errors/AppError';
import {
  AppContainer,
  createAppContainer,
  createDemoAppContainer,
} from '../../infrastructure/container/AppContainer';
import {
  DEMO_RECOVERY_URL,
  DEMO_SAMPLE_INVITE_CODE,
} from '../../infrastructure/demo/DemoAdapters';
import { isPasswordRecoveryDeepLink } from '../../infrastructure/supabase/recoveryLink';
import { presentErrorMessage } from '../errors/presentError';
import {
  forgotPasswordInputSchema,
  inviteCodeInputSchema,
  parsePresentationInput,
  resetPasswordInputSchema,
  signInInputSchema,
  signUpInputSchema,
} from '../validation/inputSchemas';

export type SignUpFeedback =
  | { readonly status: 'signed_in' }
  | { readonly status: 'confirmation_required'; readonly email: string };

export interface PendingRecoveryDeepLink {
  readonly id: number;
  readonly url: string;
}

interface AppContextValue {
  readonly container: AppContainer | null;
  readonly session: UserSession | null;
  readonly household: Household | null;
  readonly isInitializing: boolean;
  readonly isDemoMode: boolean;
  readonly demoRecoveryLink: string | null;
  readonly demoSampleInviteCode: string | null;
  readonly pendingRecoveryLink: PendingRecoveryDeepLink | null;
  readonly configError: string | null;
  readonly revocationNotice: string | null;
  consumePendingRecoveryLink(id: number): void;
  dismissRevocationNotice(): void;
  handleHouseholdError(error: unknown): Promise<boolean>;
  enableDemoMode(): void;
  signIn(rawEmail: string, rawPassword: string): Promise<void>;
  signUp(input: {
    email: string;
    password: string;
    displayName: string;
    householdName: string;
    inviteCode?: string | null;
  }): Promise<SignUpFeedback>;
  signOut(): Promise<void>;
  switchHousehold(householdId: string): Promise<void>;
  joinHouseholdByCode(rawCode: string): Promise<Household>;
  leaveCurrentHousehold(): Promise<Household>;
  requestPasswordReset(rawEmail: string): Promise<void>;
  beginPasswordRecovery(recoveryUrl: string | null): Promise<void>;
  completePasswordReset(newPassword: string, confirmation: string): Promise<void>;
  deleteHouseholdData(): Promise<void>;
  refreshSession(): Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function initContainer(): { container: AppContainer | null; configError: string | null } {
  try {
    return { container: createAppContainer(), configError: null };
  } catch (error) {
    return { container: null, configError: presentErrorMessage(error) };
  }
}

export function AppProvider({ children }: { readonly children: React.ReactNode }): React.JSX.Element {
  const [initialState] = useState(initContainer);
  const [container, setContainer] = useState<AppContainer | null>(initialState.container);
  const [configError, setConfigError] = useState<string | null>(initialState.configError);
  const [session, setSession] = useState<UserSession | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [revocationNotice, setRevocationNotice] = useState<string | null>(null);
  const evictingHouseholdIdRef = useRef<string | null>(null);
  const recoverySeqRef = useRef(0);
  const initialSeedUrlRef = useRef<string | null>(null);
  const [pendingRecoveryLink, setPendingRecoveryLink] =
    useState<PendingRecoveryDeepLink | null>(() => {
      try {
        const syncUrl = typeof Linking.getLinkingURL === 'function' ? Linking.getLinkingURL() : null;
        if (isPasswordRecoveryDeepLink(syncUrl)) {
          recoverySeqRef.current = 1;
          initialSeedUrlRef.current = syncUrl;
          return { id: 1, url: syncUrl };
        }
      } catch {
        // Ignore unavailable native linking module in non-native environments
      }
      return null;
    });

  const consumePendingRecoveryLink = useCallback((id: number) => {
    setPendingRecoveryLink((prev) => (prev && prev.id === id ? null : prev));
  }, []);

  // Capture both cold-start and warm onNewIntent recovery deep links at app root
  // BEFORE ResetPasswordScreen mounts (avoiding Expo Router consuming the URL event first).
  useEffect(() => {
    let isMounted = true;

    if (typeof Linking.getInitialURL === 'function') {
      void Linking.getInitialURL()
        .then((initialUrl) => {
          if (
            !isMounted ||
            !isPasswordRecoveryDeepLink(initialUrl) ||
            initialUrl === initialSeedUrlRef.current
          ) {
            return;
          }
          initialSeedUrlRef.current = initialUrl;
          recoverySeqRef.current += 1;
          setPendingRecoveryLink({ id: recoverySeqRef.current, url: initialUrl });
        })
        .catch(() => undefined);
    }

    if (typeof Linking.addEventListener !== 'function') {
      return () => {
        isMounted = false;
      };
    }

    const subscription = Linking.addEventListener('url', (event) => {
      if (!isMounted || !isPasswordRecoveryDeepLink(event?.url)) {
        return;
      }
      recoverySeqRef.current += 1;
      setPendingRecoveryLink({ id: recoverySeqRef.current, url: event.url });
    });

    return () => {
      isMounted = false;
      subscription?.remove();
    };
  }, []);

  const dismissRevocationNotice = useCallback(() => {
    setRevocationNotice(null);
  }, []);

  const evictRevokedHousehold = useCallback(
    async (revokedHouseholdId: string) => {
      if (!container || evictingHouseholdIdRef.current === revokedHouseholdId) {
        return;
      }
      evictingHouseholdIdRef.current = revokedHouseholdId;
      try {
        const recovered =
          await container.manageSession.recoverFromRevokedHousehold(revokedHouseholdId);
        setSession(recovered?.session ?? null);
        setHousehold(recovered?.household ?? null);
        if (recovered) {
          setRevocationNotice('Tu acceso al hogar compartido finalizó. Volviste a tu hogar.');
        }
      } catch (recoveryError) {
        container.logger.warn('Failed to recover after household access revocation', {
          action: 'recover_revoked_household_failed',
          errorMessage: presentErrorMessage(recoveryError),
        });
      } finally {
        evictingHouseholdIdRef.current = null;
      }
    },
    [container],
  );

  const handleHouseholdError = useCallback(
    async (error: unknown): Promise<boolean> => {
      const isAccessDenied =
        error instanceof ForbiddenError &&
        (error.code === 'HOUSEHOLD_ACCESS_DENIED' || error.code === 'FORBIDDEN');
      if (!isAccessDenied || !household) {
        return false;
      }
      await evictRevokedHousehold(household.id);
      return true;
    },
    [household, evictRevokedHousehold],
  );

  const refreshSession = useCallback(async () => {
    if (!container) {
      setIsInitializing(false);
      return;
    }
    setIsInitializing(true);
    try {
      const ctx = await container.manageSession.getCurrentContext();
      setSession(ctx?.session ?? null);
      setHousehold(ctx?.household ?? null);
    } catch (error) {
      container.logger.warn('Failed to restore initial session', {
        action: 'restore_session',
        errorMessage: presentErrorMessage(error),
      });
      setSession(null);
      setHousehold(null);
    } finally {
      setIsInitializing(false);
    }
  }, [container]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!container || !session || !household || isInitializing) {
      return undefined;
    }

    const activeHouseholdId = household.id;
    let isCancelled = false;

    const verifyAccess = async (): Promise<void> => {
      try {
        const stillHasAccess =
          await container.manageSession.hasActiveAccessToHousehold(activeHouseholdId);
        if (!isCancelled && !stillHasAccess) {
          await evictRevokedHousehold(activeHouseholdId);
        }
      } catch {
        // Ignore transient network hiccups during background heartbeat.
      }
    };

    const intervalHandle = setInterval(() => {
      void verifyAccess();
    }, 8_000);

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void verifyAccess();
      }
    });

    return () => {
      isCancelled = true;
      clearInterval(intervalHandle);
      appStateSubscription.remove();
    };
  }, [container, session, household, isInitializing, evictRevokedHousehold]);

  const enableDemoMode = useCallback(() => {
    setConfigError(null);
    setContainer(createDemoAppContainer());
  }, []);

  const requireContainer = useCallback((): AppContainer => {
    if (!container) {
      throw new Error(configError ?? 'Configuración incompleta.');
    }
    return container;
  }, [container, configError]);

  const signIn = useCallback(
    async (rawEmail: string, rawPassword: string) => {
      const validated = parsePresentationInput(signInInputSchema, {
        email: rawEmail,
        password: rawPassword,
      });
      const result = await requireContainer().signIn.execute(validated);
      setSession(result.session);
      setHousehold(result.household);
    },
    [requireContainer],
  );

  const signUp = useCallback(
    async (input: {
      email: string;
      password: string;
      displayName: string;
      householdName: string;
      inviteCode?: string | null;
    }): Promise<SignUpFeedback> => {
      const validated = parsePresentationInput(signUpInputSchema, input);
      const result = await requireContainer().signUpAndCreateHousehold.execute(validated);
      if (result.status === 'confirmation_required') {
        return { status: 'confirmation_required', email: result.email };
      }
      setSession(result.session);
      setHousehold(result.household);
      return { status: 'signed_in' };
    },
    [requireContainer],
  );

  const signOut = useCallback(async () => {
    if (!container) return;
    await container.manageSession.signOut();
    setSession(null);
    setHousehold(null);
  }, [container]);

  const switchHousehold = useCallback(
    async (householdId: string) => {
      const target = await requireContainer().manageSession.switchActiveHousehold(householdId);
      setHousehold(target);
    },
    [requireContainer],
  );

  const joinHouseholdByCode = useCallback(
    async (rawCode: string): Promise<Household> => {
      const normalized = parsePresentationInput(inviteCodeInputSchema, rawCode);
      const joined = await requireContainer().manageHouseholdSharing.joinByInviteCode(normalized);
      setHousehold(joined);
      return joined;
    },
    [requireContainer],
  );

  const leaveCurrentHousehold = useCallback(async (): Promise<Household> => {
    if (!household) {
      throw new Error('No hay hogar activo seleccionado.');
    }
    const nextHousehold = await requireContainer().manageHouseholdSharing.leaveHousehold(
      household.id,
    );
    setHousehold(nextHousehold);
    return nextHousehold;
  }, [requireContainer, household]);

  const requestPasswordReset = useCallback(
    async (rawEmail: string) => {
      const validated = parsePresentationInput(forgotPasswordInputSchema, { email: rawEmail });
      await requireContainer().manageSession.requestPasswordReset(validated.email);
    },
    [requireContainer],
  );

  const beginPasswordRecovery = useCallback(
    async (recoveryUrl: string | null) => {
      await requireContainer().resetPassword.beginRecovery(recoveryUrl);
    },
    [requireContainer],
  );

  const completePasswordReset = useCallback(
    async (newPassword: string, confirmation: string) => {
      const validated = parsePresentationInput(resetPasswordInputSchema, {
        newPassword,
        confirmation,
      });
      const activeContainer = requireContainer();
      await activeContainer.resetPassword.complete(validated);
      const ctx = await activeContainer.manageSession.getCurrentContext();
      setSession(ctx?.session ?? null);
      setHousehold(ctx?.household ?? null);
    },
    [requireContainer],
  );

  const deleteHouseholdData = useCallback(async () => {
    if (!container || !household) return;
    await container.manageSession.deleteMyHouseholdData(household.id);
    setSession(null);
    setHousehold(null);
  }, [container, household]);

  const isDemoMode = container?.env.demoMode ?? false;

  const value = useMemo<AppContextValue>(
    () => ({
      container,
      session,
      household,
      isInitializing,
      isDemoMode,
      demoRecoveryLink: isDemoMode ? DEMO_RECOVERY_URL : null,
      demoSampleInviteCode: isDemoMode ? DEMO_SAMPLE_INVITE_CODE : null,
      pendingRecoveryLink,
      configError,
      revocationNotice,
      consumePendingRecoveryLink,
      dismissRevocationNotice,
      handleHouseholdError,
      enableDemoMode,
      signIn,
      signUp,
      signOut,
      switchHousehold,
      joinHouseholdByCode,
      leaveCurrentHousehold,
      requestPasswordReset,
      beginPasswordRecovery,
      completePasswordReset,
      deleteHouseholdData,
      refreshSession,
    }),
    [
      container,
      session,
      household,
      isInitializing,
      isDemoMode,
      pendingRecoveryLink,
      configError,
      revocationNotice,
      consumePendingRecoveryLink,
      dismissRevocationNotice,
      handleHouseholdError,
      enableDemoMode,
      signIn,
      signUp,
      signOut,
      switchHousehold,
      joinHouseholdByCode,
      leaveCurrentHousehold,
      requestPasswordReset,
      beginPasswordRecovery,
      completePasswordReset,
      deleteHouseholdData,
      refreshSession,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext(): AppContextValue {
  const ctx = React.useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}
