import React, { useEffect, useMemo, useRef, useState } from "react";
import { Client } from "../types";
import { searchKey } from "../utils/text";

const MAX_RESULTS = 8;

/** Só os dígitos de um texto (para achar CPF/telefone mesmo sem digitar pontos e traços). */
function digitsOnly(value: unknown) {
  return String(value ?? "").replace(/\D/g, "");
}

/**
 * Filtra e ordena os clientes enquanto a pessoa digita.
 * - Cada palavra digitada precisa aparecer em algum lugar (nome, CPF, telefone...),
 *   então "maria silva" acha "MARIA SOUZA SILVA".
 * - Quem começa com o que foi digitado aparece primeiro.
 */
function filterClients(clients: Client[], term: string): Client[] {
  const tokens = searchKey(term).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const scored: { client: Client; score: number }[] = [];
  for (const c of clients) {
    const name = searchKey(c.fullName);
    const others = [c.cpf, c.phone, c.whatsapp, c.email, c.city].map(searchKey).join(" ");
    const numbers = [digitsOnly(c.cpf), digitsOnly(c.phone), digitsOnly(c.whatsapp)].join(" ");

    const matchesAll = tokens.every((t) => {
      if (name.includes(t) || others.includes(t)) return true;
      const d = digitsOnly(t);
      return d.length >= 3 && d === t && numbers.includes(d);
    });
    if (!matchesAll) continue;

    let score = 2;
    if (name.startsWith(tokens[0])) score = 0;
    else if (name.split(" ").some((w) => w.startsWith(tokens[0]))) score = 1;
    scored.push({ client: c, score });
  }

  return scored
    .sort((a, b) => a.score - b.score || a.client.fullName.localeCompare(b.client.fullName, "pt-BR"))
    .map((s) => s.client);
}

/**
 * Campo de busca de cliente por digitação (em vez de uma lista gigante).
 * `value` é o id do cliente escolhido ("" = nenhum) e `onChange` recebe o novo id.
 */
export function ClientPicker({
  clients,
  value,
  onChange,
  placeholder = "Digite o nome, CPF ou telefone...",
}: {
  clients: Client[];
  value: string;
  onChange: (clientId: string) => void;
  placeholder?: string;
}) {
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = clients.find((c) => c.id === value);
  const matches = useMemo(() => filterClients(clients, term), [clients, term]);
  const shown = matches.slice(0, MAX_RESULTS);
  const hasTerm = term.trim().length > 0;

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  // Mantém o item destacado (teclado) visível dentro da lista.
  useEffect(() => {
    const el = listRef.current?.children[active] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function choose(c: Client) {
    onChange(c.id);
    setTerm("");
    setOpen(false);
  }

  function clear() {
    onChange("");
    setTerm("");
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, shown.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      // Enter dentro do formulário salvaria o evento; aqui ele só escolhe o cliente.
      if (open && hasTerm) {
        e.preventDefault();
        if (shown[active]) choose(shown[active]);
      }
    } else if (e.key === "Escape") {
      if (open) {
        // Fecha só a lista (não deixa o Esc subir e fechar outra coisa).
        e.stopPropagation();
        setOpen(false);
      }
    }
  }

  // Cliente já escolhido: mostra um "chip" com botão para trocar/remover.
  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 bg-ink-700 border border-ink-500 rounded-lg px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm text-mist-100 truncate">{selected.fullName}</p>
          <p className="text-[11px] text-mist-500 truncate">
            {[selected.cpf, selected.phone].filter(Boolean).join(" · ")}
          </p>
        </div>
        <button type="button" className="btn-ghost !px-2 !py-1 text-xs shrink-0" onClick={clear}>
          Trocar
        </button>
      </div>
    );
  }

  return (
    <div ref={boxRef} className="relative">
      <input
        type="text"
        role="combobox"
        aria-expanded={open && hasTerm}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={placeholder}
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />

      {open && hasTerm && (
        <div className="absolute top-full mt-1 left-0 right-0 card p-1 z-40 shadow-xl">
          {shown.length === 0 ? (
            <p className="text-xs text-mist-500 px-2 py-2">Nenhum cliente encontrado para "{term.trim()}".</p>
          ) : (
            <>
              <ul ref={listRef} role="listbox" className="max-h-60 overflow-y-auto">
                {shown.map((c, i) => (
                  <li key={c.id} role="option" aria-selected={i === active}>
                    <button
                      type="button"
                      className={`w-full text-left px-2 py-1.5 rounded-lg text-sm ${
                        i === active ? "bg-ink-700" : "hover:bg-ink-700"
                      }`}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => choose(c)}
                    >
                      <span className="block truncate">{c.fullName}</span>
                      <span className="block text-[11px] text-mist-500 truncate">
                        {[c.cpf, c.phone].filter(Boolean).join(" · ")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {matches.length > shown.length && (
                <p className="text-[11px] text-mist-500 px-2 py-1.5 border-t border-ink-600/70">
                  +{matches.length - shown.length} resultado(s). Continue digitando para filtrar.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
