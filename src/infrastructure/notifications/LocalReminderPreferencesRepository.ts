import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import {
  DEFAULT_REMINDER_PREFERENCES,
  ReminderPreferences,
  validateReminderPreferences,
} from '../../domain/entities/ExpirationReminder';
import { ReminderPreferencesRepository } from '../../domain/ports/NotificationPort';

function storageKeyForHousehold(householdId: string): string {
  return `pantrygo_reminder_prefs_${householdId}`;
}

export class LocalReminderPreferencesRepository implements ReminderPreferencesRepository {
  private readonly memoryFallback = new Map<string, ReminderPreferences>();

  async getPreferences(householdId: string): Promise<ReminderPreferences> {
    const key = storageKeyForHousehold(householdId);
    const raw = await this.readRaw(key);
    if (!raw) {
      return DEFAULT_REMINDER_PREFERENCES;
    }

    try {
      const parsed = JSON.parse(raw) as ReminderPreferences;
      return validateReminderPreferences(parsed);
    } catch {
      return DEFAULT_REMINDER_PREFERENCES;
    }
  }

  async savePreferences(
    householdId: string,
    preferences: ReminderPreferences,
  ): Promise<ReminderPreferences> {
    const validated = validateReminderPreferences(preferences);
    const key = storageKeyForHousehold(householdId);
    await this.writeRaw(key, JSON.stringify(validated));
    return validated;
  }

  private async readRaw(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
      const cached = this.memoryFallback.get(key);
      return cached ? JSON.stringify(cached) : null;
    }

    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      const cached = this.memoryFallback.get(key);
      return cached ? JSON.stringify(cached) : null;
    }
  }

  private async writeRaw(key: string, serialized: string): Promise<void> {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, serialized);
        return;
      }
      this.memoryFallback.set(key, JSON.parse(serialized) as ReminderPreferences);
      return;
    }

    try {
      await SecureStore.setItemAsync(key, serialized);
    } catch {
      this.memoryFallback.set(key, JSON.parse(serialized) as ReminderPreferences);
    }
  }
}
