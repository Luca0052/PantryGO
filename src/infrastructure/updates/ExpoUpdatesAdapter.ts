import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import {
  AppUpdateActionOutcome,
  AppUpdatePort,
  AppUpdateStatusInfo,
} from '../../domain/ports/AppUpdatePort';

export class ExpoUpdatesAdapter implements AppUpdatePort {
  getStatusInfo(): AppUpdateStatusInfo {
    const isSupported = Platform.OS !== 'web' && Updates.isEnabled;
    return {
      isSupported,
      channel: Updates.channel ?? null,
      runtimeVersion: Updates.runtimeVersion ?? null,
      currentUpdateId: Updates.updateId ?? null,
      isEmbeddedLaunch: Updates.isEmbeddedLaunch,
    };
  }

  async checkAndApplyUpdate(): Promise<AppUpdateActionOutcome> {
    if (Platform.OS === 'web' || !Updates.isEnabled) {
      return { status: 'not_supported' };
    }

    const checkResult = await Updates.checkForUpdateAsync();
    if (!checkResult.isAvailable) {
      return { status: 'up_to_date' };
    }

    const fetchResult = await Updates.fetchUpdateAsync();
    if (!fetchResult.isNew) {
      return { status: 'up_to_date' };
    }

    await Updates.reloadAsync();
    return { status: 'reloaded' };
  }
}
