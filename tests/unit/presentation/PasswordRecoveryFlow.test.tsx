import React, { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import ResetPasswordScreen, {
  resetConsumedNativeLinkingUrlForTests,
} from '../../../src/app/(auth)/reset-password';
import { AppProvider } from '../../../src/presentation/context/AppContext';

const mockUrlListeners = new Set<(event: { url: string }) => void>();
const mockReplace = jest.fn();
const mockBeginRecovery = jest.fn();
const mockCompleteReset = jest.fn();
const mockGetCurrentContext = jest.fn();

jest.mock('expo-linking', () => ({
  getLinkingURL: jest.fn(() => null),
  getInitialURL: jest.fn(async () => null),
  useLinkingURL: jest.fn(() => null),
  addEventListener: jest.fn((_type: string, cb: (event: { url: string }) => void) => {
    mockUrlListeners.add(cb);
    return {
      remove: () => {
        mockUrlListeners.delete(cb);
      },
    };
  }),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: jest.fn(),
    back: jest.fn(),
  }),
  useLocalSearchParams: () => ({}),
  useNavigation: () => ({
    addListener: jest.fn(() => jest.fn()),
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

jest.mock('../../../src/presentation/hooks/useBlockHardwareBack', () => ({
  useBlockHardwareBack: jest.fn(),
}));

jest.mock('../../../src/infrastructure/container/AppContainer', () => ({
  createAppContainer: () => ({
    env: { demoMode: false },
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
    manageSession: {
      getCurrentContext: mockGetCurrentContext,
      hasActiveAccessToHousehold: jest.fn(async () => true),
      signOut: jest.fn(),
      requestPasswordReset: jest.fn(),
    },
    resetPassword: {
      beginRecovery: mockBeginRecovery,
      complete: mockCompleteReset,
    },
  }),
  createDemoAppContainer: jest.fn(),
}));

function emitIncomingDeepLink(url: string): void {
  for (const listener of mockUrlListeners) {
    listener({ url });
  }
}

function Harness({ initialShowReset }: { readonly initialShowReset: boolean }): React.JSX.Element {
  const [showReset, setShowReset] = useState(initialShowReset);
  return (
    <AppProvider>
      {showReset ? (
        <ResetPasswordScreen />
      ) : (
        <Pressable onPress={() => setShowReset(true)}>
          <Text>Mount Reset Screen</Text>
        </Pressable>
      )}
    </AppProvider>
  );
}

describe('Password recovery warm deep-link flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUrlListeners.clear();
    resetConsumedNativeLinkingUrlForTests();
    mockGetCurrentContext.mockResolvedValue(null);
    mockBeginRecovery.mockResolvedValue(undefined);
    mockCompleteReset.mockResolvedValue({
      userId: 'user-1',
      email: 'poncepaola69@gmail.com',
      displayName: 'Paola',
    });
  });

  it('should_capture_warm_deep_link_before_reset_screen_mounts_and_allow_updating_password', async () => {
    // Arrange: App is already running (getInitialURL is null) on another screen before ResetPasswordScreen mounts
    const { getByText, getByPlaceholderText, queryByText } = render(
      <Harness initialShowReset={false} />,
    );

    await waitFor(() => {
      expect(mockUrlListeners.size).toBeGreaterThan(0);
    });

    const warmUrl =
      'pantrygo://reset-password#access_token=acc123&refresh_token=ref456&type=recovery';

    // Act 1: Gmail redirects to pantrygo://reset-password#... BEFORE ResetPasswordScreen mounts
    act(() => {
      emitIncomingDeepLink(warmUrl);
    });

    // Act 2: Expo Router now mounts ResetPasswordScreen (after the 'url' event already fired!)
    fireEvent.press(getByText('Mount Reset Screen'));

    // Assert 1: Recovery succeeds immediately using root-captured URL, never showing missing-link error
    await waitFor(() => {
      expect(getByText('Elegí tu nueva contraseña')).toBeTruthy();
    });
    expect(mockBeginRecovery).toHaveBeenCalledTimes(1);
    expect(mockBeginRecovery).toHaveBeenCalledWith(warmUrl);
    expect(
      queryByText('No encontramos el enlace de recuperación. Abrilo desde el correo que te enviamos.'),
    ).toBeNull();

    // Act 3: User enters new password and saves
    fireEvent.changeText(getByPlaceholderText('Mínimo 8 caracteres'), 'NuevaClave2026');
    fireEvent.changeText(getByPlaceholderText('Repetí la contraseña'), 'NuevaClave2026');
    fireEvent.press(getByText('Guardar contraseña'));

    await waitFor(() => {
      expect(mockCompleteReset).toHaveBeenCalledWith({
        newPassword: 'NuevaClave2026',
        confirmation: 'NuevaClave2026',
      });
      expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
    });
  });

  it('should_accept_a_fresh_recovery_link_after_first_showing_an_expired_link_error', async () => {
    // Arrange
    mockBeginRecovery
      .mockRejectedValueOnce(
        new Error('Este enlace de recuperación ya fue usado o venció. Pedí uno nuevo desde "Olvidé mi contraseña".'),
      )
      .mockResolvedValueOnce(undefined);

    const { getByText } = render(<Harness initialShowReset />);

    await waitFor(() => {
      expect(mockUrlListeners.size).toBeGreaterThan(0);
    });

    // Act 1: User taps an old/expired link first
    act(() => {
      emitIncomingDeepLink('pantrygo://reset-password#error=access_denied&error_code=otp_expired');
    });

    await waitFor(() => {
      expect(
        getByText(
          'Este enlace de recuperación ya fue usado o venció. Pedí uno nuevo desde "Olvidé mi contraseña".',
        ),
      ).toBeTruthy();
    });

    // Act 2: User switches back to Gmail and taps the fresh email link
    const freshUrl =
      'pantrygo://reset-password#access_token=freshAcc&refresh_token=freshRef&type=recovery';
    act(() => {
      emitIncomingDeepLink(freshUrl);
    });

    // Assert 2: Screen transitions smoothly from invalid state to password form
    await waitFor(() => {
      expect(getByText('Elegí tu nueva contraseña')).toBeTruthy();
    });
    expect(mockBeginRecovery).toHaveBeenNthCalledWith(2, freshUrl);
  });
});
