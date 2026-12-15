import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";
import { isValidHex } from "../utils/accent";

export type ThemeDefault = "light" | "dark" | "auto";

export interface Appearance {
  /** Nome exibido no menu e na aba do navegador (vazio = marca padrão). */
  panelName: string;
  /** Logo (URL https). Vazio = logo padrão. */
  logoUrl: string;
  /** Cor de destaque em #rrggbb. Vazio = cor padrão. */
  accent: string;
  /** Tema com que o sistema abre para quem ainda não escolheu o seu. */
  themeDefault: ThemeDefault;
}

export const DEFAULT_APPEARANCE: Appearance = {
  panelName: "",
  logoUrl: "",
  accent: "",
  themeDefault: "auto",
};

// Fica na coleção que já existe (companySettings), em um documento próprio.
// As regras já existentes valem: qualquer usuário logado lê, só admin grava.
const ref = () => doc(db, "companySettings", "appearance");

/** Aceita só valores válidos, qualquer que seja o que veio do banco. */
export function normalizeAppearance(raw: unknown): Appearance {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const logo = typeof d.logoUrl === "string" && /^https:\/\//i.test(d.logoUrl) ? d.logoUrl : "";
  return {
    panelName: typeof d.panelName === "string" ? d.panelName.trim().slice(0, 60) : "",
    logoUrl: logo.slice(0, 500),
    accent: isValidHex(d.accent) ? (d.accent as string).trim() : "",
    themeDefault: d.themeDefault === "light" || d.themeDefault === "dark" ? d.themeDefault : "auto",
  };
}

export const AppearanceService = {
  subscribe(cb: (a: Appearance) => void, onError?: (err: unknown) => void) {
    return onSnapshot(
      ref(),
      (snap) => cb(snap.exists() ? normalizeAppearance(snap.data()) : DEFAULT_APPEARANCE),
      (err) => onError?.(err)
    );
  },

  async get(): Promise<Appearance> {
    const snap = await getDoc(ref());
    return snap.exists() ? normalizeAppearance(snap.data()) : DEFAULT_APPEARANCE;
  },

  async save(data: Appearance) {
    const clean = normalizeAppearance(data);
    await setDoc(ref(), { ...clean, updatedAt: serverTimestamp() }, { merge: true });
  },
};
