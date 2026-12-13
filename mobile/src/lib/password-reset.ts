import * as Linking from 'expo-linking';

import { authRedirectUrl } from './auth-redirect';

type PasswordResetAuth<T> = {
  resetPasswordForEmail: (
    email: string,
    options: { redirectTo: string },
  ) => Promise<T>;
};

/** Web: this web app's reset page. Native: Expo's active runtime URL, including Expo Go and variant-specific schemes. */
export function requestPasswordReset<T>(auth: PasswordResetAuth<T>, email: string): Promise<T> {
  return auth.resetPasswordForEmail(email, {
    redirectTo: authRedirectUrl('/reset-password') ?? Linking.createURL('reset-password'),
  });
}
