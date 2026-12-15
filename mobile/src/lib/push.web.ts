/** No push on web yet (web push with VAPID is a later phase), so no token listener is ever registered. */
export async function registerPushToken(): Promise<void> {}
export async function unregisterPushToken(): Promise<void> {}
