import { createContext, useContext, useMemo, type ReactNode } from "react";

import { Colors, type ThemeType } from "@/constants/colors";
import { useScanStore } from "@/store/scanStore";

export interface AppTheme {
  mode: "dark" | "light";
  colors: ThemeType;
}

const ThemeContext = createContext<AppTheme | null>(null);

/**
 * Runtime theme provider. It subscribes with a *selector* (not the whole store)
 * so theme changes don't re-render every screen — and it exposes the resolved
 * palette so components stop importing the static `Theme` (= Colors.dark).
 *
 * Additive: not yet mounted in `app/_layout.tsx`; mount during Milestone 1.
 */
export function AppThemeProvider({ children }: { children: ReactNode }) {
  const mode = useScanStore((state) => state.themeMode);

  const value = useMemo<AppTheme>(
    () => ({ mode, colors: Colors[mode] }),
    [mode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): AppTheme {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error("useAppTheme must be used inside <AppThemeProvider>");
  }
  return value;
}
