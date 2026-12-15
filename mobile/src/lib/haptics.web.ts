/**
 * No haptics in the web app. expo-haptics' web version vibrates on Android and clicks a hidden switch on
 * iOS; in a browser that reads as a buzz or a stray click (and Chrome logs a warning before the first tap).
 */
export { ImpactFeedbackStyle, NotificationFeedbackType } from 'expo-haptics';
export const selectionAsync = async (): Promise<void> => undefined;
export const impactAsync = async (_style?: unknown): Promise<void> => undefined;
export const notificationAsync = async (_type?: unknown): Promise<void> => undefined;
