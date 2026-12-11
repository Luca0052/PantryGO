import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Household } from '../../domain/entities/Household';
import { UserSession } from '../../domain/entities/User';
import {
  AppContainer,
  createAppContainer,
  createDemoAppContainer,
} from '../../infrastructure/container/AppContainer';
import { presentErrorMessage } from '../errors/presentError';
import {
  parsePresentationInput,
  signInInputSchema,
  signUpInputSchema,
} from '../validation/inputSchemas';

interface AppContextValue {
  readonly container: AppContainer | null;
  readonly session: UserSession | null;
  readonly household: Household | null;
  readonly isInitializing: boolean;
  readonly isDemoMode: boolean;
  readonly configError: string | null;
  enableDemoMode(): void;
  signIn(rawEmail: string, rawPassword: string): Promise<void>;
  signUp(input: {
    email: string;
    password: string;
    displayName: string;
    householdName: string;
  }): Promise<void>;
  signOut(): Promise<void>;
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

  const signIn = useCallback(
    async (rawEmail: string, rawPassword: string) => {
      if (!container) throw new Error(configError ?? 'Configuración incompleta.');
      const validated = parsePresentationInput(signInInputSchema, {
        email: rawEmail,
        password: rawPassword,
      });
      const result = await container.signIn.execute(validated);
      setSession(result.session);
      setHousehold(result.household);
    },
    [container, configError],
  );

  const signUp = useCallback(
    async (input: {
      email: string;
      password: string;
      displayName: string;
      householdName: string;
    }) => {
      if (!container) throw new Error(configError ?? 'Configuración incompleta.');
      const validated = parsePresentationInput(signUpInputSchema, input);
      const result = await container.signUpAndCreateHousehold.execute(validated);
      setSession(result.session);
      setHousehold(result.household);
    },
    [container, configError],
  );

  const signOut = useCallback(async () => {
    if (!container) return;
    await container.manageSession.signOut();
    setSession(null);
    setHousehold(null);
  }, [container]);

  const deleteHouseholdData = useCallback(async () => {
    if (!container || !household) return;
    await container.manageSession.deleteMyHouseholdData(household.id);
    setSession(null);
    setHousehold(null);
  }, [container, household]);

  const value = useMemo<AppContextValue>(
    () => ({
      container,
      session,
      household,
      isInitializing,
      isDemoMode: container?.env.demoMode ?? false,
      configError,
      enableDemoMode,
      signIn,
      signUp,
      signOut,
      deleteHouseholdData,
      refreshSession,
    }),
    [
      container,
      session,
      household,
      isInitializing,
      configError,
      enableDemoMode,
      signIn,
      signUp,
      signOut,
      deleteHouseholdData,
      refreshSession,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}
