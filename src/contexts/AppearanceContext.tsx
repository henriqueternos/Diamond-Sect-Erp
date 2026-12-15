import React, { createContext, useContext, useEffect, useState } from "react";
import { useAuthContext } from "./AuthContext";
import { useTheme } from "./ThemeContext";
import { Appearance, AppearanceService, DEFAULT_APPEARANCE, normalizeAppearance } from "../services/AppearanceService";
import { applyAccent } from "../utils/accent";

const CACHE_KEY = "ds_appearance";
const BASE_TITLE = document.title;

const AppearanceContext = createContext<Appearance>(DEFAULT_APPEARANCE);

function readCache(): Appearance {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? normalizeAppearance(JSON.parse(raw)) : DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function writeCache(a: Appearance) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(a));
  } catch {
    /* sem armazenamento: só não lembra entre visitas */
  }
}

/**
 * Carrega a aparência escolhida pelo administrador (cor, logo, nome e tema
 * padrão) e aplica no sistema. A leitura no banco exige login, então a última
 * cor conhecida fica guardada no navegador para a tela de login já abrir
 * com ela (não guarda nada sensível: só a cor, o nome e a logo).
 */
export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser } = useAuthContext();
  const { applyCompanyDefault } = useTheme();
  const [appearance, setAppearance] = useState<Appearance>(readCache);

  // Antes do login: usa o que ficou guardado da última visita.
  useEffect(() => {
    applyAccent(readCache().accent);
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    return AppearanceService.subscribe(
      (a) => {
        setAppearance(a);
        writeCache(a);
      },
      (err) => {
        if (import.meta.env.DEV) console.warn("Não foi possível ler a aparência:", err);
      }
    );
  }, [firebaseUser?.uid]);

  useEffect(() => {
    applyAccent(appearance.accent);
    document.title = appearance.panelName ? `${appearance.panelName} | Sistema de Locação` : BASE_TITLE;
    if (firebaseUser) applyCompanyDefault(appearance.themeDefault);
  }, [appearance, firebaseUser?.uid]);

  return <AppearanceContext.Provider value={appearance}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  return useContext(AppearanceContext);
}
