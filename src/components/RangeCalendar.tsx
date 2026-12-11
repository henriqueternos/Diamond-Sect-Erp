import React, { useState } from "react";
import { toYMD, todayYMD } from "../utils/dates";

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

interface Props {
  start: string;
  end: string;
  /** Quantos pedidos caem em cada dia (AAAA-MM-DD → quantidade). Dias com pedido ganham um número. */
  counts?: Map<string, number>;
  onChange: (start: string, end: string) => void;
}

/** Calendário de mês para escolher um período: 1º clique = dia inicial, 2º clique = dia final. */
export function RangeCalendar({ start, end, counts, onChange }: Props) {
  const [cursor, setCursor] = useState(() => {
    const d = start ? new Date(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, 1) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [anchor, setAnchor] = useState<string | null>(null);
  const today = todayYMD();

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < first.getDay(); i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(toYMD(new Date(cursor.getFullYear(), cursor.getMonth(), d)));

  function pick(day: string) {
    if (anchor === null) {
      setAnchor(day);
      onChange(day, day);
    } else {
      const [a, b] = day < anchor ? [day, anchor] : [anchor, day];
      setAnchor(null);
      onChange(a, b);
    }
  }

  function move(delta: number) {
    setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));
  }

  return (
    <div className="w-full max-w-sm select-none">
      <div className="flex items-center justify-between mb-2">
        <button type="button" className="btn-ghost !px-3 !py-1" onClick={() => move(-1)} aria-label="Mês anterior">
          ‹
        </button>
        <div className="font-display text-mist-100">
          {MONTHS[cursor.getMonth()]} {cursor.getFullYear()}
        </div>
        <button type="button" className="btn-ghost !px-3 !py-1" onClick={() => move(1)} aria-label="Próximo mês">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] uppercase tracking-wider text-mist-500 mb-1">
        {WEEKDAYS.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          if (!day) return <div key={`e${i}`} />;
          const isEdge = day === start || day === end;
          const inRange = start && end && day > start && day < end;
          const n = counts?.get(day) || 0;
          const cls = isEdge
            ? "bg-diamond text-on-diamond border-diamond"
            : inRange
            ? "bg-diamond/15 text-mist-100 border-transparent"
            : "bg-ink-800 text-mist-100 border-ink-600 hover:border-silver";
          return (
            <button
              type="button"
              key={day}
              onClick={() => pick(day)}
              className={`relative h-11 rounded-lg border text-sm transition-colors ${cls} ${day === today && !isEdge ? "ring-1 ring-silver" : ""}`}
              title={n > 0 ? `${n} pedido(s)` : undefined}
            >
              {Number(day.slice(8, 10))}
              {n > 0 && (
                <span
                  className={`absolute bottom-0.5 right-1 text-[10px] font-bold leading-none ${isEdge ? "text-on-diamond" : "text-diamond"}`}
                >
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-mist-500 mt-2">
        {anchor ? "Agora clique no último dia do período." : "Clique no primeiro e depois no último dia. O número mostra quantos pedidos há no dia."}
      </p>
    </div>
  );
}
