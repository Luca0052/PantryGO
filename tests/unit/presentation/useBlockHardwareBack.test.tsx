import React from 'react';
import { BackHandler, Platform, Text } from 'react-native';
import { render } from '@testing-library/react-native';
import { useBlockHardwareBack } from '../../../src/presentation/hooks/useBlockHardwareBack';

jest.mock('expo-router', () => {
  const reactModule = jest.requireActual<typeof import('react')>('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      reactModule.useEffect(effect, [effect]);
    },
  };
});

function TestScreen(): React.JSX.Element {
  useBlockHardwareBack();
  return <Text>Pantalla protegida</Text>;
}

describe('useBlockHardwareBack', () => {
  const originalPlatformOs = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalPlatformOs });
    jest.restoreAllMocks();
  });

  it('should_intercept_android_hardware_back_and_remove_subscription_on_unmount', () => {
    // Arrange
    Object.defineProperty(Platform, 'OS', { value: 'android' });
    const removeMock = jest.fn();
    let registeredHandler: (() => boolean | null | undefined) | undefined;
    const addListenerSpy = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_eventName, handler) => {
        registeredHandler = handler;
        return { remove: removeMock };
      });

    // Act
    const { unmount } = render(<TestScreen />);

    // Assert
    expect(addListenerSpy).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    expect(registeredHandler?.()).toBe(true);

    unmount();
    expect(removeMock).toHaveBeenCalledTimes(1);
  });

  it('should_not_register_hardware_back_listener_on_non_android_platforms', () => {
    // Arrange
    Object.defineProperty(Platform, 'OS', { value: 'ios' });
    const addListenerSpy = jest.spyOn(BackHandler, 'addEventListener');

    // Act
    render(<TestScreen />);

    // Assert
    expect(addListenerSpy).not.toHaveBeenCalled();
  });
});
