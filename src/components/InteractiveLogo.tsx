import React, { useCallback, useEffect, useRef, useState } from "react";
import markUrl from "../assets/logo-mark.png";
import wordmarkUrl from "../assets/logo-wordmark.png";
import fullUrl from "../assets/logo-full.png";

/**
 * Logo RIKVEN clicável. Ao clicar:
 *  - a logo gira / "pula";
 *  - um reflexo de luz atravessa o metal (a própria imagem serve de máscara,
 *    então o brilho só aparece em cima do desenho, nunca no fundo);
 *  - uma onda e faíscas de diamante saem do centro.
 * Cliques rápidos em sequência (5 em ~1 segundo) disparam uma versão maior.
 * Quem usa "reduzir movimento" no sistema não vê giro nem faíscas.
 */

const STAR = "M12 0C12 7 17 12 24 12C17 12 12 17 12 24C12 17 7 12 0 12C7 12 12 7 12 0Z";
const SPARKLE_COLORS = ["#FFFFFF", "#CFE6FF", "#9FD0FF", "#E4CFA0", "#D9DEE8"];

interface Sparkle {
  id: number;
  dx: number;
  dy: number;
  size: number;
  rot: number;
  delay: number;
  dur: number;
  color: string;
}
interface BurstState {
  id: number;
  big: boolean;
  sparkles: Sparkle[];
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Controla o disparo, a contagem de cliques seguidos e a limpeza das faíscas. */
function useBurst(spread: number) {
  const [burst, setBurst] = useState<BurstState | null>(null);
  const combo = useRef({ count: 0, last: 0 });
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const trigger = useCallback((): { big: boolean } => {
    const now = Date.now();
    combo.current.count = now - combo.current.last < 1200 ? combo.current.count + 1 : 1;
    combo.current.last = now;
    const big = combo.current.count >= 5;
    if (big) combo.current.count = 0;

    const n = big ? 22 : 9;
    const sparkles: Sparkle[] = Array.from({ length: n }, (_, i) => {
      const angle = ((360 / n) * i + Math.random() * 22 - 11) * (Math.PI / 180);
      const dist = ((big ? 70 : 46) + Math.random() * (big ? 60 : 34)) * spread;
      return {
        id: i,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist,
        size: (8 + Math.random() * (big ? 12 : 8)) * Math.min(spread, 1.6),
        rot: (Math.random() > 0.5 ? 1 : -1) * (120 + Math.random() * 200),
        delay: Math.random() * 0.12,
        dur: 0.7 + Math.random() * 0.35,
        color: SPARKLE_COLORS[i % SPARKLE_COLORS.length],
      };
    });

    setBurst((prev) => ({ id: (prev?.id ?? 0) + 1, big, sparkles }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setBurst(null), 1700);
    return { big };
  }, [spread]);

  return { burst, trigger };
}

function Burst({ burst, ringScale }: { burst: BurstState | null; ringScale: number }) {
  if (!burst) return null;
  return (
    <span key={burst.id} className="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
      <span className="logo-ring" style={{ "--ring-scale": burst.big ? ringScale * 1.5 : ringScale } as React.CSSProperties} />
      {burst.sparkles.map((s) => (
        <svg
          key={s.id}
          className="logo-sparkle"
          viewBox="0 0 24 24"
          style={
            {
              "--dx": `${s.dx}px`,
              "--dy": `${s.dy}px`,
              "--s": `${s.size}px`,
              "--rot": `${s.rot}deg`,
              "--delay": `${s.delay}s`,
              "--dur": `${s.dur}s`,
            } as React.CSSProperties
          }
        >
          <path d={STAR} fill={s.color} />
        </svg>
      ))}
    </span>
  );
}

/** Imagem + reflexo (mascarado pela própria imagem). */
function ShineImg({
  src,
  alt,
  style,
  shineKey,
}: {
  src: string;
  alt: string;
  style: React.CSSProperties;
  shineKey?: number;
}) {
  return (
    <span className="relative inline-flex">
      <img src={src} alt={alt} style={style} draggable={false} />
      {shineKey ? (
        <span
          key={shineKey}
          className="logo-shine"
          aria-hidden="true"
          style={{ WebkitMaskImage: `url(${src})`, maskImage: `url(${src})` }}
        />
      ) : null}
    </span>
  );
}

function spinY(el: HTMLElement | null, turns: number) {
  if (!el || prefersReducedMotion()) return;
  const deg = 360 * turns;
  el.animate(
    [
      { transform: "perspective(600px) rotateY(0deg) scale(1)" },
      { transform: `perspective(600px) rotateY(${deg * 0.55}deg) scale(${turns > 1 ? 1.45 : 1.3})`, offset: 0.5 },
      { transform: `perspective(600px) rotateY(${deg}deg) scale(1)` },
    ],
    { duration: turns > 1 ? 1500 : 950, easing: "cubic-bezier(.3,1.2,.5,1)" }
  );
}

function pop(el: HTMLElement | null) {
  if (!el || prefersReducedMotion()) return;
  el.animate(
    [
      { transform: "scale(1) rotate(0deg)" },
      { transform: "scale(1.1) rotate(-1.5deg)", offset: 0.35 },
      { transform: "scale(0.985) rotate(0.6deg)", offset: 0.7 },
      { transform: "scale(1) rotate(0deg)" },
    ],
    { duration: 600, easing: "cubic-bezier(.3,1.6,.5,1)" }
  );
}

/** Logo do menu lateral: o "R" gira; no menu recolhido só aparece o "R". */
export function BrandLockup({
  markHeight = 26,
  wordmarkWidth = 124,
  wordmarkClassName = "",
}: {
  markHeight?: number;
  wordmarkWidth?: number;
  wordmarkClassName?: string;
}) {
  const { burst, trigger } = useBurst(1);
  const markRef = useRef<HTMLSpanElement>(null);
  const wordRef = useRef<HTMLSpanElement>(null);

  function handleClick() {
    const { big } = trigger();
    spinY(markRef.current, big ? 2 : 1);
    pop(wordRef.current);
  }

  return (
    <button
      type="button"
      className="logo-btn gap-3"
      onClick={handleClick}
      aria-label="Logo RIKVEN Sistemas. Clique para ver o brilho."
      title="RIKVEN Sistemas"
    >
      <span ref={markRef} className="relative inline-flex shrink-0">
        <ShineImg src={markUrl} alt="" style={{ height: markHeight, width: "auto" }} shineKey={burst?.id} />
        <Burst burst={burst} ringScale={7} />
      </span>
      <span ref={wordRef} className={`min-w-0 ${wordmarkClassName}`}>
        <ShineImg src={wordmarkUrl} alt="RIKVEN Sistemas" style={{ width: wordmarkWidth, height: "auto" }} shineKey={burst?.id} />
      </span>
    </button>
  );
}

/** Logo grande da tela de login: inclina seguindo o mouse e reage ao clique. */
export function BrandHero({ width = 260 }: { width?: number }) {
  const { burst, trigger } = useBurst(2.3);
  const tiltRef = useRef<HTMLSpanElement>(null);
  const bodyRef = useRef<HTMLSpanElement>(null);

  function handleClick() {
    const { big } = trigger();
    if (big) spinY(bodyRef.current, 1);
    else pop(bodyRef.current);
  }

  function handleMove(e: React.PointerEvent<HTMLElement>) {
    if (e.pointerType === "touch" || prefersReducedMotion()) return;
    const el = tiltRef.current;
    if (!el) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${(-py * 16).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${(px * 22).toFixed(2)}deg`);
  }
  function handleLeave() {
    tiltRef.current?.style.setProperty("--rx", "0deg");
    tiltRef.current?.style.setProperty("--ry", "0deg");
  }

  return (
    <button
      type="button"
      className="logo-btn"
      onClick={handleClick}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      aria-label="Logo RIKVEN Sistemas. Clique para ver o brilho."
    >
      <span ref={tiltRef} className="logo-tilt relative inline-flex">
        <span ref={bodyRef} className="relative inline-flex">
          <ShineImg src={fullUrl} alt="RIKVEN Sistemas" style={{ width, height: "auto" }} shineKey={burst?.id} />
          <Burst burst={burst} ringScale={14} />
        </span>
      </span>
    </button>
  );
}
