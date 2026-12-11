import { useCallback } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';

/**
 * Blocks Android system/gesture back navigation while the current screen is focused
 * so returning to previous screens happens exclusively via explicit UI buttons.
 */
export function useBlockHardwareBack(): void {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') {
        return undefined;
      }

      const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
      return () => {
        subscription.remove();
      };
    }, []),
  );
}
