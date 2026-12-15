import React, { useEffect, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useAppearance } from "../../contexts/AppearanceContext";
import { useTheme } from "../../contexts/ThemeContext";
import { AppearanceService, ThemeDefault } from "../../services/AppearanceService";
import { LogService } from "../../services/LogService";
import { ACCENT_CHOICES, applyAccent } from "../../utils/accent";
import { Icon } from "../../components/Icon";
import { ImageUpload } from "../../components/ImageUpload";

/** Aba "Aparência": o administrador define nome, logo, cor de destaque e tema padrão. */
export default function AppearanceTab() {
  const { user } = useAuth();
  const saved = useAppearance();
  const { theme } = useTheme();
  const [name, setName] = useState(saved.panelName);
  const [accent, setAccent] = useState(saved.accent);
  const [logoUrl, setLogoUrl] = useState(saved.logoUrl);
  const [themeDefault, setThemeDefault] = useState<ThemeDefault>(saved.themeDefault);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Se sair da aba sem salvar, a prévia de cor volta para a cor salva.
  useEffect(() => {
    return () => applyAccent(saved.accent);
  }, [saved.accent]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await AppearanceService.save({ panelName: name, logoUrl, accent, themeDefault });
      if (user) {
        await LogService.record({
          userId: user.id,
          userName: user.name,
          action: "Aparência do sistema alterada",
          module: "settings",
          details: `Cor: ${accent || "padrão"} · Tema padrão: ${themeDefault}`,
        }).catch(() => {});
      }
      setMsg({ type: "ok", text: "Aparência atualizada." });
    } catch (err: unknown) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Não foi possível salvar." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="card p-5 space-y-5">
      <div>
        <label>Nome da empresa no menu</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="Deixe em branco para usar a marca padrão"
        />
        <p className="text-[11px] text-mist-500 mt-1">Aparece no menu lateral e na aba do navegador.</p>
      </div>

      <div>
        <label>Logo da empresa</label>
        <ImageUpload value={logoUrl} onChange={setLogoUrl} folder="logos" maxKB={120} />
        <p className="text-[11px] text-mist-500 mt-1">
          Aparece no menu ao lado do nome. Prefira imagem quadrada ou PNG com fundo transparente.
        </p>
        {logoUrl && (
          <button type="button" className="btn-ghost !py-1 text-xs mt-1" onClick={() => setLogoUrl("")}>
            Remover logo
          </button>
        )}
      </div>

      <div>
        <label>Cor de destaque</label>
        <div className="flex flex-wrap gap-2">
          {ACCENT_CHOICES.map((c) => {
            const selected = accent.toLowerCase() === c.hex.toLowerCase();
            return (
              <button
                key={c.id}
                type="button"
                title={c.label}
                aria-label={c.label}
                aria-pressed={selected}
                onClick={() => {
                  setAccent(c.hex);
                  applyAccent(c.hex); // prévia na hora
                }}
                className={`h-9 w-9 rounded-full ring-offset-2 ring-offset-ink-800 transition-shadow flex items-center justify-center text-white ${
                  selected ? "ring-2 ring-mist-100" : "ring-1 ring-ink-500 hover:ring-mist-500"
                }`}
                style={{ backgroundColor: c.hex }}
              >
                {selected && <Icon name="check" size={16} />}
              </button>
            );
          })}
          <label
            className="relative !mb-0 flex h-9 w-9 cursor-pointer items-center justify-center overflow-hidden rounded-full ring-1 ring-ink-500 hover:ring-mist-500"
            title="Escolher outra cor"
            aria-label="Escolher outra cor"
          >
            <span
              className="absolute inset-0"
              style={{ background: "conic-gradient(#e11d48, #f59e0b, #22c55e, #0ea5e9, #7c3aed, #e11d48)" }}
            />
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(accent) ? accent : "#2f6fa3"}
              onChange={(e) => {
                setAccent(e.target.value);
                applyAccent(e.target.value);
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          <button
            type="button"
            className="btn-ghost !py-1 text-xs"
            onClick={() => {
              setAccent("");
              applyAccent(null);
            }}
          >
            Padrão
          </button>
        </div>
        <p className="text-[11px] text-mist-500 mt-1">
          Use as cores prontas ou a roda de cores. Vale para menu, botões, foco e destaques. No tema escuro a cor é
          clareada automaticamente para manter a leitura.
        </p>
      </div>

      <div>
        <label>Tema padrão</label>
        <div className="flex flex-wrap gap-2">
          {([
            ["auto", "Automático"],
            ["light", "Claro"],
            ["dark", "Escuro"],
          ] as [ThemeDefault, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={themeDefault === id}
              className={themeDefault === id ? "btn-primary !py-1.5 text-xs" : "btn-secondary !py-1.5 text-xs"}
              onClick={() => setThemeDefault(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-mist-500 mt-1">
          É o tema com que o sistema abre para quem ainda não escolheu o seu. Cada pessoa continua podendo trocar
          pelo botão de tema no topo (agora: {theme === "dark" ? "escuro" : "claro"}).
        </p>
      </div>

      <div>
        <label>Prévia do menu</label>
        <div className="flex items-center gap-3 rounded-xl bg-ink-900 px-4 py-3 max-w-xs border border-ink-600">
          {logoUrl ? (
            <img src={logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-0.5" />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-steel text-sm font-extrabold text-white">
              {(name || "?").trim().charAt(0).toUpperCase()}
            </span>
          )}
          <span className="truncate text-sm font-bold text-mist-100">{name || "Marca padrão"}</span>
        </div>
      </div>

      {msg && (
        <div
          className={`text-sm rounded-lg px-3 py-2 border ${
            msg.type === "ok" ? "text-success bg-success/10 border-success/30" : "text-danger bg-danger/10 border-danger/30"
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="flex justify-end">
        <button className="btn-primary" disabled={saving}>
          {saving ? "Salvando..." : "Salvar aparência"}
        </button>
      </div>
    </form>
  );
}
