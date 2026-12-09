import { useRef, useState, type ChangeEvent } from "react";
import { CloudinaryService } from "../services/CloudinaryService";
import { isCloudinaryConfigured } from "../cloudinary/cloudinaryConfig";
import { compressImage } from "../utils/imageCompress";
import { ZoomableImage } from "./ImageLightbox";

interface Props {
  value?: string;
  onChange: (url: string) => void;
  folder?: string;
  /** Se informado, a foto é convertida automaticamente para no máximo este tamanho (KB) antes do envio. */
  maxKB?: number;
}

export function ImageUpload({ value = "", onChange, folder, maxKB }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const configured = isCloudinaryConfigured();

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setUploading(true);
    try {
      let toSend = file;
      if (maxKB) {
        setStatus("Otimizando foto...");
        toSend = await compressImage(file, maxKB);
      }
      setStatus("Enviando...");
      onChange(await CloudinaryService.uploadImage(toSend, folder));
    } catch (err: any) {
      setError(err?.message || "Erro ao enviar a imagem.");
    } finally {
      setStatus("");
      setUploading(false);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3 flex-wrap">
        {value ? (
          <ZoomableImage url={value} thumbSize={240} className="w-24 h-24 rounded-lg object-cover border border-white/10" />
        ) : (
          <div className="w-20 h-20 rounded-lg border border-dashed border-white/20 flex items-center justify-center text-xs text-mist-500">
            Sem foto
          </div>
        )}
        <div className="flex flex-col gap-2">
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
          <button
            type="button"
            className="btn-secondary"
            disabled={uploading || !configured}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? status || "Enviando..." : value ? "Trocar foto" : "Enviar foto"}
          </button>
          {value && !uploading && (
            <button type="button" className="text-xs text-red-400 text-left" onClick={() => onChange("")}>
              Remover foto
            </button>
          )}
        </div>
      </div>
      {!configured && (
        <p className="text-[11px] text-amber-400 mt-1">
          Cloudinary ainda não configurado (veja src/cloudinary/cloudinaryConfig.ts).
        </p>
      )}
      {maxKB && !error && (
        <p className="text-[11px] text-mist-700 mt-1">A foto é reduzida automaticamente (máx. {maxKB} KB) mantendo a nitidez.</p>
      )}
      {error && <p className="text-[11px] text-red-400 mt-1">{error}</p>}
    </div>
  );
}
