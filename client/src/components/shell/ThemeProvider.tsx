import type { ReactNode } from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

export type Appearance = "light" | "dark" | "system";

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      storageKey="dawnage-dash-theme"
    >
      {children}
    </NextThemesProvider>
  );
}

export function useAppearance(): { appearance: Appearance; setAppearance: (value: Appearance) => void } {
  const { theme, setTheme } = useTheme();
  const appearance: Appearance = theme === "dark" || theme === "system" ? theme : "light";
  return { appearance, setAppearance: (value) => setTheme(value) };
}
