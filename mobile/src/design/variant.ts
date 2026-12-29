import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';

export type DesignVersion = 'v1' | 'v2';
export type DesignScreen =
  | 'shell' | 'home' | 'checkin' | 'logger' | 'training' | 'nutrition' | 'you'
  | 'weekly' | 'measurements' | 'photos' | 'profile' | 'settings' | 'auth' | 'setup';
type Overrides = Partial<Record<DesignScreen | 'global', DesignVersion>>;

const KEY = 'dawnage-design-overrides';

/** Fixed per build (EXPO_PUBLIC_DESIGN=v2). Store builds use only this; deleted with v1 before store build 1. */
export const BUILD_DESIGN: DesignVersion = process.env.EXPO_PUBLIC_DESIGN === 'v2' ? 'v2' : 'v1';

const isProduction = () => (Constants.expoConfig?.extra as { appVariant?: string } | undefined)?.appVariant === 'production';
const listeners = new Set<() => void>();

/** Dev and preview builds may switch designs on the device; store builds may not. */
export const designOverridesAllowed = (): boolean => !isProduction();

async function readOverrides(): Promise<Overrides> {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}') as Overrides;
  } catch {
    return {};
  }
}

/** Dev and preview builds only: compare old and new on the same phone, per screen or for all screens. */
export async function setDesignOverride(target: DesignScreen | 'global', value: DesignVersion | null): Promise<void> {
  const overrides = await readOverrides();
  if (value) overrides[target] = value;
  else delete overrides[target];
  await AsyncStorage.setItem(KEY, JSON.stringify(overrides));
  listeners.forEach((listener) => listener());
}

/** Which UI a route renders, or null until this device was asked. For a page that would send people away: that can't be undone. */
export function useKnownDesign(screen: DesignScreen): DesignVersion | null {
  const [version, setVersion] = useState<DesignVersion | null>(() => (isProduction() ? BUILD_DESIGN : null));
  useEffect(() => {
    if (isProduction()) return;
    let active = true;
    const load = () => {
      void readOverrides().then((o) => { if (active) setVersion(o[screen] ?? o.global ?? BUILD_DESIGN); });
    };
    load();
    listeners.add(load);
    return () => { active = false; listeners.delete(load); };
  }, [screen]);
  return version;
}

/** Which UI a route renders. Production builds ignore device overrides. */
export const useDesign = (screen: DesignScreen): DesignVersion => useKnownDesign(screen) ?? BUILD_DESIGN;
