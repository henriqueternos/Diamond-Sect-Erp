import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OrderService } from "../../services/OrderService";
import { ProductService } from "../../services/ProductService";
import { ClientService } from "../../services/ClientService";
import { CashFlowService } from "../../services/CashFlowService";
import { ExpenseService } from "../../services/ExpenseService";
import { exportTableExcel, exportTablePdf, ExportColumn } from "../../services/ExportService";
import { openPrintWindow } from "../../services/DocumentService";
import { Modal } from "../../components/Modal";
import {
  Client,
  Order,
  OrderStatus,
  OrderType,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PaymentMethod,
  Product,
  PRODUCT_STATUS_LABELS,
  CashRegister,
  Expense,
  EXPENSE_CATEGORY_LABELS,
} from "../../types";
import { orderNetTotal } from "../../utils/orderTotals";

interface DrillRow {
  label: string;
  sub?: string;
  value: string;
  onOpen?: () => void;
  openLabel?: string;
  onOpenSecondary?: { label: string; onClick: () => void };
}
interface DrillDown {
  title: string;
  subtitle?: string;
  rows: DrillRow[];
}

function money(v: number) {
  return (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function dateBR(v?: string) {
  if (!v) return "—";
  return v.split("-").reverse().join("/");
}

interface ReportRow {
  orderId: string;
  orderNumber: string;
  clientName: string;
  clientCpf: string;
  clientPhone: string;
  productName: string;
  productCode: string;
  productStatus: string;
  quantity: number;
  sellerName: string;
  type: OrderType;
  status: OrderStatus;
  orderDate: string;
  eventDate?: string;
  fittingDate?: string;
  pickupDate?: string;
  returnDate?: string;
  totalValue: number;
  amountPaid: number;
  openValue: number;
  paymentMethod: PaymentMethod;
  discount: number;
  surcharge: number;
  creditUsed: number;
}

export default function Reports() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [cashRegs, setCashRegs] = useState<CashRegister[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [drillDown, setDrillDown] = useState<DrillDown | null>(null);

  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [productId, setProductId] = useState("");
  const [sellerName, setSellerName] = useState("");
  const [clientId, setClientId] = useState("");
  const [type, setType] = useState<"" | OrderType>("");
  const [status, setStatus] = useState<"" | OrderStatus>("");
  const [paymentMethod, setPaymentMethod] = useState<"" | PaymentMethod>("");
  const [eventDate, setEventDate] = useState("");
  const [fittingDate, setFittingDate] = useState("");
  const [pickupDate, setPickupDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [productStatus, setProductStatus] = useState("");

  useEffect(() => OrderService.subscribeAll(setOrders), []);
  useEffect(() => ProductService.subscribeAll(setProducts), []);
  useEffect(() => ClientService.subscribeAll(setClients), []);
  useEffect(() => CashFlowService.subscribeAll(setCashRegs), []);
  useEffect(() => ExpenseService.subscribeAll(setExpenses), []);

  const expenseRows = useMemo(
    () => expenses.filter((e) => (!rangeStart || e.date >= rangeStart) && (!rangeEnd || e.date <= rangeEnd)),
    [expenses, rangeStart, rangeEnd]
  );
  const expenseTotal = expenseRows.reduce((s, e) => s + e.amount, 0);

  // Resumo do Caixa, respeitando o mesmo período (Data inicial/final) do
  // restante do relatório — para dar uma visão financeira completa, não só
  // de pedidos.
  const cashRows = useMemo(() => {
    return cashRegs
      .filter((r) => (!rangeStart || r.date >= rangeStart) && (!rangeEnd || r.date <= rangeEnd))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [cashRegs, rangeStart, rangeEnd]);

  const cashSummary = useMemo(() => {
    const openingSum = cashRows.reduce((s, r) => s + r.openingBalance, 0);
    const manualIn = cashRows.reduce((s, r) => s + r.entries.filter((e) => e.type === "entrada").reduce((a, e) => a + e.amount, 0), 0);
    const out = cashRows.reduce(
      (s, r) => s + r.entries.filter((e) => e.type === "saida" || e.type === "sangria").reduce((a, e) => a + e.amount, 0),
      0
    );
    const systemIn = cashRows.filter((r) => r.status === "fechado").reduce((s, r) => s + (r.closingSystemInflow || 0), 0);
    const closedFinal = cashRows.filter((r) => r.status === "fechado").reduce((s, r) => s + (r.closingBalance || 0), 0);
    const openCount = cashRows.filter((r) => r.status === "aberto").length;
    return { openingSum, manualIn, out, systemIn, closedFinal, openCount };
  }, [cashRows]);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const sellers = useMemo(() => [...new Set(orders.map((o) => o.sellerName).filter(Boolean))] as string[], [orders]);

  const rows: ReportRow[] = useMemo(() => {
    const result: ReportRow[] = [];
    orders.forEach((o) => {
      // Pedido cancelado não conta em nenhum total/relatório — a não ser que
      // alguém filtre especificamente por "Cancelado", para fins de auditoria.
      if (o.status === "cancelado" && status !== "cancelado") return;
      if (rangeStart && o.orderDate < rangeStart) return;
      if (rangeEnd && o.orderDate > rangeEnd) return;
      if (sellerName && o.sellerName !== sellerName) return;
      if (clientId && o.clientId !== clientId) return;
      if (type && o.type !== type) return;
      if (status && o.status !== status) return;
      if (paymentMethod && o.paymentMethod !== paymentMethod) return;
      if (eventDate && o.eventDate !== eventDate) return;
      if (fittingDate && o.fittingDate !== fittingDate) return;
      if (pickupDate && o.pickupDate !== pickupDate) return;
      if (returnDate && o.returnDate !== returnDate) return;

      o.items.forEach((item) => {
        if (productId && item.productId !== productId) return;
        const product = productById.get(item.productId);
        if (productStatus && product?.status !== productStatus) return;

        result.push({
          orderId: o.id,
          orderNumber: o.orderNumber,
          clientName: o.clientName,
          clientCpf: o.clientCpf,
          clientPhone: o.clientPhone,
          productName: item.productName,
          productCode: item.internalCode,
          productStatus: product ? PRODUCT_STATUS_LABELS[product.status] : "—",
          quantity: item.quantity,
          sellerName: o.sellerName || "—",
          type: o.type,
          status: o.status,
          orderDate: o.orderDate,
          eventDate: o.eventDate,
          fittingDate: o.fittingDate,
          pickupDate: o.pickupDate,
          returnDate: o.returnDate,
          totalValue: orderNetTotal(o),
          amountPaid: o.amountPaid,
          openValue: o.openValue,
          paymentMethod: o.paymentMethod,
          discount: o.discount,
          surcharge: o.surcharge,
          creditUsed: o.creditUsed,
        });
      });
    });
    return result;
  }, [
    orders,
    productById,
    rangeStart,
    rangeEnd,
    productId,
    sellerName,
    clientId,
    type,
    status,
    paymentMethod,
    eventDate,
    fittingDate,
    pickupDate,
    returnDate,
    productStatus,
  ]);

  const distinctOrderIds = new Set(rows.map((r) => r.orderId));
  const totalSold = [...distinctOrderIds]
    .map((id) => orders.find((o) => o.id === id)!)
    .filter((o) => o.type === "venda")
    .reduce((s, o) => s + orderNetTotal(o), 0);
  const totalRented = [...distinctOrderIds]
    .map((id) => orders.find((o) => o.id === id)!)
    .filter((o) => o.type === "locacao")
    .reduce((s, o) => s + orderNetTotal(o), 0);
  const totalValueSum = [...distinctOrderIds].reduce((s, id) => s + orderNetTotal(orders.find((o) => o.id === id)!), 0);
  const totalReceived = [...distinctOrderIds].reduce((s, id) => s + orders.find((o) => o.id === id)!.amountPaid, 0);
  const totalOpen = [...distinctOrderIds].reduce((s, id) => s + orders.find((o) => o.id === id)!.openValue, 0);
  const totalProductsQty = rows.reduce((s, r) => s + r.quantity, 0);

  const rentalAgg = new Map<string, number>();
  rows.forEach((r) => rentalAgg.set(r.productName, (rentalAgg.get(r.productName) || 0) + r.quantity));
  const topProduct = [...rentalAgg.entries()].sort((a, b) => b[1] - a[1])[0];

  const sellerAgg = new Map<string, number>();
  [...distinctOrderIds].forEach((id) => {
    const o = orders.find((x) => x.id === id)!;
    sellerAgg.set(o.sellerName || "—", (sellerAgg.get(o.sellerName || "—") || 0) + 1);
  });
  const topSeller = [...sellerAgg.entries()].sort((a, b) => b[1] - a[1])[0];

  const distinctOrdersList = [...distinctOrderIds].map((id) => orders.find((o) => o.id === id)!);

  function orderDrillRow(o: Order, valueLabel: string): DrillRow {
    return {
      label: `${o.orderNumber} — ${o.clientName}`,
      sub: `${ORDER_STATUS_LABELS[o.status]} · ${dateBR(o.orderDate)}`,
      value: valueLabel,
      onOpen: () => navigate(`/pedidos?buscar=${encodeURIComponent(o.orderNumber)}`),
      openLabel: "Abrir pedido",
      onOpenSecondary: { label: "Abrir cliente", onClick: () => navigate(`/clientes?buscar=${encodeURIComponent(o.clientName)}`) },
    };
  }

  function openOrdersDrill(title: string, list: Order[], valueFn: (o: Order) => number) {
    setDrillDown({
      title,
      subtitle: `${list.length} pedido(s) no período e filtros atuais`,
      rows: list.length
        ? list.map((o) => orderDrillRow(o, money(valueFn(o))))
        : [{ label: "Nenhum pedido contribui para este valor.", value: "" }],
    });
  }

  function openProductsDrill() {
    const sorted = [...rentalAgg.entries()].sort((a, b) => b[1] - a[1]);
    setDrillDown({
      title: "Produtos envolvidos",
      subtitle: `${sorted.length} produto(s) distinto(s), ${totalProductsQty} peça(s) no total`,
      rows: sorted.map(([name, qty]) => ({
        label: name,
        value: `${qty}x`,
        onOpen: () => navigate(`/estoque?buscar=${encodeURIComponent(name)}`),
        openLabel: "Abrir no estoque",
      })),
    });
  }

  function openSellerDrill(seller: string) {
    const list = distinctOrdersList.filter((o) => (o.sellerName || "—") === seller);
    setDrillDown({
      title: `Pedidos de ${seller}`,
      subtitle: `${list.length} pedido(s)`,
      rows: list.map((o) => orderDrillRow(o, money(orderNetTotal(o)))),
    });
  }

  function openCashDrill(title: string, valueFn: (r: CashRegister) => number) {
    setDrillDown({
      title,
      subtitle: `${cashRows.length} caixa(s) no período`,
      rows: cashRows.length
        ? cashRows.map((r) => ({
            label: `Caixa de ${dateBR(r.date)}`,
            sub: `Status: ${r.status}${r.status === "fechado" ? ` · fechado por ${r.closedByName || "—"}` : ` · aberto por ${r.openedByName || "—"}`}`,
            value: money(valueFn(r)),
            onOpen: () => navigate(`/caixa?data=${r.date}`),
            openLabel: "Abrir no Caixa",
          }))
        : [{ label: "Nenhum caixa no período selecionado.", value: "" }],
    });
  }

  function openExpenseDrill() {
    setDrillDown({
      title: "Despesas no período",
      subtitle: `${expenseRows.length} lançamento(s)`,
      rows: expenseRows.length
        ? expenseRows.map((e) => ({
            label: e.description || EXPENSE_CATEGORY_LABELS[e.category],
            sub: `${EXPENSE_CATEGORY_LABELS[e.category]} · ${dateBR(e.date)}`,
            value: money(e.amount),
            onOpen: () => navigate(`/despesas?mes=${e.date.slice(0, 7)}`),
            openLabel: "Abrir em Despesas",
          }))
        : [{ label: "Nenhuma despesa no período selecionado.", value: "" }],
    });
  }

  const columns: ExportColumn[] = [
    { key: "orderNumber", label: "Pedido", width: 1.1 },
    { key: "clientName", label: "Cliente", width: 1.6 },
    { key: "clientCpf", label: "CPF", width: 1.2 },
    { key: "productName", label: "Produto", width: 1.6 },
    { key: "productCode", label: "Código", width: 1 },
    { key: "quantity", label: "Qtd.", width: 0.6 },
    { key: "sellerName", label: "Vendedor", width: 1.2 },
    { key: "type", label: "Tipo", width: 0.9 },
    { key: "status", label: "Status", width: 1.2 },
    { key: "orderDate", label: "Data pedido", width: 1 },
    { key: "totalValue", label: "Valor total", width: 1 },
    { key: "amountPaid", label: "Pago", width: 1 },
    { key: "openValue", label: "Em aberto", width: 1 },
    { key: "paymentMethod", label: "Pagamento", width: 1.2 },
  ];

  function exportRows() {
    return rows.map((r) => ({
      ...r,
      type: r.type === "venda" ? "Venda" : "Locação",
      status: ORDER_STATUS_LABELS[r.status],
      orderDate: dateBR(r.orderDate),
      totalValue: money(r.totalValue),
      amountPaid: money(r.amountPaid),
      openValue: money(r.openValue),
      paymentMethod: PAYMENT_METHOD_LABELS[r.paymentMethod],
    }));
  }

  function handlePrint() {
    const html = `
      <h1 style="font-family:Georgia,serif;text-align:center;">Relatório — RIKVEN Sistemas</h1>
      <p style="text-align:center;color:#666;font-size:12px;">${rows.length} item(ns) · ${distinctOrderIds.size} pedido(s)</p>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead><tr>${columns.map((c) => `<th style="text-align:left;border-bottom:1px solid #ccc;padding:4px;">${c.label}</th>`).join("")}</tr></thead>
        <tbody>
          ${exportRows()
            .map(
              (r) =>
                `<tr>${columns.map((c) => `<td style="padding:4px;border-bottom:1px solid #eee;">${(r as any)[c.key]}</td>`).join("")}</tr>`
            )
            .join("")}
        </tbody>
      </table>`;
    openPrintWindow(html, "Relatório RIKVEN Sistemas");
  }

  function handleExportPdf() {
    exportTablePdf("Relatório — RIKVEN Sistemas", columns, exportRows(), `relatorio-${Date.now()}.pdf`, [
      `${rows.length} item(ns) · ${distinctOrderIds.size} pedido(s) · Total: ${money(totalValueSum)}`,
    ]);
  }

  function handleExportExcel() {
    exportTableExcel(`relatorio-${Date.now()}.xlsx`, "Relatório", columns, exportRows());
  }

  function clearFilters() {
    setRangeStart("");
    setRangeEnd("");
    setProductId("");
    setSellerName("");
    setClientId("");
    setType("");
    setStatus("");
    setPaymentMethod("");
    setEventDate("");
    setFittingDate("");
    setPickupDate("");
    setReturnDate("");
    setProductStatus("");
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl text-mist-100">Central de relatórios</h1>
        <p className="text-sm text-mist-500">Combine quantos filtros quiser — os resultados atualizam na hora.</p>
      </div>

      <div className="card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label>Data inicial (pedido)</label>
          <input type="date" value={rangeStart} onChange={(e) => setRangeStart(e.target.value)} />
        </div>
        <div>
          <label>Data final (pedido)</label>
          <input type="date" value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} />
        </div>
        <div>
          <label>Produto</label>
          <select value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">Todos os produtos</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Vendedor</label>
          <select value={sellerName} onChange={(e) => setSellerName(e.target.value)}>
            <option value="">Todos os vendedores</option>
            {sellers.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Cliente</label>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Todos os clientes</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Tipo</label>
          <select value={type} onChange={(e) => setType(e.target.value as any)}>
            <option value="">Venda ou locação</option>
            <option value="venda">Venda</option>
            <option value="locacao">Locação</option>
          </select>
        </div>
        <div>
          <label>Status do pedido</label>
          <select value={status} onChange={(e) => setStatus(e.target.value as any)}>
            <option value="">Todos</option>
            {Object.entries(ORDER_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Forma de pagamento</label>
          <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as any)}>
            <option value="">Todas</option>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Data do evento</label>
          <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
        </div>
        <div>
          <label>Data da prova</label>
          <input type="date" value={fittingDate} onChange={(e) => setFittingDate(e.target.value)} />
        </div>
        <div>
          <label>Data da retirada</label>
          <input type="date" value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} />
        </div>
        <div>
          <label>Data da devolução</label>
          <input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
        </div>
        <div>
          <label>Disponibilidade do produto</label>
          <select value={productStatus} onChange={(e) => setProductStatus(e.target.value)}>
            <option value="">Qualquer status</option>
            {Object.entries(PRODUCT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <button className="btn-ghost text-xs" onClick={clearFilters}>
            Limpar filtros
          </button>
        </div>
      </div>

      <p className="text-[11px] text-mist-500">Clique em qualquer valor abaixo para ver de onde ele veio, com atalho direto para o registro.</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className="card p-3 cursor-pointer hover:border-diamond/40"
          onClick={() => openOrdersDrill("Pedidos encontrados", distinctOrdersList, (o) => orderNetTotal(o))}
        >
          <p className="text-xs text-mist-500">Pedidos encontrados</p>
          <p className="text-xl font-display">{distinctOrderIds.size}</p>
        </div>
        <div
          className="card p-3 cursor-pointer hover:border-diamond/40"
          onClick={() => openOrdersDrill("Total vendido", distinctOrdersList.filter((o) => o.type === "venda"), (o) => orderNetTotal(o))}
        >
          <p className="text-xs text-mist-500">Total vendido</p>
          <p className="text-xl font-display text-champagne">{money(totalSold)}</p>
        </div>
        <div
          className="card p-3 cursor-pointer hover:border-diamond/40"
          onClick={() => openOrdersDrill("Total locado", distinctOrdersList.filter((o) => o.type === "locacao"), (o) => orderNetTotal(o))}
        >
          <p className="text-xs text-mist-500">Total locado</p>
          <p className="text-xl font-display text-diamond">{money(totalRented)}</p>
        </div>
        <div
          className="card p-3 cursor-pointer hover:border-diamond/40"
          onClick={() => openOrdersDrill("Valor total", distinctOrdersList, (o) => orderNetTotal(o))}
        >
          <p className="text-xs text-mist-500">Valor total</p>
          <p className="text-xl font-display">{money(totalValueSum)}</p>
        </div>
        <div
          className="card p-3 cursor-pointer hover:border-diamond/40"
          onClick={() => openOrdersDrill("Valor recebido", distinctOrdersList.filter((o) => o.amountPaid > 0), (o) => o.amountPaid)}
        >
          <p className="text-xs text-mist-500">Valor recebido</p>
          <p className="text-xl font-display text-success">{money(totalReceived)}</p>
        </div>
        <div
          className="card p-3 cursor-pointer hover:border-diamond/40"
          onClick={() => openOrdersDrill("Valor em aberto", distinctOrdersList.filter((o) => o.openValue > 0), (o) => o.openValue)}
        >
          <p className="text-xs text-mist-500">Valor em aberto</p>
          <p className="text-xl font-display text-warn">{money(totalOpen)}</p>
        </div>
        <div className="card p-3 cursor-pointer hover:border-diamond/40" onClick={openProductsDrill}>
          <p className="text-xs text-mist-500">Produtos envolvidos</p>
          <p className="text-xl font-display">{totalProductsQty}</p>
        </div>
        <div className="card p-3">
          <p className="text-xs text-mist-500">Mais alugado / Top vendedor</p>
          <p className="text-sm font-display">
            {topProduct ? (
              <span className="cursor-pointer hover:text-diamond" onClick={openProductsDrill}>
                {topProduct[0]} ({topProduct[1]}x)
              </span>
            ) : (
              "—"
            )}
            <br />
            {topSeller ? (
              <span className="cursor-pointer hover:text-diamond" onClick={() => openSellerDrill(topSeller[0])}>
                {topSeller[0]} ({topSeller[1]})
              </span>
            ) : (
              "—"
            )}
          </p>
        </div>
      </div>

      <div>
        <p className="text-xs text-mist-500 mb-2">
          Resumo do Caixa no período{rangeStart || rangeEnd ? "" : " (todos os registros)"} — {cashRows.length} caixa(s),{" "}
          {cashSummary.openCount} ainda aberto(s)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div
            className="card p-3 cursor-pointer hover:border-diamond/40"
            onClick={() => openCashDrill("Saldo inicial somado", (r) => r.openingBalance)}
          >
            <p className="text-xs text-mist-500">Saldo inicial somado</p>
            <p className="text-xl font-display">{money(cashSummary.openingSum)}</p>
          </div>
          <div
            className="card p-3 cursor-pointer hover:border-diamond/40"
            onClick={() =>
              openCashDrill(
                "Entradas (pedidos + manual)",
                (r) => r.entries.filter((e) => e.type === "entrada").reduce((s, e) => s + e.amount, 0) + (r.closingSystemInflow || 0)
              )
            }
          >
            <p className="text-xs text-mist-500">Entradas (pedidos + manual)</p>
            <p className="text-xl font-display text-success">{money(cashSummary.systemIn + cashSummary.manualIn)}</p>
          </div>
          <div
            className="card p-3 cursor-pointer hover:border-diamond/40"
            onClick={() =>
              openCashDrill("Saídas / sangrias", (r) => r.entries.filter((e) => e.type === "saida" || e.type === "sangria").reduce((s, e) => s + e.amount, 0))
            }
          >
            <p className="text-xs text-mist-500">Saídas / sangrias</p>
            <p className="text-xl font-display text-danger">{money(cashSummary.out)}</p>
          </div>
          <div
            className="card p-3 cursor-pointer hover:border-diamond/40"
            onClick={() => openCashDrill("Saldo final (caixas já fechados)", (r) => r.closingBalance || 0)}
          >
            <p className="text-xs text-mist-500">Saldo final (caixas já fechados)</p>
            <p className="text-xl font-display text-diamond">{money(cashSummary.closedFinal)}</p>
          </div>
        </div>
      </div>

      <div>
        <p className="text-xs text-mist-500 mb-2">Despesas no período</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="card p-3 cursor-pointer hover:border-diamond/40" onClick={openExpenseDrill}>
            <p className="text-xs text-mist-500">Total de despesas</p>
            <p className="text-xl font-display text-danger">{money(expenseTotal)}</p>
          </div>
          <div className="card p-3 cursor-pointer hover:border-diamond/40" onClick={openExpenseDrill}>
            <p className="text-xs text-mist-500">Lançamentos</p>
            <p className="text-xl font-display">{expenseRows.length}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" onClick={handlePrint}>
          Imprimir relatório
        </button>
        <button className="btn-secondary" onClick={handleExportPdf}>
          Exportar PDF
        </button>
        <button className="btn-secondary" onClick={handleExportExcel}>
          Exportar Excel
        </button>
      </div>

      <div className="card overflow-x-auto">
        <table className="table-shell">
          <thead>
            <tr>
              <th>Pedido</th>
              <th>Cliente</th>
              <th>Produto</th>
              <th>Qtd.</th>
              <th>Vendedor</th>
              <th>Tipo</th>
              <th>Status</th>
              <th>Data pedido</th>
              <th>Total</th>
              <th>Em aberto</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={idx}>
                <td className="text-diamond">{r.orderNumber}</td>
                <td>{r.clientName}</td>
                <td>
                  {r.productName} <span className="text-mist-500 text-xs">({r.productCode})</span>
                </td>
                <td>{r.quantity}</td>
                <td>{r.sellerName}</td>
                <td className="capitalize">{r.type}</td>
                <td>{ORDER_STATUS_LABELS[r.status]}</td>
                <td>{dateBR(r.orderDate)}</td>
                <td>{money(r.totalValue)}</td>
                <td className={r.openValue > 0 ? "text-warn" : "text-success"}>{money(r.openValue)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={10} className="text-center text-mist-500 py-8">
                  Nenhum resultado para os filtros selecionados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Detalhamento de um valor — mostra de onde ele veio, com atalho */}
      <Modal open={Boolean(drillDown)} onClose={() => setDrillDown(null)} title={drillDown?.title ?? ""} wide>
        {drillDown && (
          <div className="space-y-3">
            {drillDown.subtitle && <p className="text-xs text-mist-500">{drillDown.subtitle}</p>}
            <div className="max-h-[60vh] overflow-y-auto space-y-2">
              {drillDown.rows.map((row, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 border border-ink-600 rounded-lg px-3 py-2 flex-wrap"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-mist-100 truncate">{row.label}</p>
                    {row.sub && <p className="text-xs text-mist-500">{row.sub}</p>}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {row.value && <p className="font-display text-mist-100">{row.value}</p>}
                    {row.onOpen && (
                      <button
                        className="btn-ghost !px-2 !py-1 text-xs text-diamond"
                        onClick={() => {
                          setDrillDown(null);
                          row.onOpen!();
                        }}
                      >
                        {row.openLabel || "Abrir"} →
                      </button>
                    )}
                    {row.onOpenSecondary && (
                      <button
                        className="btn-ghost !px-2 !py-1 text-xs"
                        onClick={() => {
                          setDrillDown(null);
                          row.onOpenSecondary!.onClick();
                        }}
                      >
                        {row.onOpenSecondary.label} →
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
