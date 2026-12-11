import * as Linking from 'expo-linking';
import { AuthRedirectUrls } from './SupabaseAuthAdapter';

/**
 * Deep links used by Supabase emails. They must be listed in the project's
 * Authentication > URL Configuration > Redirect URLs (see README).
 */
export function buildAuthRedirectUrls(): AuthRedirectUrls {
  return {
    passwordReset: Linking.createURL('reset-password'),
    emailConfirmation: Linking.createURL('login'),
  };
}
