import React from "react";
import { useTheme } from "../contexts/ThemeContext";
import { Icon } from "./Icon";

/** Interruptor claro/escuro. A bolinha desliza e o ícone troca de sol para lua. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? "Mudar para o modo claro" : "Mudar para o modo escuro";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={label}
      title={label}
      onClick={toggleTheme}
      className={`relative h-8 w-[58px] shrink-0 rounded-full border border-ink-500 bg-ink-700 transition-colors hover:border-silver ${className}`}
    >
      {/* ícones fixos no fundo da pílula */}
      <span className="absolute inset-y-0 left-2 flex items-center text-warn">
        <Icon name="sun" size={14} />
      </span>
      <span className="absolute inset-y-0 right-2 flex items-center text-steel-soft">
        <Icon name="moon" size={14} />
      </span>
      {/* bolinha que desliza */}
      <span
        className={`absolute top-0.5 left-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink-800 text-mist-100 shadow-card ring-1 ring-ink-600 transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${
          isDark ? "translate-x-[26px]" : "translate-x-0"
        }`}
      >
        <Icon name={isDark ? "moon" : "sun"} size={13} className={isDark ? "text-steel-soft" : "text-warn"} />
      </span>
    </button>
  );
}
