// Formato do backup (sem dependência de Firebase, para poder ser testado
// isoladamente). Estrutura da pasta ZIP gerada:
//
//   RIKVEN-backup-AAAA-MM-DD_HH-MM/
//     LEIA-ME.txt                  explicação em português
//     manifest.json                data, quem exportou, contagens
//     firestore/<colecao>.json     um arquivo por coleção do Firestore
//     cloudinary/imagens.json      lista: endereço original -> arquivo
//     cloudinary/imagens/...       as fotos, nas mesmas pastas do Cloudinary

export const BACKUP_FORMAT = "rikven-backup";
export const BACKUP_VERSION = 1;

/** Todas as coleções que o sistema usa (ver firestore.rules). */
export const FIRESTORE_COLLECTIONS: { name: string; label: string }[] = [
  { name: "users", label: "Usuários (perfis e permissões)" },
  { name: "employees", label: "Funcionários" },
  { name: "clients", label: "Clientes" },
  { name: "products", label: "Estoque / produtos" },
  { name: "productHistory", label: "Histórico de produtos" },
  { name: "orders", label: "Pedidos" },
  { name: "payments", label: "Pagamentos" },
  { name: "customerCredits", label: "Créditos de clientes" },
  { name: "invoices", label: "Notas fiscais" },
  { name: "expenses", label: "Despesas" },
  { name: "cashFlow", label: "Caixa" },
  { name: "calendarEvents", label: "Eventos da agenda" },
  { name: "reports", label: "Relatórios salvos" },
  { name: "notifications", label: "Notificações" },
  { name: "companySettings", label: "Configurações da empresa (e contador de pedidos)" },
  { name: "contractSettings", label: "Modelos de contrato" },
  { name: "withdrawalSettings", label: "Modelo de retirada" },
  { name: "logs", label: "Logs / auditoria" },
];

export interface BackupDoc {
  id: string;
  data: Record<string, any>;
}

export interface BackupCollectionFile {
  collection: string;
  exportedAt: string;
  count: number;
  documents: BackupDoc[];
}

export interface BackupImageEntry {
  url: string; // endereço original no Cloudinary
  file: string | null; // caminho dentro do ZIP (null = não foi possível baixar)
  error?: string;
}

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  exportedBy: string;
  firebaseProjectId: string;
  cloudinaryCloudName: string;
  collections: Record<string, number>;
  images: { found: number; downloaded: number; failed: number };
}

/* ------------------------------------------------------------------ */
/* Conversão de valores do Firestore <-> JSON                          */
/* ------------------------------------------------------------------ */

const TS_TAG = "__rikven_type";

function isTimestampLike(v: any): boolean {
  return v && typeof v === "object" && typeof v.toDate === "function" && typeof v.seconds === "number" && typeof v.nanoseconds === "number";
}
function isRefLike(v: any): boolean {
  return v && typeof v === "object" && typeof v.path === "string" && typeof v.id === "string" && v.firestore;
}

/** Converte Timestamps/referências em JSON puro (preservando o tipo). */
export function serializeValue(v: any): any {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (isTimestampLike(v)) return { [TS_TAG]: "timestamp", seconds: v.seconds, nanoseconds: v.nanoseconds };
  if (v instanceof Date) return { [TS_TAG]: "timestamp", seconds: Math.floor(v.getTime() / 1000), nanoseconds: (v.getTime() % 1000) * 1e6 };
  if (isRefLike(v)) return { [TS_TAG]: "ref", path: v.path };
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : serializeValue(x)));
  if (typeof v === "object") {
    const out: Record<string, any> = {};
    for (const [k, val] of Object.entries(v)) {
      const s = serializeValue(val);
      if (s !== undefined) out[k] = s;
    }
    return out;
  }
  return v;
}

export interface DeserializeHooks {
  makeTimestamp: (seconds: number, nanoseconds: number) => any;
  makeRef: (path: string) => any;
}

/** Faz o caminho inverso de `serializeValue`. */
export function deserializeValue(v: any, hooks: DeserializeHooks): any {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => deserializeValue(x, hooks));
  if (v[TS_TAG] === "timestamp") return hooks.makeTimestamp(Number(v.seconds) || 0, Number(v.nanoseconds) || 0);
  if (v[TS_TAG] === "ref") return hooks.makeRef(String(v.path));
  const out: Record<string, any> = {};
  for (const [k, val] of Object.entries(v)) out[k] = deserializeValue(val, hooks);
  return out;
}

/* ------------------------------------------------------------------ */
/* Imagens do Cloudinary                                               */
/* ------------------------------------------------------------------ */

export function isCloudinaryUrl(s: any, cloudName: string): boolean {
  return typeof s === "string" && s.startsWith(`https://res.cloudinary.com/${cloudName}/`);
}

/** Percorre qualquer valor e junta os endereços de imagem do Cloudinary. */
export function collectImageUrls(value: any, cloudName: string, into: Set<string> = new Set()): Set<string> {
  if (typeof value === "string") {
    if (isCloudinaryUrl(value, cloudName)) into.add(value);
  } else if (Array.isArray(value)) {
    value.forEach((x) => collectImageUrls(x, cloudName, into));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach((x) => collectImageUrls(x, cloudName, into));
  }
  return into;
}

/** Troca endereços de imagem (usado quando as fotos são reenviadas). */
export function replaceStrings(value: any, map: Map<string, string>): any {
  if (typeof value === "string") return map.get(value) ?? value;
  if (Array.isArray(value)) return value.map((x) => replaceStrings(x, map));
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) out[k] = replaceStrings(v, map);
    return out;
  }
  return value;
}

/** "https://res.cloudinary.com/x/image/upload/c_fill,w_96/v123/pasta/foto.jpg" -> "pasta/foto.jpg" */
export function imageRelPath(url: string): string {
  let rest = url;
  const idx = url.indexOf("/upload/");
  if (idx >= 0) rest = url.slice(idx + "/upload/".length);
  else rest = url.replace(/^https?:\/\/[^/]+\//, "");
  rest = rest.split(/[?#]/)[0];
  let segs = rest.split("/").filter(Boolean);
  const v = segs.findIndex((s) => /^v\d+$/.test(s));
  if (v >= 0) segs = segs.slice(v + 1);
  else segs = segs.filter((s) => !s.includes(",") && !/^[a-z]{1,3}_[^/]+$/.test(s));
  segs = segs.map((s) => {
    let d = s;
    try {
      d = decodeURIComponent(s);
    } catch {
      /* mantém */
    }
    return d.replace(/[^\w.\-]+/g, "_");
  });
  let path = segs.join("/") || "imagem";
  if (!/\.[A-Za-z0-9]{2,5}$/.test(path)) path += ".jpg";
  return path;
}

/** Garante nomes de arquivo únicos dentro do backup. */
export function uniquePaths(urls: string[]): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  for (const url of urls) {
    let p = imageRelPath(url);
    if (used.has(p.toLowerCase())) {
      const dot = p.lastIndexOf(".");
      const base = dot > 0 ? p.slice(0, dot) : p;
      const ext = dot > 0 ? p.slice(dot) : "";
      let n = 2;
      while (used.has(`${base}_${n}${ext}`.toLowerCase())) n++;
      p = `${base}_${n}${ext}`;
    }
    used.add(p.toLowerCase());
    out.set(url, p);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Nomes e textos                                                      */
/* ------------------------------------------------------------------ */

const pad = (n: number) => String(n).padStart(2, "0");

export function backupFolderName(d: Date = new Date()): string {
  return `RIKVEN-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
}

export function buildReadme(m: BackupManifest): string {
  const lines = Object.entries(m.collections).map(([name, n]) => {
    const label = FIRESTORE_COLLECTIONS.find((c) => c.name === name)?.label || name;
    return `  - firestore/${name}.json  (${n} registro(s)) — ${label}`;
  });
  return `RIKVEN Sistemas — CÓPIA DE SEGURANÇA DO BANCO DE DADOS
==================================================

Gerada em: ${new Date(m.exportedAt).toLocaleString("pt-BR")}
Gerada por: ${m.exportedBy}
Projeto Firebase: ${m.firebaseProjectId}
Conta Cloudinary: ${m.cloudinaryCloudName}

O QUE TEM AQUI
--------------
manifest.json
  Resumo técnico desta cópia (data, quantidades).

firestore/
  Uma pasta com um arquivo .json por coleção do banco de dados (Firestore):
${lines.join("\n")}

cloudinary/
  imagens/       As fotos (produtos e clientes), nas mesmas pastas do Cloudinary.
  imagens.json   Lista que liga o endereço original de cada foto ao arquivo.
  Fotos encontradas: ${m.images.found} · baixadas: ${m.images.downloaded} · com falha: ${m.images.failed}

COMO RESTAURAR
--------------
No sistema, entre como Administrador > menu "Banco de dados" > "Importar" e
escolha este arquivo .zip. O sistema mostra o que será restaurado antes de
gravar qualquer coisa.

O QUE NÃO ESTÁ NESTA CÓPIA
--------------------------
- Senhas e contas de login (Firebase Authentication): por segurança, o navegador
  não consegue exportá-las. Os perfis dos usuários (nome, cargo, permissões)
  estão em firestore/users.json, mas cada pessoa precisa ter a conta de login
  recriada/mantida no Firebase.
- Arquivos do Cloudinary que não são usados por nenhum cadastro do sistema.

GUARDE ESTE ARQUIVO EM LOCAL SEGURO: ele contém dados pessoais de clientes
(CPF, endereço, telefone etc.).
`;
}
