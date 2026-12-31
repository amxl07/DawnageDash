import { createContext, useContext } from 'react';

/** Explicit owners prevent screens from guessing tab/header heights. */
export const NativeTabsContext = createContext(false);
export const NativeHeaderContext = createContext(false);
export const useNativeTabs = () => useContext(NativeTabsContext);
export const useNativeHeader = () => useContext(NativeHeaderContext);

/** v2 shell: how far tab roots must pad their bottom to clear the floating tab bar (null outside it). */
export const FloatingTabBarContext = createContext<number | null>(null);
export const useFloatingTabBarClearance = () => useContext(FloatingTabBarContext);

/** What stays free between the end of a page and what lies over its bottom. */
export const PAGE_END = 32;
