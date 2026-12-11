import React, { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { Household } from '../../domain/entities/Household';
import { UserSession } from '../../domain/entities/User';
import {
  AppContainer,
  createAppContainer,
  createDemoAppContainer,
} from '../../infrastructure/container/AppContainer';
import {
  DEMO_RECOVERY_URL,
  DEMO_SAMPLE_INVITE_CODE,
} from '../../infrastructure/demo/DemoAdapters';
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

interface AppContextValue {
  readonly container: AppContainer | null;
  readonly session: UserSession | null;
  readonly household: Household | null;
  readonly isInitializing: boolean;
  readonly isDemoMode: boolean;
  readonly demoRecoveryLink: string | null;
  readonly demoSampleInviteCode: string | null;
  readonly configError: string | null;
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
      configError,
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
      configError,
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
