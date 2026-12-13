import { readAuthRedirect } from './auth-redirect';

test('a reset-password link is recovery', () => {
  expect(readAuthRedirect('https://app.example.com/reset-password#access_token=a&refresh_token=r&expires_in=3600&token_type=bearer&type=recovery'))
    .toEqual({ type: 'recovery', error: null });
});

test('a verify-email link is signup', () => {
  expect(readAuthRedirect('https://app.example.com/#access_token=a&refresh_token=r&type=signup')).toEqual({ type: 'signup', error: null });
});

test('an expired link gives a short message, whether the error is in the fragment or the query', () => {
  const expired = { type: null, error: 'That link has expired. Request a new one.' };
  expect(readAuthRedirect('https://app.example.com/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')).toEqual(expired);
  expect(readAuthRedirect('https://app.example.com/?error=access_denied&error_code=otp_expired')).toEqual(expired);
  expect(readAuthRedirect('https://app.example.com/?error=server_error&error_description=<script>')).toEqual({ type: null, error: 'That link could not be used. Request a new one.' });
});

test('an ordinary page address is not an auth redirect', () => {
  expect(readAuthRedirect('https://app.example.com/plans?tab=history')).toEqual({ type: null, error: null });
  expect(readAuthRedirect('not a url')).toEqual({ type: null, error: null });
});
