import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { OrderService } from "../../services/OrderService";
import { ProductService } from "../../services/ProductService";
import { ClientService } from "../../services/ClientService";
import {
  openPrintWindow,
  buildMeasuresHtml,
  downloadMeasuresPdf,
  buildPickingCardsHtml,
  PickingCardData,
} from "../../services/DocumentService";
import { exportTablePdf, ExportColumn } from "../../services/ExportService";
import { Client, Order, OrderItem, Product, PRODUCT_STATUS_LABELS } from "../../types";
import { searchKey } from "../../utils/text";
import { toYMD, todayYMD } from "../../utils/dates";
import { measureRows } from "../../utils/measures";
import { RangeCalendar } from "../../components/RangeCalendar";
import { ADJUSTABLE_STATUSES, Piece, adjustedKeys, orderPieces } from "../../utils/adjustments";
import { useAuth } from "../../hooks/useAuth";

function dateBR(v?: string) {
  if (!v) return "—";
  return v.split("-").reverse().join("/");
}

type DateKind = "evento" | "prova" | "retirada" | "devolucao";

/** Atalhos de período para "pedidos a entregar" (contam a partir de hoje). */
const PRESETS: { key: string; label: string; days?: number; months?: number }[] = [
  { key: "10d", label: "Próximos 10 dias", days: 10 },
  { key: "15d", label: "15 dias", days: 15 },
  { key: "1m", label: "1 mês", months: 1 },
  { key: "3m", label: "3 meses", months: 3 },
];

function presetRange(p: { days?: number; months?: number }): [string, string] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  if (p.days) end.setDate(end.getDate() + p.days);
  else if (p.months) end.setMonth(end.getMonth() + p.months);
  return [toYMD(start), toYMD(end)];
}

/** Pedido que já saiu da loja (ou acabou) não precisa mais ser separado. */
const DONE_STATUSES = ["retirado", "devolvido", "finalizado"];

function waLink(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10) return "";
  return `https://wa.me/${digits.length <= 11 ? "55" + digits : digits}`;
}

interface PickingCard {
  order: Order;
  phone: string;
  kinds: string[];
  items: { item: OrderItem; color?: string; brand?: string }[];
  sortKey: string;
}

interface Row {
  order: Order;
  item: OrderItem;
  clientPhone: string;
  time: string;
  orderNumber: string;
  clientName: string;
  productName: string;
  productCode: string;
  color: string;
  brand: string;
  productType: string;
  status: string;
  quantity: number;
  dateKind: string;
  date: string;
}

export default function PickingList() {
  const { user, can } = useAuth();
  const [saving, setSaving] = useState<string | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [clients, setClients] = useState<Client[]>([]);

  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [dateKinds, setDateKinds] = useState<Record<DateKind, boolean>>({
    evento: true,
    prova: true,
    retirada: true,
    devolucao: true,
  });
  const [searchParams] = useSearchParams();
  // Vem do dashboard: abre a lista já filtrada pelo pedido clicado.
  const [orderFilter, setOrderFilter] = useState(searchParams.get("buscar") || "");
  const [productType, setProductType] = useState("");
  const [nameFilter, setNameFilter] = useState("");
  const [codeFilter, setCodeFilter] = useState("");
  const [colorFilter, setColorFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [view, setView] = useState<"cartoes" | "tabela">("cartoes");
  const [showCalendar, setShowCalendar] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => OrderService.subscribeAll(setOrders), []);
  useEffect(() => ProductService.subscribeAll(setProducts), []);
  useEffect(() => ClientService.subscribeAll(setClients), []);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  function applyPreset(p: { days?: number; months?: number }) {
    const [a, b] = presetRange(p);
    setRangeStart(a);
    setRangeEnd(b);
    // "Pedidos a entregar" = data de retirada, e só os que ainda não saíram da loja.
    setDateKinds({ evento: false, prova: false, retirada: true, devolucao: false });
    setOnlyPending(true);
  }
  function clearPeriod() {
    setRangeStart("");
    setRangeEnd("");
    setOnlyPending(false);
    setDateKinds({ evento: true, prova: true, retirada: true, devolucao: true });
  }
  const activePreset = PRESETS.find((p) => {
    const [a, b] = presetRange(p);
    return a === rangeStart && b === rangeEnd;
  })?.key;

  function phoneOf(o: Order) {
    const c = clientById.get(o.clientId);
    return o.clientPhone || c?.whatsapp || c?.phone || "";
  }

  function inRange(date?: string) {
    if (!date) return false;
    if (rangeStart && date < rangeStart) return false;
    if (rangeEnd && date > rangeEnd) return false;
    return true;
  }

  const rows: Row[] = useMemo(() => {
    const result: Row[] = [];
    const kinds: { key: DateKind; label: string; field: keyof Order; timeField?: keyof Order }[] = [
      { key: "evento", label: "Evento", field: "eventDate" },
      { key: "prova", label: "Prova", field: "fittingDate", timeField: "fittingTime" },
      { key: "retirada", label: "Retirada", field: "pickupDate", timeField: "pickupTime" },
      { key: "devolucao", label: "Devolução", field: "returnDate", timeField: "returnTime" },
    ];

    orders
      .filter((o) => o.status !== "cancelado")
      .filter((o) => !onlyPending || !DONE_STATUSES.includes(o.status))
      .filter((o) => !orderFilter || searchKey(`${o.orderNumber} ${o.clientName}`).includes(searchKey(orderFilter)))
      .forEach((o) => {
        kinds.forEach(({ key, label, field, timeField }) => {
          if (!dateKinds[key]) return;
          const dateValue = o[field] as string | undefined;
          if (!dateValue) return;
          const hasRange = Boolean(rangeStart || rangeEnd);
          if (hasRange && !inRange(dateValue)) return;

          o.items.forEach((item) => {
            const product = productById.get(item.productId);
            if (productType && product?.productType !== productType) return;
            if (nameFilter && !searchKey(item.productName).includes(searchKey(nameFilter))) return;
            if (codeFilter && !item.internalCode.toLowerCase().includes(codeFilter.toLowerCase())) return;
            if (colorFilter && product?.color?.toLowerCase() !== colorFilter.toLowerCase()) return;
            if (brandFilter && product?.brand?.toLowerCase() !== brandFilter.toLowerCase()) return;
            if (statusFilter && product?.status !== statusFilter) return;

            result.push({
              order: o,
              item,
              clientPhone: phoneOf(o),
              time: (timeField && (o[timeField] as string | undefined)) || "",
              orderNumber: o.orderNumber,
              clientName: o.clientName,
              productName: item.productName,
              productCode: item.internalCode,
              color: product?.color || "—",
              brand: product?.brand || "—",
              productType: product?.productType || "—",
              status: product ? PRODUCT_STATUS_LABELS[product.status] : "—",
              quantity: item.quantity,
              dateKind: label,
              date: dateValue || "",
            });
          });
        });
      });

    return result.sort((a, b) => {
      const ka = `${a.date} ${a.time || "99:99"}`;
      const kb = `${b.date} ${b.time || "99:99"}`;
      return ka > kb ? 1 : ka < kb ? -1 : 0;
    });
  }, [orders, productById, clientById, rangeStart, rangeEnd, dateKinds, onlyPending, orderFilter, productType, nameFilter, codeFilter, colorFilter, brandFilter, statusFilter]);

  // Um cartão por pedido, com as peças que passaram nos filtros (já na ordem da data mais próxima).
  const cards: PickingCard[] = useMemo(() => {
    const map = new Map<string, PickingCard>();
    rows.forEach((r) => {
      let c = map.get(r.order.id);
      if (!c) {
        c = { order: r.order, phone: r.clientPhone, kinds: [], items: [], sortKey: `${r.date} ${r.time || "99:99"}` };
        map.set(r.order.id, c);
      }
      if (!c.kinds.includes(r.dateKind)) c.kinds.push(r.dateKind);
      if (!c.items.some((i) => i.item.internalCode === r.item.internalCode)) {
        const p = productById.get(r.item.productId);
        c.items.push({ item: r.item, color: p?.color || undefined, brand: p?.brand || undefined });
      }
    });
    return [...map.values()].sort((a, b) => (a.sortKey > b.sortKey ? 1 : a.sortKey < b.sortKey ? -1 : 0));
  }, [rows, productById]);

  const selectedCards = useMemo(() => cards.filter((c) => selected.has(c.order.id)), [cards, selected]);

  // Quantos pedidos há em cada dia (para o número no calendário), respeitando os tipos de data marcados.
  const dayCounts = useMemo(() => {
    const m = new Map<string, Set<string>>();
    const fields: [DateKind, keyof Order][] = [
      ["evento", "eventDate"],
      ["prova", "fittingDate"],
      ["retirada", "pickupDate"],
      ["devolucao", "returnDate"],
    ];
    orders
      .filter((o) => o.status !== "cancelado")
      .filter((o) => !onlyPending || !DONE_STATUSES.includes(o.status))
      .forEach((o) =>
        fields.forEach(([k, f]) => {
          const d = o[f] as string | undefined;
          if (!d || !dateKinds[k]) return;
          if (!m.has(d)) m.set(d, new Set());
          m.get(d)!.add(o.id);
        })
      );
    return new Map([...m.entries()].map(([d, set]) => [d, set.size]));
  }, [orders, dateKinds, onlyPending]);

  /** Situação do ajuste de um pedido: todas as peças e quais já foram marcadas. */
  function adjustInfo(o: Order) {
    const pieces = orderPieces(o, productById);
    const done = adjustedKeys(o, pieces);
    return { pieces, done, count: pieces.filter((p) => done.has(p.key)).length };
  }

  function canAdjust(o: Order) {
    // Sem os produtos carregados não dá para saber os componentes de cada peça.
    return can("orders", "edit") && products.length > 0 && ADJUSTABLE_STATUSES.includes(o.status) && saving !== o.id;
  }

  async function markPieces(o: Order, list: Piece[], value: boolean) {
    setSaving(o.id);
    try {
      await OrderService.setPiecesAdjusted(o.id, list.map((p) => p.key), value, productById, { id: user!.id, name: user!.name });
    } catch (err: any) {
      alert(err.message || "Não foi possível salvar o ajuste.");
    } finally {
      setSaving(null);
    }
  }

  function toggleCard(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleAllCards() {
    setSelected(selectedCards.length === cards.length ? new Set() : new Set(cards.map((c) => c.order.id)));
  }
  function printCards(list: PickingCard[]) {
    if (list.length === 0) return;
    const data: PickingCardData[] = list.map(({ order, phone, kinds, items }) => {
      const info = adjustInfo(order);
      return {
        order,
        phone,
        kinds,
        items: items.map((i) => ({
          ...i,
          pieces: info.pieces
            .filter((p) => p.internalCode === i.item.internalCode)
            .map((p) => ({ label: p.label, done: info.done.has(p.key) })),
        })),
        adjust: { done: info.count, total: info.pieces.length },
      };
    });
    openPrintWindow(buildPickingCardsHtml(data), "Lista de separação");
  }

  const productTypes = useMemo(() => [...new Set(products.map((p) => p.productType).filter(Boolean))], [products]);
  const colors = useMemo(() => [...new Set(products.map((p) => p.color).filter(Boolean))], [products]);
  const brands = useMemo(() => [...new Set(products.map((p) => p.brand).filter(Boolean))], [products]);

  const columns: ExportColumn[] = [
    { key: "date", label: "Data", width: 0.9 },
    { key: "dateKind", label: "Tipo", width: 0.9 },
    { key: "orderNumber", label: "Pedido", width: 0.9 },
    { key: "clientName", label: "Cliente", width: 1.4 },
    { key: "clientPhone", label: "Telefone", width: 1.1 },
    { key: "productName", label: "Produto", width: 1.6 },
    { key: "productCode", label: "Código", width: 0.9 },
    { key: "color", label: "Cor", width: 0.8 },
    { key: "brand", label: "Marca", width: 0.9 },
    { key: "quantity", label: "Qtd.", width: 0.5 },
    { key: "status", label: "Status", width: 1 },
    { key: "adjust", label: "Ajuste", width: 1.2 },
  ];

  /** Peças de uma linha da tabela, com o texto do selo e o status a mostrar. */
  function lineAdjust(r: Row) {
    const info = adjustInfo(r.order);
    const pieces = info.pieces.filter((p) => p.internalCode === r.productCode);
    const missing = pieces.filter((p) => !info.done.has(p.key));
    const ready = pieces.length > 0 && missing.length === 0;
    return {
      pieces,
      ready,
      adjust: ready ? "AJUSTADO" : `FALTA AJUSTAR${missing.length < pieces.length ? ` (${missing.length} de ${pieces.length})` : ""}`,
      // Pronto na loja: depois que o pedido sai, volta a valer o status do estoque.
      status: ready && ADJUSTABLE_STATUSES.includes(r.order.status) ? "Pronto para retirada" : r.status,
    };
  }

  function exportRows() {
    return rows.map((row) => {
      const { order: _order, item: _item, ...r } = row;
      const { adjust, status } = lineAdjust(row);
      return { ...r, date: dateBR(r.date), adjust, status };
    });
  }

  function handlePrint() {
    const html = `
      <h1 style="font-family:Georgia,serif;text-align:center;">Lista de separação — RIKVEN Sistemas</h1>
      <p style="text-align:center;color:#666;font-size:12px;">${rows.length} item(ns)</p>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead><tr>${columns.map((c) => `<th style="text-align:left;border-bottom:1px solid #ccc;padding:4px;">${c.label}</th>`).join("")}</tr></thead>
        <tbody>
          ${exportRows()
            .map((r) => `<tr>${columns.map((c) => `<td style="padding:4px;border-bottom:1px solid #eee;">${(r as any)[c.key]}</td>`).join("")}</tr>`)
            .join("")}
        </tbody>
      </table>`;
    openPrintWindow(html, "Lista de separação");
  }

  // Pedidos (e peças) que aparecem na lista filtrada — usados para imprimir/exportar só as medidas.
  function ordersForMeasures(): Order[] {
    const shown = new Set(rows.map((r) => `${r.orderNumber}|${r.productCode}`));
    return orders
      .filter((o) => o.status !== "cancelado")
      .map((o) => ({ ...o, items: o.items.filter((i) => shown.has(`${o.orderNumber}|${i.internalCode}`)) }))
      .filter((o) => o.items.some((i) => i.measures && i.measures.length > 0))
      .sort((a, b) => ((a.pickupDate || a.eventDate || "") > (b.pickupDate || b.eventDate || "") ? 1 : -1));
  }
  function handlePrintMeasures() {
    openPrintWindow(buildMeasuresHtml(ordersForMeasures()), "Medidas dos pedidos");
  }
  function handleExportMeasures() {
    downloadMeasuresPdf(ordersForMeasures(), `medidas-${Date.now()}.pdf`);
  }

  function handleExportPdf() {
    exportTablePdf("Lista de separação — RIKVEN Sistemas", columns, exportRows(), `lista-separacao-${Date.now()}.pdf`, [
      `${rows.length} item(ns) no período selecionado`,
    ]);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl text-mist-100">Lista de separação</h1>
        <p className="text-sm text-mist-500">O que precisa ser separado, por período e tipo de data.</p>
      </div>

      <div className="card p-4 space-y-3">
        <div>
          <label>Pedidos para entregar nos próximos…</label>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                className={activePreset === p.key ? "btn-primary" : "btn-secondary"}
                onClick={() => applyPreset(p)}
              >
                {p.label}
              </button>
            ))}
            <button type="button" className={showCalendar ? "btn-primary" : "btn-secondary"} onClick={() => setShowCalendar((v) => !v)}>
              📅 Calendário
            </button>
            {(rangeStart || rangeEnd || onlyPending) && (
              <button type="button" className="btn-ghost" onClick={clearPeriod}>
                Limpar período
              </button>
            )}
          </div>
          <p className="text-xs text-mist-500 mt-2">
            Os atalhos contam a partir de hoje ({dateBR(todayYMD())}), pela data de <b>retirada</b>, só com pedidos que ainda não foram retirados.
            Você pode mudar isso nas opções abaixo.
          </p>
        </div>
        {showCalendar && (
          <RangeCalendar
            start={rangeStart}
            end={rangeEnd}
            counts={dayCounts}
            onChange={(a, b) => {
              setRangeStart(a);
              setRangeEnd(b);
            }}
          />
        )}
      </div>

      <div className="card p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label>Período — de</label>
            <input type="date" value={rangeStart} onChange={(e) => setRangeStart(e.target.value)} />
          </div>
          <div>
            <label>Período — até</label>
            <input type="date" value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} />
          </div>
          <div>
            <label>Tipo de produto</label>
            <select value={productType} onChange={(e) => setProductType(e.target.value)}>
              <option value="">Todos</option>
              {productTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Status do produto</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(PRODUCT_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Pedido ou cliente</label>
            <input placeholder="Ex.: DS-000123 ou nome" value={orderFilter} onChange={(e) => setOrderFilter(e.target.value)} />
          </div>
          <div>
            <label>Nome do produto</label>
            <input value={nameFilter} onChange={(e) => setNameFilter(e.target.value)} />
          </div>
          <div>
            <label>Código</label>
            <input value={codeFilter} onChange={(e) => setCodeFilter(e.target.value)} />
          </div>
          <div>
            <label>Cor</label>
            <select value={colorFilter} onChange={(e) => setColorFilter(e.target.value)}>
              <option value="">Todas</option>
              {colors.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Marca</label>
            <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
              <option value="">Todas</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label>Considerar como data</label>
          <div className="flex gap-4 flex-wrap">
            {(["evento", "prova", "retirada", "devolucao"] as DateKind[]).map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm text-mist-100 normal-case">
                <input
                  type="checkbox"
                  className="!w-auto"
                  checked={dateKinds[k]}
                  onChange={(e) => setDateKinds({ ...dateKinds, [k]: e.target.checked })}
                />
                {k === "evento" ? "Evento" : k === "prova" ? "Prova" : k === "retirada" ? "Retirada" : "Devolução"}
              </label>
            ))}
            <label className="flex items-center gap-2 text-sm text-mist-100 normal-case">
              <input type="checkbox" className="!w-auto" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
              Só pedidos ainda não retirados
            </label>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg overflow-hidden border border-silver-soft">
          <button
            type="button"
            className={`px-4 py-2 text-sm font-semibold ${view === "cartoes" ? "bg-diamond text-on-diamond" : "bg-ink-800 text-mist-100"}`}
            onClick={() => setView("cartoes")}
          >
            Cartões por pedido
          </button>
          <button
            type="button"
            className={`px-4 py-2 text-sm font-semibold ${view === "tabela" ? "bg-diamond text-on-diamond" : "bg-ink-800 text-mist-100"}`}
            onClick={() => setView("tabela")}
          >
            Tabela
          </button>
        </div>
        <span className="text-sm text-mist-500">
          {cards.length} pedido(s) · {rows.length} linha(s)
        </span>
      </div>

      {view === "cartoes" ? (
        <>
          <div className="flex flex-wrap gap-2 items-center">
            <button className="btn-secondary" onClick={toggleAllCards} disabled={cards.length === 0}>
              {selectedCards.length === cards.length && cards.length > 0 ? "Desmarcar todos" : "Selecionar todos"}
            </button>
            <button className="btn-primary" onClick={() => printCards(selectedCards)} disabled={selectedCards.length === 0}>
              🖨 Imprimir selecionados ({selectedCards.length})
            </button>
            <button className="btn-secondary" onClick={() => printCards(cards)} disabled={cards.length === 0}>
              Imprimir todos ({cards.length})
            </button>
            <span className="text-xs text-mist-500">
              1 pedido = folha inteira · 2 ou mais = vários quadradinhos por folha A4.
            </span>
          </div>

          {cards.length === 0 ? (
            <div className="card p-8 text-center text-mist-500">Nenhum pedido para os filtros selecionados.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {cards.map((c) => {
                const o = c.order;
                const isSel = selected.has(o.id);
                const wa = waLink(c.phone);
                const dates: [string, string | undefined, string | undefined][] = [
                  ["Retirada", o.pickupDate, o.pickupTime],
                  ["Prova", o.fittingDate, o.fittingTime],
                  ["Evento", o.eventDate, undefined],
                  ["Devolução", o.returnDate, o.returnTime],
                ];
                return (
                  <div key={o.id} className={`card p-4 space-y-3 ${isSel ? "ring-2 ring-diamond/60" : ""}`}>
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="!w-auto mt-1"
                        checked={isSel}
                        onChange={() => toggleCard(o.id)}
                        aria-label={`Selecionar pedido ${o.orderNumber}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-display text-lg text-mist-100 leading-tight">{o.clientName}</div>
                        <div className="text-xs text-diamond">{o.orderNumber}</div>
                        <div className="text-sm mt-1">
                          📞{" "}
                          {c.phone ? (
                            wa ? (
                              <a href={wa} target="_blank" rel="noreferrer" className="text-diamond hover:underline">
                                {c.phone}
                              </a>
                            ) : (
                              c.phone
                            )
                          ) : (
                            <span className="text-mist-500">sem telefone</span>
                          )}
                        </div>
                      </div>
                      <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => printCards([c])} title="Imprimir só este pedido">
                        🖨
                      </button>
                    </div>

                    {(() => {
                      const info = adjustInfo(o);
                      const all = info.count === info.pieces.length;
                      return (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`badge ${all ? "bg-success/15 text-success" : "bg-warn/15 text-warn"}`}>
                            {all ? "✔ Ajustado · pronto para retirada" : `Falta ajustar ${info.pieces.length - info.count} de ${info.pieces.length}`}
                          </span>
                          {!all && canAdjust(o) && (
                            <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={() => markPieces(o, info.pieces, true)}>
                              Marcar todas
                            </button>
                          )}
                          {o.status === "orcamento" && <span className="text-xs text-mist-500">Confirme o pedido para marcar.</span>}
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      {dates
                        .filter(([, d]) => d)
                        .map(([label, d, t]) => (
                          <div key={label} className={c.kinds.includes(label) ? "text-mist-100 font-bold" : "text-mist-500"}>
                            {label}: {dateBR(d)}
                            {t ? ` ${t}` : ""}
                          </div>
                        ))}
                    </div>

                    <div className="space-y-3">
                      {c.items.map(({ item, color, brand }) => {
                        const meta = [color, brand, item.components && item.components.length > 0 ? item.components.join(", ") : ""].filter(Boolean);
                        return (
                          <div key={item.internalCode} className="border-t border-ink-600 pt-2">
                            <div className="text-sm text-mist-100">
                              <b>{item.productName}</b> <span className="text-mist-500 text-xs">({item.internalCode})</span>
                              {item.quantity > 1 && <b> × {item.quantity}</b>}
                            </div>
                            {meta.length > 0 && <div className="text-xs text-mist-500">{meta.join(" · ")}</div>}
                            {(() => {
                              const info = adjustInfo(o);
                              return info.pieces
                                .filter((p) => p.internalCode === item.internalCode)
                                .map((p) => (
                                  <label key={p.key} className="flex items-center gap-2 mt-1 text-sm text-mist-100 normal-case">
                                    <input
                                      type="checkbox"
                                      className="!w-auto"
                                      checked={info.done.has(p.key)}
                                      disabled={!canAdjust(o)}
                                      onChange={(e) => markPieces(o, [p], e.target.checked)}
                                    />
                                    <span>{p.label}</span>
                                    <span className={`text-xs ${info.done.has(p.key) ? "text-success" : "text-warn"}`}>
                                      {info.done.has(p.key) ? "ajustado" : "falta ajustar"}
                                    </span>
                                  </label>
                                ));
                            })()}
                            {item.measureKind &&
                              (item.measures || []).map((m, idx, arr) => {
                                const mr = measureRows(item.measureKind!, m);
                                if (mr.length === 0) return null;
                                return (
                                  <div key={idx} className="mt-1">
                                    {arr.length > 1 && <div className="text-[11px] font-bold text-mist-300">Unidade {idx + 1} de {arr.length}</div>}
                                    <table className="w-full text-xs">
                                      <tbody>
                                        {mr.map((r) => (
                                          <tr key={r.label} className="border-b border-ink-700/60">
                                            <td className="py-0.5 pr-2 text-mist-500 w-1/2">{r.label}</td>
                                            <td className="py-0.5 font-bold text-mist-100">{r.value}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                );
                              })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={handlePrint}>
              Imprimir
            </button>
            <button className="btn-secondary" onClick={handleExportPdf}>
              Exportar PDF
            </button>
            <button className="btn-secondary" onClick={handlePrintMeasures} title="Imprime só as medidas dos itens filtrados">
              Imprimir medidas
            </button>
            <button className="btn-secondary" onClick={handleExportMeasures} title="PDF só com as medidas dos itens filtrados">
              Exportar medidas (PDF)
            </button>
          </div>

      <div className="card overflow-x-auto">
        <table className="table-shell">
          <thead>
            <tr>
              <th>Data</th>
              <th>Tipo</th>
              <th>Pedido</th>
              <th>Cliente</th>
              <th>Telefone</th>
              <th>Produto</th>
              <th>Cor</th>
              <th>Marca</th>
              <th>Qtd.</th>
              <th>Status</th>
              <th>Ajuste</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx}>
                <td>{dateBR(r.date)}</td>
                <td>{r.dateKind}</td>
                <td className="text-diamond">{r.orderNumber}</td>
                <td>{r.clientName}</td>
                <td className="whitespace-nowrap">{r.clientPhone || "—"}</td>
                <td>
                  {r.productName} <span className="text-mist-500 text-xs">({r.productCode})</span>
                </td>
                <td>{r.color}</td>
                <td>{r.brand}</td>
                <td>{r.quantity}</td>
                <td>{lineAdjust(r).status}</td>
                <td className="whitespace-nowrap">
                  {(() => {
                    const line = lineAdjust(r);
                    return (
                      <label className="flex items-center gap-2 text-xs normal-case">
                        <input
                          type="checkbox"
                          className="!w-auto"
                          checked={line.ready}
                          disabled={!canAdjust(r.order)}
                          onChange={(e) => markPieces(r.order, line.pieces, e.target.checked)}
                        />
                        <span className={line.ready ? "text-success" : "text-warn"}>{line.adjust}</span>
                      </label>
                    );
                  })()}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={11} className="text-center text-mist-500 py-8">
                  Nenhum item para os filtros selecionados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
        </>
      )}
    </div>
  );
}
