import { reapplyAccent } from "../utils/accent";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type Theme = "light" | "dark";

const STORAGE_KEY = "rikven-theme";

interface ThemeContextValue {
  theme: Theme;
  isDark: boolean;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  /** Tema padrão da empresa: só vale para quem nunca escolheu claro/escuro manualmente. */
  applyCompanyDefault: (t: Theme | "auto" | undefined) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  isDark: false,
  setTheme: () => {},
  toggleTheme: () => {},
  applyCompanyDefault: () => {},
});

/** O script do index.html já colocou (ou não) a classe "dark" no <html> antes
 * de o React carregar — então o estado inicial só lê o que já está lá. */
function readInitialTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function applyTheme(theme: Theme, animate: boolean) {
  const root = document.documentElement;
  if (animate) {
    root.classList.add("theme-switching");
    window.setTimeout(() => root.classList.remove("theme-switching"), 400);
  }
  root.classList.toggle("dark", theme === "dark");
  // A cor de destaque é calculada por tema (mais clara no escuro).
  reapplyAccent();
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? "#0B0D12" : "#F3F5F9");
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readInitialTheme);

  const setTheme = useCallback((t: Theme) => {
    applyTheme(t, true);
    setThemeState(t);
    try {
      localStorage.setItem(STORAGE_KEY, t);
    } catch {
      /* navegador sem localStorage: o tema só vale até recarregar */
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "light" : "dark");
  }, [setTheme]);

  const applyCompanyDefault = useCallback((t: Theme | "auto" | undefined) => {
    let hasChoice = false;
    try {
      hasChoice = localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
      hasChoice = false;
    }
    if (hasChoice || !t) return;
    const next: Theme = t === "auto" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : t;
    applyTheme(next, false);
    setThemeState(next);
  }, []);

  // Enquanto a pessoa nunca escolheu manualmente, acompanha o tema do sistema.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    function onChange(e: MediaQueryListEvent) {
      let hasChoice = false;
      try {
        hasChoice = localStorage.getItem(STORAGE_KEY) !== null;
      } catch {
        hasChoice = false;
      }
      if (hasChoice) return;
      const next: Theme = e.matches ? "dark" : "light";
      applyTheme(next, true);
      setThemeState(next);
    }
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const value = useMemo(
    () => ({ theme, isDark: theme === "dark", setTheme, toggleTheme, applyCompanyDefault }),
    [theme, setTheme, toggleTheme, applyCompanyDefault]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
