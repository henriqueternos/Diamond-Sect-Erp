import React from "react";
import { Icon, IconName } from "./Icon";

export type Tone = "neutral" | "success" | "warn" | "danger" | "steel" | "champagne";

// Cada tom aponta para uma variável de cor do tema (muda sozinha no escuro).
const TONE: Record<Tone, { cssVar: string; text: string; chip: string }> = {
  neutral: { cssVar: "--c-silver", text: "text-mist-100", chip: "bg-ink-700 text-mist-500" },
  success: { cssVar: "--c-success", text: "text-success", chip: "bg-success/15 text-success" },
  warn: { cssVar: "--c-warn", text: "text-warn", chip: "bg-warn/15 text-warn" },
  danger: { cssVar: "--c-danger", text: "text-danger", chip: "bg-danger/15 text-danger" },
  steel: { cssVar: "--c-steel", text: "text-steel", chip: "bg-steel/15 text-steel" },
  champagne: { cssVar: "--c-champagne", text: "text-champagne", chip: "bg-champagne/15 text-champagne" },
};

interface Props {
  label: string;
  value: React.ReactNode;
  tone?: Tone;
  icon?: IconName;
  /** Linha pequena abaixo do valor (ex.: "pedidos do período"). */
  hint?: string;
  size?: "md" | "lg";
  onClick?: () => void;
  className?: string;
}

/** Cartão de indicador: rótulo, valor grande colorido pelo "tom" e ícone opcional. */
export function StatCard({ label, value, tone = "neutral", icon, hint, size = "md", onClick, className = "" }: Props) {
  const t = TONE[tone];
  const clickable = Boolean(onClick);

  return (
    <div
      className={`card stat-card p-4 sm:p-5 ${clickable ? "cursor-pointer" : ""} ${className}`}
      style={{ "--tone": `var(${t.cssVar})` } as React.CSSProperties}
      {...(clickable
        ? {
            role: "button",
            tabIndex: 0,
            onClick,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick?.();
              }
            },
          }
        : {})}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider font-bold text-mist-500">{label}</p>
          <p className={`font-display break-words mt-1.5 ${size === "lg" ? "text-2xl sm:text-[1.7rem]" : "text-xl sm:text-2xl"} ${t.text}`}>
            {value}
          </p>
          {hint && <p className="text-[11px] text-mist-500 mt-1">{hint}</p>}
        </div>
        {icon && (
          <span className={`icon-chip !w-9 !h-9 ${t.chip}`}>
            <Icon name={icon} size={18} />
          </span>
        )}
      </div>
    </div>
  );
}
