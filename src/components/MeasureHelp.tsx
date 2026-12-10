import React, { useState } from "react";
import { createPortal } from "react-dom";
import { FIELD_GUIDES, GUIDE_GROUPS } from "../utils/measureGuides";

/** Botão "i" ao lado do campo: abre o guia por cima do pedido, sem perder o que foi digitado. */
export function MeasureHelp({ field }: { field: string }) {
  const [open, setOpen] = useState(false);
  const ids = FIELD_GUIDES[field];
  if (!ids) return null;
  const all = GUIDE_GROUPS.flatMap((g) => g.guides);
  const guides = ids.map((id) => all.find((g) => g.id === id)!);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Como medir: ${guides[0].title}`}
        title="Como medir"
        className="shrink-0 w-6 h-6 mb-1 rounded-full border border-diamond text-diamond text-sm font-bold italic font-serif leading-none"
      >
        i
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[100] overflow-y-auto bg-black/70 p-4" onClick={() => setOpen(false)}>
            <div className="mx-auto max-w-md space-y-3" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="btn-secondary w-full sticky top-0" onClick={() => setOpen(false)}>
                ✕ Fechar e voltar ao pedido
              </button>
              {guides.map((g) => (
                <img key={g.id} src={g.image} alt={g.title} className="w-full rounded-xl" />
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
