import React from "react";
import { Icon, IconName } from "./Icon";

/** Título de página padronizado: ícone, título, subtítulo e (opcional) ações à direita. */
export function PageHeader({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-hero relative flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-center gap-3.5 min-w-0">
        {icon && (
          <span className="hidden sm:flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-steel text-white shadow-lg">
            <Icon name={icon} size={24} />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl text-mist-100">{title}</h1>
          {subtitle && <p className="text-sm text-mist-500 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {children && <div className="relative flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
