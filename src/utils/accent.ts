/** Cores de destaque que o administrador pode escolher para o sistema. */
export const ACCENT_CHOICES: { id: string; label: string; hex: string }[] = [
  { id: "azul", label: "Azul-aço", hex: "#2f6fa3" },
  { id: "esmeralda", label: "Esmeralda", hex: "#1f8a62" },
  { id: "violeta", label: "Violeta", hex: "#6d52c4" },
  { id: "grena", label: "Grená", hex: "#b2405a" },
  { id: "ambar", label: "Âmbar", hex: "#b4741a" },
  { id: "grafite", label: "Grafite", hex: "#4a515d" },
];

export function isValidHex(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim());
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as [number, number, number];
}

/** Cor atualmente aplicada (guardada para reaplicar quando o tema claro/escuro muda). */
let currentAccent: string | null = null;

/**
 * Aplica a cor de destaque nas variáveis "steel" (menu ativo, foco, links e
 * selos). No tema escuro a cor é clareada para manter o contraste.
 * Sem cor = visual padrão do sistema.
 */
export function applyAccent(hex?: string | null) {
  currentAccent = hex && isValidHex(hex) ? hex.trim() : null;
  const root = document.documentElement;
  const props = ["--c-steel", "--c-steel-soft", "--c-steel-dim"];
  const rgb = currentAccent ? hexToRgb(currentAccent) : null;
  if (!rgb) {
    props.forEach((p) => root.style.removeProperty(p));
    return;
  }
  const dark = root.classList.contains("dark");
  const base = dark ? mix(rgb, [255, 255, 255], 0.35) : rgb;
  const soft = mix(base, [255, 255, 255], 0.28);
  const dim = dark ? mix(rgb, [14, 17, 23], 0.62) : mix(rgb, [255, 255, 255], 0.78);
  root.style.setProperty("--c-steel", base.join(" "));
  root.style.setProperty("--c-steel-soft", soft.join(" "));
  root.style.setProperty("--c-steel-dim", dim.join(" "));
}

/** Reaplica a cor atual (chamado quando o tema claro/escuro muda). */
export function reapplyAccent() {
  applyAccent(currentAccent);
}
