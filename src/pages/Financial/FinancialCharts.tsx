import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Payment, PaymentMethod, PAYMENT_METHOD_LABELS } from "../../types";
import { parseLocalDate, toYMD } from "../../utils/dates";
import {
  ChartCard,
  ChartEmpty,
  MiniStat,
  TooltipBox,
  moneyBR,
  moneyCompact,
  pct,
  useChartTheme,
} from "../../components/ChartKit";

/* ==========================================================================
   Receita recebida por período
   ========================================================================== */

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Até este número de dias mostra uma barra por dia; acima disso agrupa por mês. */
const MAX_DAILY_DAYS = 62;

export type Granularity = "day" | "month";

interface Bucket {
  key: string; // AAAA-MM-DD (dia) ou AAAA-MM (mês)
  label: string; // texto curto do eixo
  fullLabel: string; // texto completo do balão
  value: number;
  count: number;
}

function buildBuckets(payments: Payment[], start: string, end: string): { buckets: Bucket[]; granularity: Granularity } {
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  if (!start || !end || isNaN(s.getTime()) || isNaN(e.getTime()) || s > e) return { buckets: [], granularity: "day" };

  const days = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
  const granularity: Granularity = days <= MAX_DAILY_DAYS ? "day" : "month";

  const acc = new Map<string, { value: number; count: number }>();
  payments.forEach((p) => {
    const key = granularity === "day" ? p.date : p.date.slice(0, 7);
    const cur = acc.get(key) || { value: 0, count: 0 };
    cur.value += p.amount;
    cur.count += 1;
    acc.set(key, cur);
  });

  const buckets: Bucket[] = [];
  if (granularity === "day") {
    for (let i = 0; i < days; i++) {
      const d = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i);
      const key = toYMD(d);
      const hit = acc.get(key);
      buckets.push({
        key,
        label: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`,
        fullLabel: `${d.toLocaleDateString("pt-BR", { weekday: "long" })}, ${d.toLocaleDateString("pt-BR")}`,
        value: hit?.value || 0,
        count: hit?.count || 0,
      });
    }
  } else {
    let y = s.getFullYear();
    let m = s.getMonth();
    while (y < e.getFullYear() || (y === e.getFullYear() && m <= e.getMonth())) {
      const key = `${y}-${String(m + 1).padStart(2, "0")}`;
      const hit = acc.get(key);
      buckets.push({
        key,
        label: `${MONTHS[m]}/${String(y).slice(2)}`,
        fullLabel: new Date(y, m, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }),
        value: hit?.value || 0,
        count: hit?.count || 0,
      });
      m += 1;
      if (m > 11) {
        m = 0;
        y += 1;
      }
    }
  }
  return { buckets, granularity };
}

/** Escolhe um teto e uma divisão "redonda" (R$ 1 mil, 2 mil, 3 mil...) em vez
 * de valores quebrados como R$ 1,9 mil — o gráfico fica muito mais fácil de ler. */
function niceScale(max: number, parts = 4): { top: number; ticks: number[] } {
  if (!(max > 0)) return { top: 1, ticks: [0, 1] };
  const raw = max / parts;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * pow;
  const top = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100);
  return { top, ticks };
}

function RevenueTooltip({ active, payload, granularity }: any) {
  if (!active || !payload?.length) return null;
  const b: Bucket = payload[0].payload;
  return (
    <TooltipBox title={b.fullLabel}>
      <p className="text-mist-100 font-display text-sm">{moneyBR(b.value)}</p>
      <p className="text-mist-500 mt-0.5">
        {b.count === 0 ? "Nenhum pagamento" : `${b.count} pagamento${b.count > 1 ? "s" : ""} · clique para ver`}
      </p>
    </TooltipBox>
  );
}

export function RevenueChart({
  payments,
  rangeStart,
  rangeEnd,
  onSelect,
  className = "",
}: {
  payments: Payment[];
  rangeStart: string;
  rangeEnd: string;
  onSelect: (sel: { key: string; fullLabel: string; granularity: Granularity }) => void;
  className?: string;
}) {
  const c = useChartTheme();
  const { buckets, granularity } = useMemo(() => buildBuckets(payments, rangeStart, rangeEnd), [payments, rangeStart, rangeEnd]);

  const total = buckets.reduce((s, b) => s + b.value, 0);
  const avg = buckets.length ? total / buckets.length : 0;
  const best = buckets.reduce<Bucket | null>((acc, b) => (b.value > (acc?.value ?? 0) ? b : acc), null);
  const unit = granularity === "day" ? "dia" : "mês";
  const scale = useMemo(() => niceScale(Math.max(0, ...buckets.map((b) => b.value))), [buckets]);

  return (
    <ChartCard
      className={className}
      title="Receita recebida"
      subtitle={`Cada barra é um ${unit}${granularity === "month" ? " (período longo, agrupado por mês)" : ""}. Clique em uma barra para ver os pagamentos.`}
    >
      {total === 0 ? (
        <ChartEmpty text="Nenhum pagamento recebido no período selecionado." height={290} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2.5 mb-4">
            <MiniStat label="Total no período" value={moneyBR(total)} />
            <MiniStat label={`Média por ${unit}`} value={moneyBR(avg)} />
            {best && <MiniStat label={`Melhor ${unit}`} value={moneyBR(best.value)} sub={best.label} />}
          </div>
          <ResponsiveContainer width="100%" height={290}>
            <BarChart data={buckets} margin={{ top: 14, right: 8, left: 0, bottom: 0 }} barCategoryGap="16%">
              <defs>
                <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={c.barTop} />
                  <stop offset="100%" stopColor={c.barBottom} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={c.grid} strokeDasharray="4 4" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={{ stroke: c.grid }}
                tick={{ fill: c.axis, fontSize: 11 }}
                interval="preserveStartEnd"
                minTickGap={14}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fill: c.axis, fontSize: 11 }}
                tickFormatter={(v) => moneyCompact(Number(v))}
                domain={[0, scale.top]}
                ticks={scale.ticks}
                width={66}
              />
              <Tooltip cursor={{ fill: c.cursor }} content={<RevenueTooltip granularity={granularity} />} />
              {buckets.length > 2 && avg > 0 && (
                <ReferenceLine y={avg} stroke={c.avgLine} strokeDasharray="5 4" />
              )}
              <Bar
                dataKey="value"
                radius={[6, 6, 0, 0]}
                maxBarSize={34}
                style={{ cursor: "pointer" }}
                onClick={(entry: any) => {
                  const b: Bucket | undefined = entry?.payload ?? entry;
                  if (b?.key && b.count > 0) onSelect({ key: b.key, fullLabel: b.fullLabel, granularity });
                }}
              >
                {buckets.map((b) => (
                  <Cell key={b.key} fill={best && b.key === best.key ? c.highlight : "url(#revGrad)"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-3 text-[11px] text-mist-500">
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: c.barBottom }} /> Recebido
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: c.highlight }} /> Melhor {unit}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: c.avgLine }} /> Média por {unit}:{" "}
              {moneyBR(avg)}
            </span>
          </div>
        </>
      )}
    </ChartCard>
  );
}

/* ==========================================================================
   Recebido por forma de pagamento
   ========================================================================== */

export function MethodsChart({
  payments,
  onSelect,
  className = "",
}: {
  payments: Payment[];
  onSelect: (method: PaymentMethod) => void;
  className?: string;
}) {
  const c = useChartTheme();
  const [active, setActive] = useState<string | null>(null);

  const data = useMemo(() => {
    const map = new Map<string, { value: number; count: number }>();
    payments.forEach((p) => {
      const cur = map.get(p.method) || { value: 0, count: 0 };
      cur.value += p.amount;
      cur.count += 1;
      map.set(p.method, cur);
    });
    return [...map.entries()]
      .map(([method, v]) => ({
        method: method as PaymentMethod,
        name: PAYMENT_METHOD_LABELS[method as PaymentMethod] || method,
        value: v.value,
        count: v.count,
      }))
      .sort((a, b) => b.value - a.value);
  }, [payments]);

  const total = data.reduce((s, d) => s + d.value, 0);
  const colorOf = (m: PaymentMethod) => c.methods[m] || c.avgLine;

  return (
    <ChartCard
      className={className}
      title="Forma de pagamento"
      subtitle="Como o dinheiro entrou no período. Clique para ver os pagamentos."
    >
      {data.length === 0 ? (
        <ChartEmpty text="Sem pagamentos no período." height={220} />
      ) : (
        <div className="flex flex-col items-center gap-5 sm:flex-row xl:flex-col 2xl:flex-row">
          <div className="relative shrink-0" style={{ width: 184, height: 184 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="64%"
                  outerRadius="100%"
                  paddingAngle={data.length > 1 ? 3 : 0}
                  cornerRadius={5}
                  stroke={c.surface}
                  strokeWidth={2}
                  startAngle={90}
                  endAngle={-270}
                  style={{ cursor: "pointer", outline: "none" }}
                  onClick={(entry: any) => {
                    const m = entry?.method ?? entry?.payload?.method;
                    if (m) onSelect(m);
                  }}
                  onMouseEnter={(_: any, idx: number) => setActive(data[idx]?.method ?? null)}
                  onMouseLeave={() => setActive(null)}
                >
                  {data.map((d) => (
                    <Cell key={d.method} fill={colorOf(d.method)} fillOpacity={active && active !== d.method ? 0.35 : 1} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active: a, payload }: any) =>
                    a && payload?.length ? (
                      <TooltipBox title={payload[0].payload.name}>
                        <p className="text-mist-100 font-display text-sm">{moneyBR(payload[0].payload.value)}</p>
                        <p className="text-mist-500 mt-0.5">{pct(payload[0].payload.value, total)} do total</p>
                      </TooltipBox>
                    ) : null
                  }
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[10px] uppercase tracking-wider font-bold text-mist-500">Total</span>
              <span className="font-display text-lg text-mist-100">{moneyCompact(total)}</span>
            </div>
          </div>

          <ul className="w-full space-y-1.5">
            {data.map((d) => (
              <li key={d.method}>
                <button
                  type="button"
                  onClick={() => onSelect(d.method)}
                  onMouseEnter={() => setActive(d.method)}
                  onMouseLeave={() => setActive(null)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                    active === d.method ? "border-ink-500 bg-ink-700" : "border-transparent hover:bg-ink-700/60"
                  }`}
                >
                  <i className="h-3 w-3 shrink-0 rounded-full" style={{ background: colorOf(d.method) }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-mist-100">{d.name}</span>
                    <span className="block text-[11px] text-mist-500">
                      {d.count} pagamento{d.count > 1 ? "s" : ""}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-display text-sm text-mist-100">{moneyBR(d.value)}</span>
                    <span className="block text-[11px] text-mist-500">{pct(d.value, total)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ChartCard>
  );
}

/* ==========================================================================
   Panorama dos pedidos (barras empilhadas, sem biblioteca)
   ========================================================================== */

export interface Segment {
  key: string;
  label: string;
  count: number;
  /** Variável de cor do tema, ex.: "--c-success" */
  cssVar: string;
  onClick: () => void;
}

function StackedBar({ title, hint, segments }: { title: string; hint: string; segments: Segment[] }) {
  const total = segments.reduce((s, x) => s + x.count, 0);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <p className="text-sm font-bold text-mist-100">{title}</p>
        <p className="text-[11px] text-mist-500">{total} pedido{total === 1 ? "" : "s"}</p>
      </div>
      {total === 0 ? (
        <div className="h-3.5 rounded-full bg-ink-700" />
      ) : (
        <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-ink-700">
          {segments
            .filter((s) => s.count > 0)
            .map((s) => (
              <button
                key={s.key}
                type="button"
                title={`${s.label}: ${s.count} (${pct(s.count, total)})`}
                aria-label={`${s.label}: ${s.count}`}
                onClick={s.onClick}
                className="h-full transition-[filter] hover:brightness-110 first:rounded-l-full last:rounded-r-full"
                style={{ flexGrow: s.count, flexBasis: 0, background: `rgb(var(${s.cssVar}))` }}
              />
            ))}
        </div>
      )}
      <p className="text-[11px] text-mist-500 mt-2">{hint}</p>
      <ul className="mt-2 space-y-0.5">
        {segments.map((s) => (
          <li key={s.key}>
            <button
              type="button"
              onClick={s.onClick}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-ink-700/70"
            >
              <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `rgb(var(${s.cssVar}))` }} />
              <span className="min-w-0 flex-1 truncate text-xs text-mist-300">{s.label}</span>
              <span className="text-xs font-bold text-mist-100">{s.count}</span>
              <span className="w-9 text-right text-[11px] text-mist-500">{pct(s.count, total)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function OrdersOverview({
  payment,
  type,
  className = "",
}: {
  payment: Segment[];
  type: Segment[];
  className?: string;
}) {
  return (
    <ChartCard
      className={className}
      title="Panorama dos pedidos"
      subtitle="Pedidos feitos no período selecionado. Clique em uma barra ou item para ver a lista."
    >
      <div className="grid grid-cols-1 gap-7 md:grid-cols-2">
        <StackedBar
          title="Situação do pagamento"
          hint="Verde = quitado · Âmbar = pagou só uma parte · Vermelho = ainda não pagou nada."
          segments={payment}
        />
        <StackedBar title="Tipo de pedido" hint="Quantas locações e quantas vendas no período." segments={type} />
      </div>
    </ChartCard>
  );
}
