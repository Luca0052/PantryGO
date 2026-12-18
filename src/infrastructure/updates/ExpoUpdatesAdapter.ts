import { Platform } from 'react-native';
import {
  AppUpdateActionOutcome,
  AppUpdatePort,
  AppUpdateStatusInfo,
} from '../../domain/ports/AppUpdatePort';

interface ExpoUpdatesCheckResult {
  readonly isAvailable: boolean;
}

interface ExpoUpdatesFetchResult {
  readonly isNew: boolean;
}

interface ExpoUpdatesModuleLike {
  readonly isEnabled?: boolean;
  readonly channel?: string | null;
  readonly runtimeVersion?: string | null;
  readonly updateId?: string | null;
  readonly isEmbeddedLaunch?: boolean;
  checkForUpdateAsync(): Promise<ExpoUpdatesCheckResult>;
  fetchUpdateAsync(): Promise<ExpoUpdatesFetchResult>;
  reloadAsync(): Promise<void>;
}

function loadExpoUpdatesModule(): ExpoUpdatesModuleLike | null {
  if (Platform.OS === 'web') {
    return null;
  }

  try {
    // Lazy require avoids triggering expo-updates native JSI event listeners during app boot.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-updates') as ExpoUpdatesModuleLike;
  } catch {
    return null;
  }
}

export class ExpoUpdatesAdapter implements AppUpdatePort {
  getStatusInfo(): AppUpdateStatusInfo {
    const updatesModule = loadExpoUpdatesModule();
    const isSupported = Boolean(updatesModule?.isEnabled);
    return {
      isSupported,
      channel: updatesModule?.channel ?? null,
      runtimeVersion: updatesModule?.runtimeVersion ?? null,
      currentUpdateId: updatesModule?.updateId ?? null,
      isEmbeddedLaunch: updatesModule?.isEmbeddedLaunch ?? true,
    };
  }

  async checkAndApplyUpdate(): Promise<AppUpdateActionOutcome> {
    const updatesModule = loadExpoUpdatesModule();
    if (!updatesModule || !updatesModule.isEnabled) {
      return { status: 'not_supported' };
    }

    const checkResult = await updatesModule.checkForUpdateAsync();
    if (!checkResult.isAvailable) {
      return { status: 'up_to_date' };
    }

    const fetchResult = await updatesModule.fetchUpdateAsync();
    if (!fetchResult.isNew) {
      return { status: 'up_to_date' };
    }

    await updatesModule.reloadAsync();
    return { status: 'reloaded' };
  }
}
