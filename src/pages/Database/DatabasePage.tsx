import React, { useRef, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import {
  BackupPreview,
  BackupService,
  ImportOptions,
  ImportReport,
  Progress,
  downloadBlob,
} from "../../services/BackupService";
import { isCloudinaryConfigured } from "../../cloudinary/cloudinaryConfig";

const CONFIRM_WORD = "IMPORTAR";

function ProgressBar({ p }: { p: Progress | null }) {
  if (!p) return null;
  const pct = p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0;
  return (
    <div className="mt-4">
      <div className="h-2 rounded-full bg-ink-600 overflow-hidden">
        <div className="h-full bg-diamond transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-mist-500 mt-2">{p.message}</p>
    </div>
  );
}

export default function DatabasePage() {
  const { isAdmin, user } = useAuth();

  // ---- exportar
  const [includeImages, setIncludeImages] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<Progress | null>(null);
  const [exportMsg, setExportMsg] = useState<{ ok: boolean; text: string; warnings: string[] } | null>(null);

  // ---- importar
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<ImportOptions["mode"]>("add");
  const [reupload, setReupload] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<Progress | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);

  if (!isAdmin || !user) {
    return <p className="text-mist-500">Somente administradores podem acessar o banco de dados.</p>;
  }

  async function handleExport() {
    if (!user) return;
    setExporting(true);
    setExportMsg(null);
    setExportProgress({ phase: "firestore", message: "Iniciando…", done: 0, total: 1 });
    try {
      const res = await BackupService.exportBackup({ includeImages, user }, setExportProgress);
      downloadBlob(res.blob, res.filename);
      const docs = Object.values(res.manifest.collections).reduce((a, b) => a + b, 0);
      setExportMsg({
        ok: true,
        text: `Backup gerado: ${res.filename} — ${docs} registro(s) e ${res.manifest.images.downloaded} imagem(ns).`,
        warnings: res.warnings,
      });
    } catch (err: any) {
      setExportMsg({ ok: false, text: err?.message || "Não foi possível gerar o backup.", warnings: [] });
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite escolher o mesmo arquivo de novo
    if (!file) return;
    setImportError(null);
    setReport(null);
    setPreview(null);
    setConfirmText("");
    setAnalyzing(true);
    try {
      const p = await BackupService.analyzeBackupFile(file);
      setPreview(p);
      setSelected(p.collections.filter((c) => c.known && c.name !== "users").map((c) => c.name));
      setReupload(false);
      setMode("add");
    } catch (err: any) {
      setImportError(err?.message || "Não foi possível ler este arquivo.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleImport() {
    if (!preview || !user) return;
    setImporting(true);
    setReport(null);
    setImportProgress({ phase: "firestore", message: "Iniciando…", done: 0, total: 1 });
    try {
      const r = await BackupService.importBackup(preview, { collections: selected, mode, reuploadImages: reupload }, user, setImportProgress);
      setReport(r);
      setPreview(null);
      setConfirmText("");
    } catch (err: any) {
      setImportError(err?.message || "A importação falhou.");
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  }

  function toggle(name: string) {
    setSelected((s) => (s.includes(name) ? s.filter((x) => x !== name) : [...s, name]));
  }

  const canImport = !!preview && selected.length > 0 && confirmText.trim().toUpperCase() === CONFIRM_WORD && !importing;
  const totalSelected = preview ? preview.collections.filter((c) => selected.includes(c.name)).reduce((n, c) => n + c.count, 0) : 0;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-3xl">Banco de dados</h1>
        <p className="text-sm text-mist-500 mt-1">
          Cópia de segurança de tudo: Firestore (cadastros, pedidos, financeiro, configurações…) e as fotos do Cloudinary.
          Acesso exclusivo do administrador.
        </p>
      </div>

      {/* ------------------------- EXPORTAR ------------------------- */}
      <section className="card p-5">
        <h2 className="font-display text-xl">Exportar</h2>
        <p className="text-sm text-mist-500 mt-1">
          Gera uma pasta <b>.zip</b> organizada: <code>firestore/</code> (um arquivo por coleção),{" "}
          <code>cloudinary/imagens/</code> (as fotos), <code>manifest.json</code> e um <code>LEIA-ME.txt</code>.
        </p>

        <label className="!normal-case !tracking-normal !text-sm !font-medium flex items-center gap-2 mt-4 cursor-pointer">
          <input
            type="checkbox"
            className="!w-4 !h-4 !p-0"
            checked={includeImages}
            onChange={(e) => setIncludeImages(e.target.checked)}
            disabled={exporting}
          />
          Incluir as imagens do Cloudinary (pode demorar e deixar o arquivo grande)
        </label>

        <div className="mt-4">
          <button className="btn-primary" onClick={handleExport} disabled={exporting}>
            {exporting ? "Gerando backup…" : "⬇ Exportar tudo (.zip)"}
          </button>
        </div>
        <ProgressBar p={exportProgress} />

        {exportMsg && (
          <div
            className={`mt-4 text-sm rounded-lg px-3 py-2 border ${
              exportMsg.ok ? "text-success bg-success/10 border-success/30" : "text-danger bg-danger/10 border-danger/30"
            }`}
          >
            {exportMsg.text}
            {exportMsg.warnings.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-warn">
                {exportMsg.warnings.slice(0, 8).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
                {exportMsg.warnings.length > 8 && <li>…e mais {exportMsg.warnings.length - 8} aviso(s) (veja o LEIA-ME.txt).</li>}
              </ul>
            )}
          </div>
        )}

        <p className="text-xs text-mist-700 mt-4">
          Não entram: senhas/contas de login (Firebase Authentication) e arquivos do Cloudinary que nenhum cadastro usa. O
          arquivo contém dados pessoais de clientes — guarde em local seguro.
        </p>
      </section>

      {/* ------------------------- IMPORTAR ------------------------- */}
      <section className="card p-5">
        <h2 className="font-display text-xl">Importar</h2>
        <p className="text-sm text-mist-500 mt-1">
          Escolha no seu dispositivo um backup <b>.zip</b> gerado por este sistema (ou um arquivo <b>.json</b> de uma
          coleção). Nada é gravado antes de você conferir e confirmar.
        </p>

        <input ref={fileRef} type="file" accept=".zip,.json,application/zip,application/json" className="hidden" onChange={handleFile} />
        <div className="mt-4">
          <button className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={analyzing || importing}>
            {analyzing ? "Lendo arquivo…" : "📂 Selecionar arquivo do dispositivo"}
          </button>
        </div>

        {importError && (
          <div className="mt-4 text-sm text-danger bg-danger/10 border border-danger/30 rounded-lg px-3 py-2">{importError}</div>
        )}

        {preview && (
          <div className="mt-5 space-y-5">
            <div className="text-sm">
              <p>
                <b>{preview.fileName}</b>
              </p>
              {preview.manifest?.exportedAt && (
                <p className="text-mist-500">
                  Gerado em {new Date(preview.manifest.exportedAt).toLocaleString("pt-BR")}
                  {preview.manifest.exportedBy ? ` por ${preview.manifest.exportedBy}` : ""}
                </p>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="table-shell">
                <thead>
                  <tr>
                    <th className="w-10"></th>
                    <th>Coleção</th>
                    <th className="text-right">Registros</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.collections.map((c) => (
                    <tr key={c.name}>
                      <td>
                        <input
                          type="checkbox"
                          className="!w-4 !h-4 !p-0"
                          checked={selected.includes(c.name)}
                          disabled={!c.known || importing}
                          onChange={() => toggle(c.name)}
                        />
                      </td>
                      <td>
                        {c.label}
                        {!c.known && <span className="text-xs text-warn ml-2">(desconhecida — será ignorada)</span>}
                        {c.name === "users" && <span className="text-xs text-mist-500 block">Só perfis; o login/senha fica no Firebase Authentication.</span>}
                      </td>
                      <td className="text-right">{c.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2 text-sm">
              <p className="font-semibold text-mist-300">Se o registro já existir no sistema:</p>
              <label className="!normal-case !tracking-normal !text-sm !font-medium flex items-start gap-2 cursor-pointer">
                <input type="radio" className="!w-4 !h-4 !p-0 mt-0.5" checked={mode === "add"} onChange={() => setMode("add")} />
                <span>
                  Manter o que já existe e adicionar só o que falta <span className="text-success">(mais seguro)</span>
                </span>
              </label>
              <label className="!normal-case !tracking-normal !text-sm !font-medium flex items-start gap-2 cursor-pointer">
                <input type="radio" className="!w-4 !h-4 !p-0 mt-0.5" checked={mode === "overwrite"} onChange={() => setMode("overwrite")} />
                <span>
                  Sobrescrever com os dados do backup <span className="text-danger">(substitui o conteúdo atual dos mesmos registros)</span>
                </span>
              </label>
            </div>

            {preview.imageCount > 0 && (
              <label className="!normal-case !tracking-normal !text-sm !font-medium flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="!w-4 !h-4 !p-0 mt-0.5"
                  checked={reupload}
                  disabled={!isCloudinaryConfigured()}
                  onChange={(e) => setReupload(e.target.checked)}
                />
                <span>
                  Reenviar as {preview.imageCount} imagem(ns) do backup para o Cloudinary e atualizar os endereços.
                  <span className="block text-xs text-mist-500 font-normal">
                    Deixe desmarcado se as fotos ainda estão no Cloudinary; marque ao restaurar numa conta nova.
                  </span>
                </span>
              </label>
            )}

            <div className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm space-y-2">
              <p>
                Serão processados <b>{totalSelected}</b> registro(s) de <b>{selected.length}</b> coleção(ões). Logs nunca são
                alterados (só entram os que faltam) e o seu próprio perfil de usuário é preservado.
              </p>
              <p>
                Para continuar, digite <b>{CONFIRM_WORD}</b>:
              </p>
              <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder={CONFIRM_WORD} disabled={importing} />
            </div>

            <div className="flex gap-2">
              <button className={mode === "overwrite" ? "btn-danger" : "btn-primary"} disabled={!canImport} onClick={handleImport}>
                {importing ? "Importando…" : "Importar agora"}
              </button>
              <button className="btn-ghost" disabled={importing} onClick={() => setPreview(null)}>
                Cancelar
              </button>
            </div>
            <ProgressBar p={importProgress} />
          </div>
        )}

        {report && (
          <div className="mt-5 space-y-3">
            <div className="text-sm text-success bg-success/10 border border-success/30 rounded-lg px-3 py-2">Importação concluída.</div>
            <div className="overflow-x-auto">
              <table className="table-shell">
                <thead>
                  <tr>
                    <th>Coleção</th>
                    <th className="text-right">Gravados</th>
                    <th className="text-right">Já existiam / ignorados</th>
                    <th className="text-right">Falhas</th>
                  </tr>
                </thead>
                <tbody>
                  {report.collections.map((c) => (
                    <tr key={c.name}>
                      <td>{c.label}</td>
                      <td className="text-right">{c.written}</td>
                      <td className="text-right">{c.skipped}</td>
                      <td className={`text-right ${c.failed ? "text-danger font-semibold" : ""}`}>{c.failed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(report.images.uploaded > 0 || report.images.failed > 0) && (
              <p className="text-sm text-mist-500">
                Imagens reenviadas: {report.images.uploaded} · com falha: {report.images.failed}
              </p>
            )}
            {report.errors.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-danger">
                {report.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
