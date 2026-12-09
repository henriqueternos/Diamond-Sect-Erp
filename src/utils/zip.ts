// Leitor/gerador de ZIP mínimo, sem dependências externas.
// - Gera: compacta com "deflate" (CompressionStream do navegador) quando vale
//   a pena; senão grava sem compressão ("stored").
// - Lê: aceita entradas "stored" e "deflate" (DecompressionStream).
// Não suporta ZIP64 (arquivos > 4 GB) nem senha — suficiente para backups.

export interface ZipEntry {
  path: string;
  data: Uint8Array;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8");

let CRC_TABLE: Uint32Array | null = null;
function crc32(data: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function runStream(data: Uint8Array, stream: any): Promise<Uint8Array> {
  const out = await new Response(new Blob([data as any]).stream().pipeThrough(stream)).arrayBuffer();
  return new Uint8Array(out);
}

function canCompress(): boolean {
  return typeof (globalThis as any).CompressionStream === "function";
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  return runStream(data, new (globalThis as any).CompressionStream("deflate-raw"));
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof (globalThis as any).DecompressionStream !== "function") {
    throw new Error("Este navegador não consegue abrir arquivos ZIP compactados. Atualize o navegador.");
  }
  return runStream(data, new (globalThis as any).DecompressionStream("deflate-raw"));
}

// Formatos que já são compactados: não adianta tentar de novo.
const ALREADY_COMPRESSED = /\.(png|jpe?g|gif|webp|avif|heic|zip|mp4|pdf)$/i;

function dosDateTime(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

export async function createZip(entries: ZipEntry[], when: Date = new Date()): Promise<Blob> {
  const { time, date } = dosDateTime(when);
  const parts: any[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.path);
    const crc = crc32(entry.data);
    let method = 0;
    let body = entry.data;
    if (canCompress() && entry.data.length > 64 && !ALREADY_COMPRESSED.test(entry.path)) {
      const z = await deflateRaw(entry.data);
      if (z.length < entry.data.length) {
        method = 8;
        body = z;
      }
    }

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // nomes em UTF-8
    lv.setUint16(8, method, true);
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);

    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);

    parts.push(local, body);
    central.push(cen);
    offset += local.length + body.length;
  }

  const cenSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cenSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...parts, ...central, end] as any, { type: "application/zip" });
}

export interface ZipFileInfo {
  path: string;
  size: number; // tamanho descompactado
  read: () => Promise<Uint8Array>;
}

export async function openZip(source: Blob | ArrayBuffer | Uint8Array): Promise<ZipFileInfo[]> {
  const buf =
    source instanceof Uint8Array
      ? source
      : new Uint8Array(source instanceof ArrayBuffer ? source : await (source as Blob).arrayBuffer());
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  // Procura o "fim do diretório central" a partir do final do arquivo.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Arquivo inválido: não é um ZIP.");
  const total = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);

  const files: ZipFileInfo[] = [];
  for (let n = 0; n < total; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("ZIP corrompido (diretório central).");
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true);
    const elen = v.getUint16(p + 30, true);
    const clen = v.getUint16(p + 32, true);
    const lho = v.getUint32(p + 42, true);
    const path = decoder.decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;

    if (flags & 1) throw new Error("ZIP protegido por senha não é suportado.");
    if (path.endsWith("/")) continue; // pasta

    files.push({
      path,
      size: usize,
      read: async () => {
        if (v.getUint32(lho, true) !== 0x04034b50) throw new Error(`ZIP corrompido (${path}).`);
        const ln = v.getUint16(lho + 26, true);
        const le = v.getUint16(lho + 28, true);
        const start = lho + 30 + ln + le;
        const raw = buf.subarray(start, start + csize);
        if (method === 0) return raw.slice();
        if (method === 8) return inflateRaw(raw);
        throw new Error(`Método de compactação não suportado em ${path}.`);
      },
    });
  }
  return files;
}

export function textToBytes(text: string): Uint8Array {
  return encoder.encode(text);
}
export function bytesToText(data: Uint8Array): string {
  return decoder.decode(data);
}
