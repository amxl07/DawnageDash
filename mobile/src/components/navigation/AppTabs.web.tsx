/**
 * The web app is always the v2 design: the logo header and the floating tab bar (expo-router JS tabs),
 * exactly as on the phone. NativeTabs has no web implementation, so web never loads AppTabs.tsx.
 */
export { DesignTabs as AppTabs } from '@/features/shell/v2/DesignTabs';
