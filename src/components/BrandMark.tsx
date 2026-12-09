import React from "react";
import markUrl from "../assets/logo-mark.png";
import wordmarkUrl from "../assets/logo-wordmark.png";
import fullUrl from "../assets/logo-full.png";

/** Marca RIKVEN. Os arquivos são o logotipo em metal escovado com fundo
 * transparente — por isso ficam bem sobre fundos escuros (menu, login). */

/** Só o "R" (usado no menu recolhido e como detalhe de fundo). */
export function BrandMark({ height = 32, className = "" }: { height?: number; className?: string }) {
  return <img src={markUrl} alt="RIKVEN" height={height} style={{ height, width: "auto" }} className={className} draggable={false} />;
}

/** "RIKVEN" + "SISTEMAS" (sem o R de cima). */
export function BrandWordmark({ width = 140, className = "" }: { width?: number; className?: string }) {
  return <img src={wordmarkUrl} alt="RIKVEN Sistemas" width={width} style={{ width, height: "auto" }} className={className} draggable={false} />;
}

/** Logotipo completo: R + RIKVEN + SISTEMAS. */
export function BrandFull({ width = 280, className = "" }: { width?: number; className?: string }) {
  return <img src={fullUrl} alt="RIKVEN Sistemas" width={width} style={{ width, height: "auto" }} className={className} draggable={false} />;
}
