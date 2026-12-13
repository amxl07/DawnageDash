/**
 * Whether the old dashboard sends a signed-in user to the new client web app (W1.10): only a client
 * (role "client", never a coach or admin, even while "viewing as" a client), only once the app's URL is
 * configured, and never on the privacy page.
 */
export function showsClientAppMoved(input: { appUrl: string | undefined; role: string | undefined; location: string }): boolean {
  return Boolean(input.appUrl) && input.role === 'client' && input.location !== '/privacy';
}
