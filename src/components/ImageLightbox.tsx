import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CloudinaryService } from "../services/CloudinaryService";

/**
 * Miniatura clicável que abre a foto em tela cheia.
 * Uso: <ZoomableImage url={p.photoUrl} thumbSize={160} className="w-24 h-24 ..." />
 */
export function ZoomableImage({
  url,
  alt = "",
  thumbSize = 160,
  className = "",
  title = "Toque para ampliar",
}: {
  url?: string;
  alt?: string;
  thumbSize?: number;
  className?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!url) return null;
  return (
    <>
      <button
        type="button"
        title={title}
        aria-label="Ampliar foto"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="relative shrink-0 cursor-zoom-in group focus:outline-none focus-visible:ring-2 focus-visible:ring-diamond/70 rounded-lg"
      >
        <img src={CloudinaryService.thumb(url, thumbSize)} alt={alt} loading="lazy" className={className} />
        <span className="pointer-events-none absolute bottom-0.5 right-0.5 rounded bg-black/60 px-1 text-[10px] leading-4 text-white opacity-80 group-hover:opacity-100">
          ⤢
        </span>
      </button>
      {open && <ImageLightbox url={url} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ImageLightbox({ url, alt = "", onClose }: { url: string; alt?: string; onClose: () => void }) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-black/90 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div className="flex items-center justify-end gap-2 p-3" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="btn-secondary !px-3 !py-1 text-sm" onClick={() => setZoomed((z) => !z)}>
          {zoomed ? "Ajustar à tela" : "Zoom 100%"}
        </button>
        <a href={url} target="_blank" rel="noreferrer" className="btn-secondary !px-3 !py-1 text-sm">
          Abrir original
        </a>
        <button type="button" className="btn-primary !px-3 !py-1 text-sm" onClick={onClose} aria-label="Fechar">
          ✕ Fechar
        </button>
      </div>
      <div className={`flex-1 min-h-0 flex ${zoomed ? "overflow-auto" : "items-center justify-center"} p-3`}>
        <img
          src={CloudinaryService.full(url)}
          alt={alt}
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          className={
            zoomed
              ? "max-w-none m-auto cursor-zoom-out"
              : "max-w-full max-h-full object-contain rounded-lg shadow-2xl cursor-zoom-in"
          }
        />
      </div>
    </div>,
    document.body
  );
}
