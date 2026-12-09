/**
 * Compressão automática de imagens no navegador, antes do envio.
 *
 * Objetivo: qualquer foto (de 200 KB a 20 MB) vira um arquivo de no máximo
 * `maxKB`, mantendo a melhor qualidade possível — sem deixar borrada.
 *
 * Estratégia (da menos para a mais agressiva):
 *  1. Redimensiona para um lado máximo (começa em 1600px) — fotos de celular
 *     têm 4000px+, muito mais do que o necessário para tela.
 *  2. Para cada tamanho, procura por busca binária a MAIOR qualidade JPEG/WebP
 *     que ainda cabe no limite (assim nunca usa qualidade menor do que precisa).
 *  3. Se nem a qualidade mínima aceitável (0.5) couber, reduz o tamanho em 15%
 *     e tenta de novo, até um piso de 640px.
 */

const MIN_QUALITY = 0.5; // abaixo disso começa a ficar visivelmente ruim
const START_MAX_SIDE = 1600;
const MIN_MAX_SIDE = 640;

function loadBitmap(file: File): Promise<HTMLImageElement | ImageBitmap> {
  if (typeof createImageBitmap === "function") {
    // imageOrientation "from-image" respeita a rotação EXIF (fotos de celular)
    return createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions).catch(() => loadImg(file));
  }
  return loadImg(file);
}

function loadImg(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não foi possível ler a imagem."));
    };
    img.src = url;
  });
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

let webpSupport: boolean | null = null;
async function supportsWebp(): Promise<boolean> {
  if (webpSupport !== null) return webpSupport;
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const b = await toBlob(c, "image/webp", 0.8);
  webpSupport = !!b && b.type === "image/webp";
  return webpSupport;
}

/** Maior qualidade (entre MIN_QUALITY e 0.92) cujo arquivo cabe em maxBytes. */
async function bestQuality(canvas: HTMLCanvasElement, type: string, maxBytes: number): Promise<Blob | null> {
  let lo = MIN_QUALITY;
  let hi = 0.92;
  let best: Blob | null = null;

  const top = await toBlob(canvas, type, hi);
  if (top && top.size <= maxBytes) return top;

  const bottom = await toBlob(canvas, type, lo);
  if (!bottom || bottom.size > maxBytes) return null; // nem na qualidade mínima cabe
  best = bottom;

  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) / 2;
    const blob = await toBlob(canvas, type, mid);
    if (blob && blob.size <= maxBytes) {
      best = blob;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

export async function compressImage(file: File, maxKB = 100): Promise<File> {
  if (!file.type.startsWith("image/")) throw new Error("Selecione um arquivo de imagem.");
  const maxBytes = maxKB * 1024;

  const source = await loadBitmap(file);
  const srcW = "naturalWidth" in source ? source.naturalWidth : source.width;
  const srcH = "naturalHeight" in source ? source.naturalHeight : source.height;
  if (!srcW || !srcH) throw new Error("Imagem inválida.");

  const type = (await supportsWebp()) ? "image/webp" : "image/jpeg";
  const ext = type === "image/webp" ? "webp" : "jpg";

  let maxSide = Math.min(START_MAX_SIDE, Math.max(srcW, srcH));
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Seu navegador não suporta o processamento de imagem.");

  let result: Blob | null = null;
  while (!result) {
    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    // fundo branco: PNG transparente não vira preto ao converter
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source as CanvasImageSource, 0, 0, canvas.width, canvas.height);

    result = await bestQuality(canvas, type, maxBytes);
    if (result) break;
    if (maxSide <= MIN_MAX_SIDE) {
      // último recurso: qualidade mínima no menor tamanho, mesmo que passe um pouco
      result = await toBlob(canvas, type, MIN_QUALITY);
      break;
    }
    maxSide = Math.max(MIN_MAX_SIDE, Math.round(maxSide * 0.85));
  }

  if ("close" in source && typeof source.close === "function") source.close();
  if (!result) throw new Error("Falha ao converter a imagem.");

  const baseName = file.name.replace(/\.[^.]+$/, "") || "foto";
  return new File([result], `${baseName}.${ext}`, { type: result.type });
}
