import React from "react";
import { GUIDE_GROUPS } from "../../utils/measureGuides";

export default function MeasureGuidePage() {
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <h1 className="font-display text-3xl text-mist-100">Ajuda com medidas</h1>
      {GUIDE_GROUPS.map((g) => (
        <section key={g.group} className="space-y-3">
          <h2 className="font-display text-xl text-mist-100">{g.group}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {g.guides.map((x) => (
              <a key={x.id} href={x.image} target="_blank" rel="noreferrer">
                <img src={x.image} alt={x.title} loading="lazy" className="w-full rounded-xl border border-ink-600" />
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
