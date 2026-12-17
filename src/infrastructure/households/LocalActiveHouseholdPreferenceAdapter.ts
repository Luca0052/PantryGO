import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { ActiveHouseholdPreferencePort } from '../../domain/ports/HouseholdRepository';

function preferenceKey(userId: string): string {
  return `pantrygo_active_household_${userId}`;
}

export class LocalActiveHouseholdPreferenceAdapter implements ActiveHouseholdPreferencePort {
  private readonly memoryFallback = new Map<string, string>();

  async getPreferredHouseholdId(userId: string): Promise<string | null> {
    const key = preferenceKey(userId);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(key);
      }
      return this.memoryFallback.get(key) ?? null;
    }

    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return this.memoryFallback.get(key) ?? null;
    }
  }

  async setPreferredHouseholdId(userId: string, householdId: string): Promise<void> {
    const key = preferenceKey(userId);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, householdId);
        return;
      }
      this.memoryFallback.set(key, householdId);
      return;
    }

    try {
      await SecureStore.setItemAsync(key, householdId);
    } catch {
      this.memoryFallback.set(key, householdId);
    }
  }

  async clearPreferredHouseholdId(userId: string): Promise<void> {
    const key = preferenceKey(userId);
    this.memoryFallback.delete(key);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
      return;
    }

    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      // No-op if entry was absent.
    }
  }
}
