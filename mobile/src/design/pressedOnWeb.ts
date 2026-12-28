import { Platform } from 'react-native';

/** Which of several buttons is chosen. React Native for Web leaves `accessibilityState` out, so there a screen reader needs this beside it. */
export const pressedOnWeb = (chosen: boolean): object => (Platform.OS === 'web' ? { 'aria-pressed': chosen } : {});
