import React from "react";
import { useTheme } from "../contexts/ThemeContext";
import { PaymentMethod } from "../types";
import { Icon } from "./Icon";

/** Valor em reais completo: R$ 1.234,56 */
export function moneyBR(v: number) {
  return (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const compactFmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});
/** Valor curto para eixos e centros de gráfico: R$ 1,2 mil */
export function moneyCompact(v: number) {
  return compactFmt.format(v || 0);
}

export function pct(part: number, total: number) {
  if (!total) return "0%";
  const p = (part / total) * 100;
  return `${p >= 10 || p === 0 ? Math.round(p) : p.toFixed(1).replace(".", ",")}%`;
}

/** Cores dos gráficos (o Recharts desenha em SVG, então precisa de valores
 * reais e não de classes do Tailwind). Uma paleta para cada tema. */
export interface ChartTheme {
  grid: string;
  axis: string;
  cursor: string;
  surface: string;
  barTop: string;
  barBottom: string;
  highlight: string;
  avgLine: string;
  methods: Record<PaymentMethod, string>;
}

const LIGHT: ChartTheme = {
  grid: "#E3E6EE",
  axis: "#7B8294",
  cursor: "rgba(47,111,163,0.09)",
  surface: "#FFFFFF",
  barTop: "#5B9BD1",
  barBottom: "#2F6FA3",
  highlight: "#C3821A",
  avgLine: "#8C929C",
  methods: {
    pix: "#1F9E8F",
    dinheiro: "#1E9A5A",
    credito: "#2F6FA3",
    debito: "#7C6BC4",
    credito_cliente: "#C3821A",
  },
};

const DARK: ChartTheme = {
  grid: "#2A2F3C",
  axis: "#959DAE",
  cursor: "rgba(96,165,224,0.12)",
  surface: "#14171F",
  barTop: "#8CC4F2",
  barBottom: "#4A90CF",
  highlight: "#E8A33A",
  avgLine: "#7C8498",
  methods: {
    pix: "#3CC4B2",
    dinheiro: "#3EC986",
    credito: "#60A5E0",
    debito: "#A494E8",
    credito_cliente: "#E8A33A",
  },
};

export function useChartTheme(): ChartTheme {
  const { isDark } = useTheme();
  return isDark ? DARK : LIGHT;
}

/** Moldura padrão dos gráficos: título, explicação do que o gráfico mostra e conteúdo. */
export function ChartCard({
  title,
  subtitle,
  right,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="font-display text-lg text-mist-100">{title}</h2>
          {subtitle && <p className="text-xs text-mist-500 mt-0.5">{subtitle}</p>}
        </div>
        {right}
      </header>
      {children}
    </section>
  );
}

/** Pequeno resumo numérico acima de um gráfico (ex.: Total · Média · Melhor dia). */
export function MiniStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-ink-700/70 border border-ink-600 px-3 py-2 min-w-[7.5rem]">
      <p className="text-[10px] uppercase tracking-wider font-bold text-mist-500">{label}</p>
      <p className="font-display text-base text-mist-100 leading-tight mt-0.5">{value}</p>
      {sub && <p className="text-[11px] text-mist-500 leading-tight">{sub}</p>}
    </div>
  );
}

/** Mensagem amigável quando não há dados no período. */
export function ChartEmpty({ text, height = 220 }: { text: string; height?: number }) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ink-500 text-mist-500 text-sm text-center px-4"
      style={{ height }}
    >
      <Icon name="inbox" size={26} className="text-mist-700" />
      {text}
    </div>
  );
}

/** Balãozinho padrão que aparece ao passar o mouse no gráfico. */
export function TooltipBox({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-ink-600 bg-ink-800 px-3 py-2 shadow-pop text-xs min-w-[9rem]">
      {title && <p className="font-bold text-mist-100 mb-1 first-letter:uppercase">{title}</p>}
      {children}
    </div>
  );
}
