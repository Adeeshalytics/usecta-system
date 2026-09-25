"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

/** Light / dark colour theme. The palette lives in app/globals.css as CSS
 *  variables per [data-theme]; Tailwind colours read those variables. */
export type Theme = "light" | "dark";

const KEY = "usecta_theme";

/** Runs before the page paints (inlined in <head>) so there is no flash of the
 *  wrong theme: the saved choice, else the device's light/dark setting. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('${KEY}');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='dark'}})();`;

const Ctx = createContext<{ theme: Theme; setTheme: (t: Theme) => void }>({
  theme: "dark",
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");

  useEffect(() => {
    setThemeState(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);

  const setTheme = useCallback((t: Theme) => {
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem(KEY, t);
    } catch {
      /* private mode: the choice lasts for this visit */
    }
    setThemeState(t);
  }, []);

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

/** Colours for charts (Recharts takes plain colour values, not CSS classes). */
const CHART = {
  dark: { grid: "#2A2D3A", axis: "#6B7280", tooltipBg: "#1A1D27", tooltipText: "#F9FAFB", line: "#3B82F6" },
  light: { grid: "#E2E5EB", axis: "#646C7A", tooltipBg: "#FFFFFF", tooltipText: "#111827", line: "#2563EB" },
};

export function useChartColors() {
  return CHART[useTheme().theme];
}
