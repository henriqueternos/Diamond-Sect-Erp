import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCollectionCount } from "../../hooks/useCollectionCount";
import { ProductService } from "../../services/ProductService";
import { OrderService, BulkStageStatus, BULK_STAGE_FROM } from "../../services/OrderService";
import { CashFlowService } from "../../services/CashFlowService";
import { PaymentService } from "../../services/PaymentService";
import { Order, OrderStatus, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS, Product, CashRegister, Payment } from "../../types";
import { Modal } from "../../components/Modal";
import { OrderStatusBadge } from "../../components/StatusBadge";
import { DashboardStagePanel } from "../../components/DashboardStagePanel";
import { useAuth } from "../../hooks/useAuth";
import { dateBR, isToday, todayYMD, toYMD } from "../../utils/dates";
import { ADJUSTABLE_STATUSES, adjustedKeys, orderPieces } from "../../utils/adjustments";
import { DrillDown, DrillDownModal } from "../../components/DrillDownModal";
import { orderNetTotal } from "../../utils/orderTotals";
import { StatCard } from "../../components/StatCard";
import { PageHeader } from "../../components/PageHeader";
import { Icon } from "../../components/Icon";

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, can, isAdmin } = useAuth();
  const clientCount = useCollectionCount("clients");
  const [drillDown, setDrillDown] = useState<DrillDown | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cashRegs, setCashRegs] = useState<CashRegister[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [period, setPeriod] = useState<"hoje" | "semana" | "mes" | "personalizado">("hoje");
  const [customStart, setCustomStart] = useState(() => todayYMD());
  const [customEnd, setCustomEnd] = useState(() => todayYMD());

  const isManagerOrAdmin = isAdmin || user?.role === "manager";
  const [bulk, setBulk] = useState<{ title: string; target: BulkStageStatus; list: Order[] } | null>(null);
  const [approver, setApprover] = useState({ username: "", password: "" });
  const [bulkError, setBulkError] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    const u2 = ProductService.subscribeAll(setProducts);
    const u3 = OrderService.subscribeAll(setOrders);
    const u4 = CashFlowService.subscribeForDate(CashFlowService.todayId(), setCashRegs);
    const u5 = PaymentService.subscribeAll(setPayments);
    return () => {
      u2();
      u3();
      u4();
      u5();
    };
  }, []);

  const activeOrders = orders.filter((o) => o.status !== "cancelado" && o.status !== "finalizado");

  // Cada painel só deve mostrar pedidos para os quais aquela etapa ainda não
  // aconteceu — senão uma prova já feita continuaria aparecendo como atrasada.
  const provaPendente = activeOrders.filter((o) => !["pronto_retirada", "retirado", "devolvido"].includes(o.status));
  const retiradaPendente = activeOrders.filter((o) => !["retirado", "devolvido"].includes(o.status));
  const devolucaoPendente = activeOrders.filter((o) => o.status === "retirado");

  // Pedido cancelado não deve contar em nenhum total financeiro — como se
  // ele nunca tivesse existido para fins de valores.
  const moneyOrders = orders.filter((o) => o.status !== "cancelado");

  // Período selecionado (Hoje / Semana / Mês / Personalizado) — calculado
  // sempre a partir de hoje, exceto no personalizado, que usa as datas
  // escolhidas no calendário.
  const { periodStart, periodEnd } = (() => {
    const todayStr = CashFlowService.todayId();
    if (period === "personalizado") return { periodStart: customStart, periodEnd: customEnd };
    if (period === "hoje") return { periodStart: todayStr, periodEnd: todayStr };
    const now = new Date();
    if (period === "semana") {
      const dayOfWeek = now.getDay(); // 0 = domingo
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const monday = new Date(now);
      monday.setDate(now.getDate() - diffToMonday);
      return { periodStart: toYMD(monday), periodEnd: todayStr };
    }
    // mês
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    return { periodStart: toYMD(firstOfMonth), periodEnd: todayStr };
  })();

  // "Valor recebido" no período = pagamentos lançados com data dentro do
  // período (mesma lógica usada no Financeiro).
  const receivedTotal = payments
    .filter((p) => p.date >= periodStart && p.date <= periodEnd && moneyOrders.some((o) => o.id === p.orderId))
    .reduce((s, p) => s + p.amount, 0);

  // "Valor em aberto" no período = soma do que ainda falta receber dos
  // pedidos CRIADOS dentro do período selecionado.
  const openBalance = moneyOrders
    .filter((o) => o.orderDate >= periodStart && o.orderDate <= periodEnd)
    .reduce((sum, o) => sum + (o.openValue || 0), 0);

  const recentOrders = orders.slice(0, 6);

  const cancelledOrderIds = new Set(orders.filter((o) => o.status === "cancelado").map((o) => o.id));
  const todayId = CashFlowService.todayId();
  const dayTotalSystemInflow = payments
    .filter((p) => p.date === todayId && !cancelledOrderIds.has(p.orderId))
    .reduce((s, p) => s + p.amount, 0);

  const openCashReg = cashRegs.find((r) => r.status === "aberto") || null;
  const lastClosedCashReg = cashRegs.find((r) => r.status === "fechado") || null;
  const alreadyClosedPortion = cashRegs
    .filter((r) => r.status === "fechado")
    .reduce((s, r) => s + (r.closingSystemInflow || 0), 0);

  let cashCardBalance: number | null = null;
  let cashCardLabel = "Nenhum caixa aberto hoje";
  if (openCashReg) {
    const inflow = Math.max(dayTotalSystemInflow - alreadyClosedPortion, 0);
    const summary = CashFlowService.computeBalance(openCashReg, inflow);
    cashCardBalance = summary.balance;
    cashCardLabel = "Saldo atual (caixa aberto)";
  } else if (lastClosedCashReg) {
    cashCardBalance = lastClosedCashReg.closingBalance || 0;
    cashCardLabel = "Último saldo (caixa fechado)";
  }

  const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const openOrder = (orderNumber: string) => navigate(`/pedidos?buscar=${encodeURIComponent(orderNumber)}`);
  const periodLabel = periodStart === periodEnd ? dateBR(periodStart) : `${dateBR(periodStart)} a ${dateBR(periodEnd)}`;

  /** De onde veio o "Valor recebido": cada pagamento do período, com atalho para o pedido. */
  function showReceived() {
    const list = payments
      .filter((p) => p.date >= periodStart && p.date <= periodEnd && moneyOrders.some((o) => o.id === p.orderId))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    setDrillDown({
      title: "Valor recebido",
      subtitle: `${list.length} pagamento(s) em ${periodLabel} · total ${money(receivedTotal)}`,
      rows: list.map((p) => ({
        label: `${p.orderNumber} · ${p.clientName}`,
        sub: `${dateBR(p.date)} · ${PAYMENT_METHOD_LABELS[p.method]}${p.registeredByName ? ` · por ${p.registeredByName}` : ""}`,
        value: money(p.amount),
        openLabel: "Abrir pedido",
        onOpen: () => openOrder(p.orderNumber),
      })),
    });
  }

  /** De onde veio o "Valor em aberto": pedidos do período que ainda têm saldo a receber. */
  function showOpenBalance() {
    const list = moneyOrders
      .filter((o) => o.orderDate >= periodStart && o.orderDate <= periodEnd && (o.openValue || 0) > 0)
      .sort((a, b) => (b.openValue || 0) - (a.openValue || 0));
    setDrillDown({
      title: "Valor em aberto",
      subtitle: `${list.length} pedido(s) feitos em ${periodLabel} · total ${money(openBalance)}`,
      rows: list.map((o) => ({
        label: `${o.orderNumber} · ${o.clientName}`,
        sub: `${ORDER_STATUS_LABELS[o.status]} · pedido de ${dateBR(o.orderDate)} · total ${money(orderNetTotal(o))}`,
        value: money(o.openValue || 0),
        openLabel: "Abrir pedido",
        onOpen: () => openOrder(o.orderNumber),
      })),
    });
  }

  // Ajuste das peças (marcado na lista de separação).
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const adjustOf = (o: Order) => {
    if (products.length === 0 || !ADJUSTABLE_STATUSES.includes(o.status)) return null;
    const pieces = orderPieces(o, productById);
    if (pieces.length === 0) return null;
    const done = adjustedKeys(o, pieces);
    return { done: pieces.filter((p) => done.has(p.key)).length, total: pieces.length };
  };

  async function handleStatusChange(order: Order, status: OrderStatus) {
    try {
      await OrderService.update(order.id, { status }, { id: user!.id, name: user!.name });
    } catch (err: any) {
      alert(err.message || "Não foi possível alterar o status deste pedido.");
    }
  }

  const canEditOrders = can("orders", "edit");

  function openBulk(title: string, target: BulkStageStatus, list: Order[]) {
    setApprover({ username: "", password: "" });
    setBulkError("");
    setBulk({ title, target, list });
  }

  async function handleBulkConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!bulk) return;
    setBulkBusy(true);
    setBulkError("");
    try {
      const ids = bulk.list.filter((o) => BULK_STAGE_FROM[bulk.target].includes(o.status)).map((o) => o.id);
      await OrderService.completeStageWithApproval(ids, bulk.target, approver, { id: user!.id, name: user!.name });
      setBulk(null);
    } catch (err: any) {
      setBulkError(err.message || "Não foi possível concluir os pedidos.");
    } finally {
      setBulkBusy(false);
    }
  }

  const bulkEligible = bulk ? bulk.list.filter((o) => BULK_STAGE_FROM[bulk.target].includes(o.status)) : [];
  const bulkSkipped = bulk ? bulk.list.length - bulkEligible.length : 0;

  return (
    <div className="space-y-8">
      <PageHeader icon="dashboard" title="Painel geral" subtitle="Visão geral da operação, atualizada em tempo real." />

      <nav aria-label="Atalhos" className="quick">
        {([
          ["orders", "/pedidos", "receipt", "Pedidos", "Criar e acompanhar locações"],
          ["clients", "/clientes", "users", "Clientes", "Buscar e cadastrar"],
          ["calendar", "/agenda", "calendar", "Agenda", "Provas, retiradas e devoluções"],
          ["cashFlow", "/caixa", "cash", "Caixa", "Entradas e saídas"],
        ] as const)
          .filter(([mod]) => can(mod, "view"))
          .map(([mod, to, icon, title, text]) => (
            <button key={mod} type="button" className="quick-item" onClick={() => navigate(to)}>
              <span className="quick-icon"><Icon name={icon} size={20} /></span>
              <span><strong>{title}</strong><small>{text}</small></span>
            </button>
          ))}
      </nav>

      {isManagerOrAdmin && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="seg">
            {([
              ["hoje", "Hoje"],
              ["semana", "Semana"],
              ["mes", "Mês"],
              ["personalizado", "Personalizado"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setPeriod(value)}
                className={`seg-item ${period === value ? "seg-item-active" : ""}`}
              >
                {label}
              </button>
            ))}
          </div>
          {period === "personalizado" && (
            <div className="flex items-end gap-2">
              <div>
                <label>De</label>
                <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
              </div>
              <div>
                <label>Até</label>
                <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {isManagerOrAdmin && (
          <>
            <StatCard
              size="lg"
              tone="success"
              icon="trendUp"
              label="Valor recebido"
              hint="No período escolhido · clique para ver os pagamentos"
              value={receivedTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              onClick={showReceived}
            />
            <StatCard
              size="lg"
              tone="warn"
              icon="receipt"
              label="Valor em aberto"
              hint="Dos pedidos feitos no período · clique para ver quais"
              value={openBalance.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              onClick={showOpenBalance}
            />
          </>
        )}
        <StatCard
          size="lg"
          tone="steel"
          icon="cash"
          label={cashCardLabel}
          hint="Clique para abrir o caixa"
          value={cashCardBalance !== null ? cashCardBalance.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}
          onClick={() => navigate("/caixa")}
        />
        <StatCard
          size="lg"
          icon="users"
          label="Base cadastrada"
          hint={`${products.length} produto${products.length === 1 ? "" : "s"} no estoque · clique para ver os clientes`}
          onClick={() => navigate("/clientes")}
          value={
            <>
              {clientCount ?? "…"} <span className="text-base font-semibold text-mist-500">cliente{clientCount === 1 ? "" : "s"}</span>
            </>
          }
        />
      </div>

      <div>
        <p className="text-xs text-mist-500 mb-3">
          Marque o andamento de cada pedido diretamente aqui — o estoque (reservado, em prova, alugado, disponível)
          se ajusta sozinho quando o status muda.
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <DashboardStagePanel
            title="Provas"
            dateField="fittingDate"
            orders={provaPendente}
            daysAhead={10}
            canEdit={canEditOrders}
            onStatusChange={handleStatusChange}
            adjustOf={adjustOf}
            onBulkOk={(group, list) => openBulk(`Provas — ${group}`, "pronto_retirada", list)}
          />
          <DashboardStagePanel
            title="Retiradas"
            dateField="pickupDate"
            orders={retiradaPendente}
            daysAhead={10}
            canEdit={canEditOrders}
            onStatusChange={handleStatusChange}
            adjustOf={adjustOf}
            onBulkOk={(group, list) => openBulk(`Retiradas — ${group}`, "retirado", list)}
          />
          <DashboardStagePanel
            title="Devoluções"
            dateField="returnDate"
            orders={devolucaoPendente}
            daysAhead={10}
            canEdit={canEditOrders}
            onStatusChange={handleStatusChange}
            onBulkOk={(group, list) => openBulk(`Devoluções — ${group}`, "devolvido", list)}
          />
        </div>
      </div>

      <Modal open={Boolean(bulk)} onClose={() => !bulkBusy && setBulk(null)} title="Tudo OK — aprovação necessária">
        {bulk && (
          <form onSubmit={handleBulkConfirm} className="space-y-4">
            <p className="text-sm text-mist-100">
              <b>{bulk.title}</b>: {bulkEligible.length} pedido(s) vão passar para <b>{ORDER_STATUS_LABELS[bulk.target]}</b>.
            </p>
            <ul className="max-h-48 overflow-y-auto space-y-1 text-sm">
              {bulkEligible.map((o) => (
                <li key={o.id}>
                  <span className="text-diamond">{o.orderNumber}</span> · {o.clientName}
                  {bulk.target === "retirado" && o.openValue > 0 && (
                    <span className="text-warn"> · em aberto {o.openValue.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
                  )}
                </li>
              ))}
            </ul>
            {bulkSkipped > 0 && (
              <p className="text-xs text-warn">{bulkSkipped} pedido(s) ficam de fora (orçamento ainda não confirmado ou etapa incompatível).</p>
            )}
            <p className="text-xs text-mist-500">Digite o usuário e a senha de um administrador ou gerente para autorizar:</p>
            <div>
              <label>Usuário (administrador ou gerente)</label>
              <input required value={approver.username} onChange={(e) => setApprover({ ...approver, username: e.target.value })} />
            </div>
            <div>
              <label>Senha</label>
              <input type="password" required value={approver.password} onChange={(e) => setApprover({ ...approver, password: e.target.value })} />
            </div>
            {bulkError && <p className="text-sm text-danger">{bulkError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" disabled={bulkBusy} onClick={() => setBulk(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn-primary" disabled={bulkBusy || bulkEligible.length === 0}>
                {bulkBusy ? "Verificando..." : "Autorizar e concluir"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl text-mist-100">Agenda de hoje</h2>
          <button className="btn-ghost text-xs" onClick={() => navigate("/agenda")}>
            Ver calendário completo →
          </button>
        </div>
        {(() => {
          const todayItems = activeOrders.flatMap((o) => {
            const items: { label: string; time?: string; orderNumber: string }[] = [];
            if (isToday(o.fittingDate)) items.push({ label: `Prova — ${o.clientName}`, time: o.fittingTime, orderNumber: o.orderNumber });
            if (isToday(o.pickupDate)) items.push({ label: `Retirada — ${o.clientName}`, orderNumber: o.orderNumber });
            if (isToday(o.returnDate)) items.push({ label: `Devolução — ${o.clientName}`, orderNumber: o.orderNumber });
            return items;
          });
          if (todayItems.length === 0) {
            return <p className="text-sm text-mist-500">Nenhum compromisso para hoje.</p>;
          }
          return (
            <ul className="space-y-2">
              {todayItems.map((it, idx) => (
                <li
                  key={idx}
                  className="flex items-center justify-between text-sm border border-ink-600 rounded-lg px-3 py-2 cursor-pointer hover:bg-ink-700"
                  onClick={() => navigate(`/pedidos?buscar=${it.orderNumber}`)}
                >
                  <span>
                    {it.time && <span className="text-mist-500 mr-2">{it.time}</span>}
                    {it.label}
                  </span>
                  <span className="text-diamond text-xs">{it.orderNumber}</span>
                </li>
              ))}
            </ul>
          );
        })()}
      </div>

      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl text-mist-100">Pedidos recentes</h2>
          <button className="btn-ghost text-xs" onClick={() => navigate("/pedidos")}>
            Ver todos →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="table-shell">
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Cliente</th>
                <th>Tipo</th>
                <th>Status</th>
                <th>Valor total</th>
                <th>Em aberto</th>
              </tr>
            </thead>
            <tbody>
              {recentOrders.map((o) => (
                <tr key={o.id} className="cursor-pointer" onClick={() => navigate("/pedidos")}>
                  <td className="text-diamond">{o.orderNumber}</td>
                  <td>{o.clientName}</td>
                  <td className="capitalize">{o.type}</td>
                  <td>
                    <OrderStatusBadge status={o.status} />
                  </td>
                  <td>{orderNetTotal(o).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                  <td>{o.openValue.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>
                </tr>
              ))}
              {recentOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center text-mist-500 py-6">
                    Nenhum pedido cadastrado ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <DrillDownModal drillDown={drillDown} onClose={() => setDrillDown(null)} />
    </div>
  );
}
