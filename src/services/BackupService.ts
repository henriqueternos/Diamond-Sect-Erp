import { collection, doc, getDoc, getDocs, setDoc, Timestamp, writeBatch } from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";
import { CLOUDINARY_CLOUD_NAME, isCloudinaryConfigured } from "../cloudinary/cloudinaryConfig";
import { CloudinaryService } from "./CloudinaryService";
import { LogService } from "./LogService";
import { AppUser } from "../types";
import { ZipEntry, ZipFileInfo, bytesToText, createZip, openZip, textToBytes } from "../utils/zip";
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  BackupCollectionFile,
  BackupDoc,
  BackupImageEntry,
  BackupManifest,
  FIRESTORE_COLLECTIONS,
  backupFolderName,
  buildReadme,
  collectImageUrls,
  deserializeValue,
  replaceStrings,
  serializeValue,
  uniquePaths,
} from "../utils/backupFormat";

export interface Progress {
  phase: string;
  message: string;
  done: number;
  total: number;
}
type OnProgress = (p: Progress) => void;

async function runPool<T>(items: T[], limit: number, fn: (item: T, index: number) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i], i);
    }
  });
  await Promise.all(workers);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const labelOf = (name: string) => FIRESTORE_COLLECTIONS.find((c) => c.name === name)?.label || name;
const isKnown = (name: string) => FIRESTORE_COLLECTIONS.some((c) => c.name === name);

/* ================================================================== */
/* EXPORTAR                                                            */
/* ================================================================== */

export interface ExportResult {
  blob: Blob;
  filename: string;
  manifest: BackupManifest;
  warnings: string[];
}

async function exportBackup(
  opts: { includeImages: boolean; user: AppUser },
  onProgress: OnProgress
): Promise<ExportResult> {
  const now = new Date();
  const folder = backupFolderName(now);
  const warnings: string[] = [];
  const entries: ZipEntry[] = [];
  const counts: Record<string, number> = {};
  const allDocs: BackupDoc[] = [];

  // 1) Firestore
  const total = FIRESTORE_COLLECTIONS.length;
  for (let i = 0; i < total; i++) {
    const c = FIRESTORE_COLLECTIONS[i];
    onProgress({ phase: "firestore", message: `Lendo ${c.label}…`, done: i, total });
    try {
      const snap = await getDocs(collection(db, c.name));
      const documents: BackupDoc[] = snap.docs.map((d) => ({ id: d.id, data: serializeValue(d.data()) }));
      const file: BackupCollectionFile = {
        collection: c.name,
        exportedAt: now.toISOString(),
        count: documents.length,
        documents,
      };
      counts[c.name] = documents.length;
      allDocs.push(...documents);
      entries.push({ path: `${folder}/firestore/${c.name}.json`, data: textToBytes(JSON.stringify(file, null, 2)) });
    } catch (err: any) {
      warnings.push(`Não foi possível ler "${c.name}": ${err?.message || err}`);
    }
  }
  onProgress({ phase: "firestore", message: "Banco de dados lido.", done: total, total });

  // 2) Cloudinary (imagens usadas pelos cadastros)
  const imageList: BackupImageEntry[] = [];
  let found = 0;
  let downloaded = 0;
  if (opts.includeImages) {
    const urls = [...collectImageUrls(allDocs.map((d) => d.data), CLOUDINARY_CLOUD_NAME)];
    found = urls.length;
    const paths = uniquePaths(urls);
    let done = 0;
    onProgress({ phase: "cloudinary", message: `Baixando ${found} imagem(ns)…`, done, total: found });
    await runPool(urls, 4, async (url) => {
      const rel = paths.get(url)!;
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = new Uint8Array(await res.arrayBuffer());
        entries.push({ path: `${folder}/cloudinary/imagens/${rel}`, data });
        imageList.push({ url, file: `imagens/${rel}` });
        downloaded++;
      } catch (err: any) {
        imageList.push({ url, file: null, error: String(err?.message || err) });
        warnings.push(`Imagem não baixada (${rel}): ${err?.message || err}`);
      }
      done++;
      onProgress({ phase: "cloudinary", message: `Baixando imagens… (${done}/${found})`, done, total: found });
    });
  }
  imageList.sort((a, b) => a.url.localeCompare(b.url));
  entries.push({
    path: `${folder}/cloudinary/imagens.json`,
    data: textToBytes(JSON.stringify({ cloudName: CLOUDINARY_CLOUD_NAME, images: imageList }, null, 2)),
  });

  // 3) Manifesto + LEIA-ME
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    exportedBy: opts.user.name,
    firebaseProjectId: String((db.app.options as any).projectId || ""),
    cloudinaryCloudName: CLOUDINARY_CLOUD_NAME,
    collections: counts,
    images: { found, downloaded, failed: found - downloaded },
  };
  const readme = buildReadme(manifest) + (warnings.length ? `\nAVISOS\n------\n${warnings.map((w) => `- ${w}`).join("\n")}\n` : "");
  entries.unshift(
    { path: `${folder}/LEIA-ME.txt`, data: textToBytes(readme) },
    { path: `${folder}/manifest.json`, data: textToBytes(JSON.stringify({ ...manifest, warnings }, null, 2)) }
  );

  onProgress({ phase: "zip", message: "Gerando o arquivo ZIP…", done: 0, total: 1 });
  const blob = await createZip(entries, now);
  onProgress({ phase: "zip", message: "Pronto.", done: 1, total: 1 });

  await LogService.record({
    userId: opts.user.id,
    userName: opts.user.name,
    action: "backup_exportado",
    module: "settings",
    details: `Backup exportado: ${allDocs.length} registro(s), ${downloaded}/${found} imagem(ns)`,
  });

  return { blob, filename: `${folder}.zip`, manifest, warnings };
}

/* ================================================================== */
/* IMPORTAR                                                            */
/* ================================================================== */

export interface BackupPreview {
  fileName: string;
  manifest: Partial<BackupManifest> | null;
  collections: { name: string; label: string; count: number; known: boolean }[];
  imageCount: number;
  /** interno */
  files: Map<string, BackupCollectionFile>;
  images: Map<string, ZipFileInfo>; // endereço original -> arquivo dentro do ZIP
}

export interface ImportOptions {
  collections: string[];
  mode: "add" | "overwrite";
  reuploadImages: boolean;
}

export interface ImportReport {
  collections: { name: string; label: string; written: number; skipped: number; failed: number }[];
  images: { uploaded: number; failed: number };
  errors: string[];
}

function parseCollectionFile(text: string, fallbackName?: string): BackupCollectionFile {
  const raw = JSON.parse(text);
  const name = String(raw?.collection || fallbackName || "");
  if (!name || !Array.isArray(raw?.documents)) throw new Error("Arquivo .json não está no formato de backup do sistema.");
  const documents: BackupDoc[] = [];
  for (const d of raw.documents) {
    if (d && typeof d.id === "string" && d.id && !d.id.includes("/") && d.data && typeof d.data === "object") {
      documents.push({ id: d.id, data: d.data });
    }
  }
  return { collection: name, exportedAt: String(raw.exportedAt || ""), count: documents.length, documents };
}

async function analyzeBackupFile(file: File): Promise<BackupPreview> {
  const files = new Map<string, BackupCollectionFile>();
  const images = new Map<string, ZipFileInfo>();
  let manifest: Partial<BackupManifest> | null = null;

  if (/\.json$/i.test(file.name)) {
    const parsed = parseCollectionFile(await file.text(), file.name.replace(/\.json$/i, ""));
    files.set(parsed.collection, parsed);
  } else {
    const zip = await openZip(file);
    const byPath = new Map(zip.map((z) => [z.path, z]));
    for (const z of zip) {
      const m = z.path.match(/(?:^|\/)firestore\/([^/]+)\.json$/);
      if (m) files.set(m[1], parseCollectionFile(bytesToText(await z.read()), m[1]));
      else if (/(?:^|\/)manifest\.json$/.test(z.path) && !manifest) {
        try {
          const parsedManifest = JSON.parse(bytesToText(await z.read()));
          if (parsedManifest?.format === BACKUP_FORMAT) manifest = parsedManifest;
        } catch {
          /* ignora */
        }
      }
    }
    const listFile = zip.find((z) => /(?:^|\/)cloudinary\/imagens\.json$/.test(z.path));
    if (listFile) {
      try {
        const list = JSON.parse(bytesToText(await listFile.read()));
        const base = listFile.path.replace(/imagens\.json$/, "");
        for (const it of list.images || []) {
          if (it?.url && it?.file) {
            const f = byPath.get(base + it.file);
            if (f) images.set(it.url, f);
          }
        }
      } catch {
        /* ignora */
      }
    }
    if (files.size === 0) throw new Error("Nenhum dado do banco de dados (pasta firestore/) foi encontrado neste arquivo.");
  }

  const known = FIRESTORE_COLLECTIONS.map((c) => c.name);
  const collections = [...files.entries()]
    .map(([name, f]) => ({ name, label: labelOf(name), count: f.documents.length, known: isKnown(name) }))
    .sort((a, b) => (known.indexOf(a.name) + 999 * +!isKnown(a.name)) - (known.indexOf(b.name) + 999 * +!isKnown(b.name)));

  return { fileName: file.name, manifest, collections, imageCount: images.size, files, images };
}

function mimeFromName(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  const map: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", heic: "image/heic" };
  return map[ext] || "image/jpeg";
}

async function importBackup(
  preview: BackupPreview,
  opts: ImportOptions,
  user: AppUser,
  onProgress: OnProgress
): Promise<ImportReport> {
  const report: ImportReport = { collections: [], images: { uploaded: 0, failed: 0 }, errors: [] };
  const selected = preview.collections.filter((c) => c.known && opts.collections.includes(c.name));
  const hooks = {
    makeTimestamp: (s: number, n: number) => new Timestamp(s, n),
    // Referências vindas do backup só valem se apontarem para coleções do
    // próprio sistema (um arquivo adulterado não consegue apontar para outro lugar).
    makeRef: (p: string) => {
      const col = String(p).split("/")[0];
      return FIRESTORE_COLLECTIONS.some((c) => c.name === col) ? doc(db, p) : null;
    },
  };

  // 1) Reenvio das fotos ao Cloudinary (opcional) -> troca os endereços
  const urlMap = new Map<string, string>();
  if (opts.reuploadImages && preview.images.size > 0) {
    if (!isCloudinaryConfigured()) {
      report.errors.push("Cloudinary não configurado: as imagens não foram reenviadas.");
    } else {
      const cloud = String(preview.manifest?.cloudinaryCloudName || CLOUDINARY_CLOUD_NAME);
      const used = new Set<string>();
      selected.forEach((c) => preview.files.get(c.name)!.documents.forEach((d) => collectImageUrls(d.data, cloud, used)));
      const urls = [...used].filter((u) => preview.images.has(u));
      let done = 0;
      onProgress({ phase: "cloudinary", message: `Reenviando ${urls.length} imagem(ns)…`, done, total: urls.length });
      await runPool(urls, 3, async (url) => {
        const zf = preview.images.get(url)!;
        try {
          const bytes = await zf.read();
          const name = zf.path.split("/").pop() || "imagem.jpg";
          const folderPath = zf.path.split("cloudinary/imagens/")[1]?.split("/").slice(0, -1).join("/") || undefined;
          const f = new File([bytes as any], name, { type: mimeFromName(name) });
          urlMap.set(url, await CloudinaryService.uploadImage(f, folderPath));
          report.images.uploaded++;
        } catch (err: any) {
          report.images.failed++;
          report.errors.push(`Imagem ${zf.path}: ${err?.message || err}`);
        }
        done++;
        onProgress({ phase: "cloudinary", message: `Reenviando imagens… (${done}/${urls.length})`, done, total: urls.length });
      });
    }
  }

  // 2) Firestore
  for (let i = 0; i < selected.length; i++) {
    const c = selected[i];
    onProgress({ phase: "firestore", message: `Restaurando ${c.label}…`, done: i, total: selected.length });
    const line = { name: c.name, label: c.label, written: 0, skipped: 0, failed: 0 };
    report.collections.push(line);

    // Logs não podem ser alterados (regra de auditoria): só entram os que faltam.
    const addOnly = opts.mode === "add" || c.name === "logs";
    let existing = new Set<string>();
    if (addOnly) {
      try {
        existing = new Set((await getDocs(collection(db, c.name))).docs.map((d) => d.id));
      } catch (err: any) {
        report.errors.push(`Não foi possível conferir "${c.name}": ${err?.message || err}`);
        line.failed = preview.files.get(c.name)!.documents.length;
        continue;
      }
    }

    const toWrite: { id: string; data: any }[] = [];
    for (const d of preview.files.get(c.name)!.documents) {
      // Nunca altera o próprio perfil de quem está importando (evita se trancar fora).
      if (c.name === "users" && d.id === user.id) {
        line.skipped++;
        continue;
      }
      if (addOnly && existing.has(d.id)) {
        line.skipped++;
        continue;
      }
      let data = urlMap.size ? replaceStrings(d.data, urlMap) : d.data;
      // Contador de pedidos: nunca volta para um número menor (evitaria repetir nº de pedido).
      if (c.name === "companySettings" && d.id === "counters") {
        try {
          const cur = await getDoc(doc(db, "companySettings", "counters"));
          const curN = Number(cur.exists() ? (cur.data() as any).lastOrderNumber : 0) || 0;
          data = { ...data, lastOrderNumber: Math.max(curN, Number(data?.lastOrderNumber) || 0) };
        } catch {
          /* segue com o valor do backup */
        }
      }
      toWrite.push({ id: d.id, data: deserializeValue(data, hooks) });
    }

    for (let start = 0; start < toWrite.length; start += 400) {
      const chunk = toWrite.slice(start, start + 400);
      try {
        const batch = writeBatch(db);
        chunk.forEach((x) => batch.set(doc(db, c.name, x.id), x.data));
        await batch.commit();
        line.written += chunk.length;
      } catch {
        // Se o lote falhar, tenta um a um para saber exatamente quais deram erro.
        for (const x of chunk) {
          try {
            await setDoc(doc(db, c.name, x.id), x.data);
            line.written++;
          } catch (err: any) {
            line.failed++;
            if (report.errors.length < 30) report.errors.push(`${c.name}/${x.id}: ${err?.message || err}`);
          }
        }
      }
      onProgress({
        phase: "firestore",
        message: `Restaurando ${c.label}… (${Math.min(start + 400, toWrite.length)}/${toWrite.length})`,
        done: i,
        total: selected.length,
      });
    }
  }
  onProgress({ phase: "firestore", message: "Concluído.", done: selected.length, total: selected.length });

  const written = report.collections.reduce((n, c) => n + c.written, 0);
  await LogService.record({
    userId: user.id,
    userName: user.name,
    action: "backup_importado",
    module: "settings",
    details: `Backup "${preview.fileName}" importado (${opts.mode === "add" ? "só os que faltam" : "sobrescrever"}): ${written} registro(s), ${report.images.uploaded} imagem(ns)`,
  });

  return report;
}

export const BackupService = {
  exportBackup,
  analyzeBackupFile,
  importBackup,
};
