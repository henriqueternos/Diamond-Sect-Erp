import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { OrderService } from "../../services/OrderService";
import { ClientService } from "../../services/ClientService";
import { SettingsService } from "../../services/SettingsService";
import { PaymentService } from "../../services/PaymentService";
import {
  buildContractHtml,
  buildContractMailto,
  buildInternalOrderHtml,
  buildMeasuresHtml,
  downloadMeasuresPdf,
  buildWithdrawalHtml,
  downloadContractPdf,
  downloadWithdrawalPdf,
  openPrintWindow,
} from "../../services/DocumentService";
import { Order, OrderStatus, CHANGEABLE_ORDER_STATUSES, Payment, PaymentMethod, PAYMENT_METHOD_LABELS, CLIENT_CATEGORY_LABELS } from "../../types";
import { Modal } from "../../components/Modal";
import { OrderStatusBadge } from "../../components/StatusBadge";
import { useAuth } from "../../hooks/useAuth";
import { OrderForm } from "./OrderForm";
import { dateBR, formatDateTimeBR, todayYMD } from "../../utils/dates";
import { itemsWithMeasures, measureRows } from "../../utils/measures";
import { orderNetTotal, hasPaymentLaunched } from "../../utils/orderTotals";
import { DateField, DateMarker } from "../../components/DateField";
import { OrderDateKey, ORDER_DATE_LABELS, dateBounds, dateWarnings, firstDateError, validateOrderDates } from "../../utils/orderDates";
import type { ConflictInfo } from "../../services/OrderService";

function onlyDigits(v: string) {
  return v.replace(/\D/g, "");
}
function money(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function OrdersList() {
  const { can, user } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [term, setTerm] = useState(searchParams.get("buscar") || "");
  const [formOpen, setFormOpen] = useState(false);
  const [summaryOrder, setSummaryOrder] = useState<Order | null>(null);
  const [menuOrder, setMenuOrder] = useState<Order | null>(null);
  const [viewDoc, setViewDoc] = useState<{ title: string; html: string } | null>(null);
  const [docBusy, setDocBusy] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [paymentOrder, setPaymentOrder] = useState<Order | null>(null);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("pix");
  const [paymentCardBrand, setPaymentCardBrand] = useState("");
  const [paymentInstallments, setPaymentInstallments] = useState(1);
  const [paymentDate, setPaymentDate] = useState(() => todayYMD());
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [orderPayments, setOrderPayments] = useState<Payment[]>([]);
  const [deleteTargetPayment, setDeleteTargetPayment] = useState<Payment | null>(null);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [adminAuthLoading, setAdminAuthLoading] = useState(false);
  const [datesOrder, setDatesOrder] = useState<Order | null>(null);
  const [editFittingDate, setEditFittingDate] = useState("");
  const [editFittingTime, setEditFittingTime] = useState("");
  const [editPickupDate, setEditPickupDate] = useState("");
  const [editReturnDate, setEditReturnDate] = useState("");
  const [datesConflicts, setDatesConflicts] = useState<ConflictInfo[]>([]);
  const [datesChecking, setDatesChecking] = useState(false);
  const [datesSaving, setDatesSaving] = useState(false);
  const [datesError, setDatesError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelUsername, setCancelUsername] = useState("");
  const [cancelPassword, setCancelPassword] = useState("");
  const [cancelAuthError, setCancelAuthError] = useState<string | null>(null);
  const [cancelAuthLoading, setCancelAuthLoading] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  // Contrato / termo de retirada pedidos num pedido sem valor lançado.
  const [blockedDoc, setBlockedDoc] = useState<{ order: Order; docLabel: string } | null>(null);

  useEffect(() => OrderService.subscribeAll(setOrders), []);

  useEffect(() => {
    if (!paymentOrder) {
      setOrderPayments([]);
      return;
    }
    return PaymentService.subscribeForOrder(paymentOrder.id, setOrderPayments);
  }, [paymentOrder]);

  useEffect(() => {
    const q = searchParams.get("buscar");
    if (q) setTerm(q);
  }, [searchParams]);

  // Ao abrir "Pagamentos" (inclusive pelo atalho do aviso de documento bloqueado),
  // leva o cursor direto para o campo de valor.
  useEffect(() => {
    if (!paymentOrder) return;
    const t = window.setTimeout(() => {
      const el = document.getElementById("payment-amount-input") as HTMLInputElement | null;
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.focus({ preventScroll: true });
      try {
        el.select();
      } catch {
        /* alguns navegadores não deixam selecionar texto em campo numérico */
      }
    }, 80);
    return () => window.clearTimeout(t);
  }, [paymentOrder?.id]);

  // A lista atualiza em tempo real, mas o menu guarda uma cópia do pedido de quando foi
  // aberto. Para a regra de pagamento (e para o documento impresso) usa-se sempre a versão mais recente.
  const liveOrder = (o: Order): Order => orders.find((x) => x.id === o.id) || o;

  /** Contrato e termo de retirada só saem com algum valor lançado no pedido.
   * Devolve true se está liberado; senão abre o aviso com o atalho para lançar o pagamento. */
  function ensureDocumentsReleased(order: Order, docLabel: string): boolean {
    if (hasPaymentLaunched(order)) return true;
    setMenuOrder(null);
    setBlockedDoc({ order, docLabel });
    return false;
  }
  const menuReleased = menuOrder ? hasPaymentLaunched(liveOrder(menuOrder)) : true;

  const filtered = useMemo(() => OrderService.search(orders, term), [orders, term]);
  const livePaymentOrder = useMemo(
    () => (paymentOrder ? orders.find((o) => o.id === paymentOrder.id) || paymentOrder : null),
    [orders, paymentOrder]
  );

  function openDatesModal(order: Order) {
    setDatesOrder(order);
    setEditFittingDate(order.fittingDate || "");
    setEditFittingTime(order.fittingTime || "");
    setEditPickupDate(order.pickupDate || "");
    setEditReturnDate(order.returnDate || "");
    setDatesConflicts([]);
    setDatesError(null);
    setMenuOrder(null);
  }

  async function handleCheckDateConflicts() {
    if (!datesOrder) return;
    setDatesChecking(true);
    try {
      const found = await OrderService.checkConflicts(
        datesOrder.items,
        { pickupDate: editPickupDate, returnDate: editReturnDate, fittingDate: editFittingDate },
        1,
        datesOrder.id
      );
      setDatesConflicts(found);
    } finally {
      setDatesChecking(false);
    }
  }

  async function handleSaveDates(e: React.FormEvent) {
    e.preventDefault();
    if (!datesOrder) return;
    const dateProblem = firstDateError({
      orderDate: datesOrder.orderDate,
      eventDate: datesOrder.eventDate,
      fittingDate: editFittingDate,
      pickupDate: editPickupDate,
      returnDate: editReturnDate,
    });
    if (dateProblem) {
      setDatesError(`Revise as datas: ${dateProblem}`);
      return;
    }
    setDatesSaving(true);
    setDatesError(null);
    try {
      await OrderService.update(
        datesOrder.id,
        {
          fittingDate: editFittingDate,
          fittingTime: editFittingTime,
          pickupDate: editPickupDate,
          returnDate: editReturnDate,
        },
        { id: user!.id, name: user!.name }
      );
      setDatesOrder(null);
    } catch (err: any) {
      setDatesError(err.message || "Erro ao salvar as datas.");
    } finally {
      setDatesSaving(false);
    }
  }

  async function handleStatusChange(order: Order, status: OrderStatus) {
    try {
      await OrderService.update(order.id, { status }, { id: user!.id, name: user!.name });
    } catch (err: any) {
      alert(err.message || "Não foi possível alterar o status deste pedido.");
    }
  }

  function openCancelApproval(order: Order) {
    setCancelTarget(order);
    setCancelUsername("");
    setCancelPassword("");
    setCancelAuthError(null);
    setMenuOrder(null);
  }

  async function handleConfirmCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setCancelAuthLoading(true);
    setCancelAuthError(null);
    try {
      await OrderService.cancelWithApproval(
        cancelTarget.id,
        { username: cancelUsername, password: cancelPassword },
        { id: user!.id, name: user!.name }
      );
      setCancelTarget(null);
    } catch (err: any) {
      setCancelAuthError(err.message || "Não foi possível cancelar o pedido.");
    } finally {
      setCancelAuthLoading(false);
    }
  }

  async function loadDocData(contractType: Order["type"]) {
    const [company, contract, withdrawal] = await Promise.all([
      SettingsService.getCompany(),
      SettingsService.getContract(contractType),
      SettingsService.getWithdrawal(),
    ]);
    const missingCompany = !company.tradeName && !company.legalName;
    return { company, contract, withdrawal, missingCompany };
  }

  async function withDoc(
    action: string,
    contractType: Order["type"],
    run: (data: Awaited<ReturnType<typeof loadDocData>>) => Promise<void> | void
  ) {
    setDocError(null);
    setDocBusy(action);
    try {
      const data = await loadDocData(contractType);
      if (data.missingCompany) {
        setDocError(
          'Os dados da empresa ainda não foram configurados. Vá em "Configurações" e preencha ao menos o nome da empresa antes de gerar documentos.'
        );
        return;
      }
      await run(data);
    } catch (err: any) {
      setDocError(err.message || "Erro ao gerar documento.");
    } finally {
      setDocBusy(null);
    }
  }

  // O modelo de contrato é escolhido automaticamente pelo tipo do pedido —
  // venda usa o "Contrato de compra e venda", locação usa o "Contrato de
  // locação", cada um configurado separadamente em Configurações.
  function handleViewContract(order: Order) {
    withDoc("view-contract", order.type, ({ company, contract }) => {
      setViewDoc({ title: `Contrato — ${order.orderNumber}`, html: buildContractHtml(order, company, contract) });
      setMenuOrder(null);
    });
  }
  function handlePrintContract(menuItem: Order) {
    const order = liveOrder(menuItem);
    if (!ensureDocumentsReleased(order, "o contrato")) return;
    withDoc("print-contract", order.type, ({ company, contract }) => {
      openPrintWindow(buildContractHtml(order, company, contract), `Contrato ${order.orderNumber}`);
      setMenuOrder(null);
    });
  }
  function handleDownloadContract(menuItem: Order) {
    const order = liveOrder(menuItem);
    if (!ensureDocumentsReleased(order, "o contrato")) return;
    withDoc("download-contract", order.type, ({ company, contract }) => {
      downloadContractPdf(order, company, contract);
      setMenuOrder(null);
    });
  }
  async function handleEmailContract(menuItem: Order) {
    const order = liveOrder(menuItem);
    if (!ensureDocumentsReleased(order, "o contrato")) return;
    setDocError(null);
    setDocBusy("email-contract");
    try {
      const client = await ClientService.getById(order.clientId);
      if (!client?.email) {
        setDocError("Este cliente não tem e-mail cadastrado. Adicione um e-mail no cadastro do cliente para enviar.");
        return;
      }
      window.location.href = buildContractMailto(order, client.email);
      setMenuOrder(null);
    } finally {
      setDocBusy(null);
    }
  }

  function handleViewWithdrawal(order: Order) {
    withDoc("view-withdrawal", order.type, ({ company, withdrawal }) => {
      setViewDoc({ title: `Retirada — ${order.orderNumber}`, html: buildWithdrawalHtml(order, company, withdrawal) });
      setMenuOrder(null);
    });
  }
  function handlePrintWithdrawal(menuItem: Order) {
    const order = liveOrder(menuItem);
    if (!ensureDocumentsReleased(order, "o termo de retirada")) return;
    withDoc("print-withdrawal", order.type, ({ company, withdrawal }) => {
      openPrintWindow(buildWithdrawalHtml(order, company, withdrawal), `Retirada ${order.orderNumber}`);
      setMenuOrder(null);
    });
  }
  function handleDownloadWithdrawal(menuItem: Order) {
    const order = liveOrder(menuItem);
    if (!ensureDocumentsReleased(order, "o termo de retirada")) return;
    withDoc("download-withdrawal", order.type, ({ company, withdrawal }) => {
      downloadWithdrawalPdf(order, company, withdrawal);
      setMenuOrder(null);
    });
  }

  function handleViewInternal(order: Order) {
    setViewDoc({ title: `Pedido interno — ${order.orderNumber}`, html: buildInternalOrderHtml(order) });
    setMenuOrder(null);
  }
  function handlePrintInternal(order: Order) {
    openPrintWindow(buildInternalOrderHtml(order), `Pedido interno ${order.orderNumber}`);
    setMenuOrder(null);
  }

  function handleViewMeasures(order: Order) {
    setViewDoc({ title: `Medidas — ${order.orderNumber}`, html: buildMeasuresHtml([order]) });
    setMenuOrder(null);
  }
  function handlePrintMeasures(order: Order) {
    openPrintWindow(buildMeasuresHtml([order]), `Medidas ${order.orderNumber}`);
    setMenuOrder(null);
  }
  function handleDownloadMeasures(order: Order) {
    downloadMeasuresPdf([order], `medidas-${order.orderNumber}.pdf`);
    setMenuOrder(null);
  }

  function openPaymentModal(order: Order) {
    setPaymentOrder(order);
    setPaymentAmount(order.openValue || 0);
    setPaymentMethod("pix");
    setPaymentCardBrand("");
    setPaymentInstallments(1);
    setPaymentDate(todayYMD());
    setPaymentError(null);
    setMenuOrder(null);
  }

  function openDeletePayment(payment: Payment) {
    setDeleteTargetPayment(payment);
    setAdminUsername("");
    setAdminPassword("");
    setAdminAuthError(null);
  }

  async function handleConfirmDeletePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!deleteTargetPayment || !paymentOrder) return;
    setAdminAuthLoading(true);
    setAdminAuthError(null);
    try {
      await PaymentService.removeWithAdminAuth(
        deleteTargetPayment.id,
        { id: paymentOrder.id },
        { username: adminUsername, password: adminPassword },
        { id: user!.id, name: user!.name }
      );
      setDeleteTargetPayment(null);
    } catch (err: any) {
      setAdminAuthError(err.message || "Não foi possível excluir o pagamento.");
    } finally {
      setAdminAuthLoading(false);
    }
  }

  async function handleRegisterPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!paymentOrder) return;
    setPaymentError(null);
    setPaymentSaving(true);
    try {
      await PaymentService.register(
        paymentOrder,
        {
          amount: paymentAmount,
          method: paymentMethod,
          cardBrand: paymentCardBrand || undefined,
          installments: paymentMethod === "credito" ? paymentInstallments : undefined,
          date: paymentDate,
        },
        { id: user!.id, name: user!.name }
      );
      setPaymentOrder(null);
    } catch (err: any) {
      setPaymentError(err.message || "Erro ao registrar pagamento.");
    } finally {
      setPaymentSaving(false);
    }
  }

  // Modal "Editar datas": o evento não muda aqui, mas serve de limite para as outras datas.
  const editDateValues = datesOrder
    ? {
        orderDate: datesOrder.orderDate,
        eventDate: datesOrder.eventDate,
        fittingDate: editFittingDate,
        pickupDate: editPickupDate,
        returnDate: editReturnDate,
      }
    : {};
  const editDateCheck = validateOrderDates(editDateValues);
  const editDateWarn = dateWarnings(editDateValues);
  const renderEditDate = (key: OrderDateKey, value: string, onChange: (v: string) => void) => {
    const b = dateBounds(key, editDateValues);
    const markers: DateMarker[] = datesOrder?.eventDate ? [{ date: datesOrder.eventDate, label: "Evento" }] : [];
    return (
      <DateField
        value={value}
        onChange={onChange}
        min={b.min}
        max={b.max}
        minFrom={b.minFrom}
        maxFrom={b.maxFrom}
        markers={markers}
        initialMonth={datesOrder?.eventDate || undefined}
        error={editDateCheck.errors[key] ? "Fora da ordem das datas — veja o aviso abaixo." : null}
        warning={editDateWarn[key] || null}
        clearable
      />
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl text-mist-100">Pedidos</h1>
          <p className="text-sm text-mist-500">{orders.length} pedidos · mais recentes primeiro</p>
        </div>
        {can("orders", "create") && (
          <button className="btn-primary" onClick={() => setFormOpen(true)}>
            + Novo pedido
          </button>
        )}
      </div>

      <input
        className="max-w-xl"
        placeholder="Buscar por nº do pedido, cliente, CPF, telefone, produto, status..."
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          setSearchParams(e.target.value ? { buscar: e.target.value } : {});
        }}
      />

      <div className="card overflow-x-auto">
        <table className="table-shell">
          <thead>
            <tr>
              <th></th>
              <th>Pedido</th>
              <th>Cliente</th>
              <th>Tipo</th>
              <th>Status</th>
              <th>Retirada</th>
              <th>Devolução</th>
              <th>Total</th>
              <th>Em aberto</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((o) => (
              <tr key={o.id}>
                <td>
                  <button
                    title="Resumo rápido"
                    className="w-6 h-6 rounded-full bg-diamond/10 text-diamond text-xs"
                    onClick={() => setSummaryOrder(o)}
                  >
                    i
                  </button>
                </td>
                <td>
                  {can("orders", "edit") ? (
                    <button className="text-diamond font-medium hover:underline" onClick={() => setEditingOrder(o)}>
                      {o.orderNumber}
                    </button>
                  ) : (
                    <span className="text-diamond font-medium">{o.orderNumber}</span>
                  )}
                </td>
                <td>
                  {o.clientName}
                  {o.hostName && <span className="block text-[11px] text-mist-500">Evento de {o.hostName}</span>}
                </td>
                <td className="capitalize">{o.type}</td>
                <td>
                  {o.status === "cancelado" ? (
                    <span className="badge bg-danger/15 text-danger" title="Pedido cancelado — ação definitiva, não pode ser revertida.">
                      Cancelado
                    </span>
                  ) : (
                    <select
                      value={o.status}
                      onChange={(e) => handleStatusChange(o, e.target.value as OrderStatus)}
                      className="!py-1 !text-xs"
                      disabled={!can("orders", "edit")}
                    >
                      {CHANGEABLE_ORDER_STATUSES.map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                <td>{dateBR(o.pickupDate)}</td>
                <td>{dateBR(o.returnDate)}</td>
                <td>{money(orderNetTotal(o))}</td>
                <td className={o.openValue > 0 ? "text-warn" : "text-success"}>{money(o.openValue)}</td>
                <td>
                  <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setMenuOrder(o)}>
                    ⋮
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="text-center text-mist-500 py-8">
                  Nenhum pedido encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Novo pedido */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Novo pedido" wide>
        <OrderForm onCancel={() => setFormOpen(false)} onSaved={() => setFormOpen(false)} />
      </Modal>

      {/* Resumo rápido */}
      <Modal open={Boolean(summaryOrder)} onClose={() => setSummaryOrder(null)} title={`Pedido ${summaryOrder?.orderNumber ?? ""}`}>
        {summaryOrder && (
          <div className="space-y-3 text-sm">
            <p>
              <span className="text-mist-500">Cliente:</span> {summaryOrder.clientName} ({summaryOrder.clientCpf})
            </p>
            {summaryOrder.hostName && (
              <p>
                <span className="text-mist-500">Anfitrião do evento:</span> {summaryOrder.hostName}
              </p>
            )}
            <p>
              <span className="text-mist-500">Telefone:</span> {summaryOrder.clientPhone}
            </p>
            <p>
              <span className="text-mist-500">Categoria do cliente:</span>{" "}
              {summaryOrder.clientCategory ? CLIENT_CATEGORY_LABELS[summaryOrder.clientCategory] : "—"}
            </p>
            {summaryOrder.clientCategoryNotes && (
              <p>
                <span className="text-mist-500">Observações da categoria:</span> {summaryOrder.clientCategoryNotes}
              </p>
            )}
            <div>
              <span className="text-mist-500">Produtos:</span>
              <ul className="list-disc list-inside">
                {summaryOrder.items.map((i, idx) => (
                  <li key={`${i.productId}-${idx}`}>
                    {i.productName} — qtd {i.quantity} — {money(i.unitValue)}
                  </li>
                ))}
              </ul>
            </div>
            {itemsWithMeasures(summaryOrder.items).length > 0 && (
              <div className="space-y-3">
                <p className="text-mist-500">Medidas:</p>
                {itemsWithMeasures(summaryOrder.items).flatMap((i, n) =>
                  (i.measures || []).map((m, u, arr) => (
                    <div key={`${i.productId}-${n}-${u}`} className="rounded-lg border border-champagne-soft/50 p-3">
                      <p className="font-semibold text-mist-100">
                        {i.productName} <span className="text-mist-500 text-xs font-normal">({i.internalCode})</span>
                        {arr.length > 1 && <span className="ml-2 text-xs text-champagne">unidade {u + 1} de {arr.length}</span>}
                      </p>
                      <p className="text-xs text-mist-500 mb-2">
                        {summaryOrder.clientName} · evento {dateBR(summaryOrder.eventDate)} · prova {dateBR(summaryOrder.fittingDate)} · retirada{" "}
                        {dateBR(summaryOrder.pickupDate)} · devolução {dateBR(summaryOrder.returnDate)}
                      </p>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                        {measureRows(i.measureKind!, m).map((r) => (
                          <div key={r.label} className="flex justify-between gap-2 border-b border-ink-700 py-0.5">
                            <dt className="text-mist-500">{r.label}</dt>
                            <dd className="text-mist-100 text-right">{r.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))
                )}
                <div className="flex flex-wrap gap-2">
                  <button className="btn-secondary !py-1 text-xs" onClick={() => openPrintWindow(buildMeasuresHtml([summaryOrder]), `Medidas ${summaryOrder.orderNumber}`)}>
                    Imprimir só as medidas
                  </button>
                  <button className="btn-secondary !py-1 text-xs" onClick={() => downloadMeasuresPdf([summaryOrder], `medidas-${summaryOrder.orderNumber}.pdf`)}>
                    Exportar medidas (PDF)
                  </button>
                </div>
              </div>
            )}
            <p>
              <span className="text-mist-500">Datas:</span> evento {dateBR(summaryOrder.eventDate)} · prova{" "}
              {dateBR(summaryOrder.fittingDate)} · retirada {dateBR(summaryOrder.pickupDate)} · devolução{" "}
              {dateBR(summaryOrder.returnDate)}
            </p>
            <p>
              <span className="text-mist-500">Total:</span> {money(orderNetTotal(summaryOrder))} ·{" "}
              <span className="text-mist-500">Em aberto:</span> {money(summaryOrder.openValue)}
            </p>
            <p>
              <span className="text-mist-500">Status:</span> <OrderStatusBadge status={summaryOrder.status} />
            </p>
            <p className="text-xs text-mist-700 pt-1 border-t border-ink-700 mt-2">
              Pedido criado em {formatDateTimeBR(summaryOrder.createdAt)} — registro do sistema, não editável.
            </p>
          </div>
        )}
      </Modal>

      {/* Menu de ações */}
      <Modal open={Boolean(menuOrder)} onClose={() => setMenuOrder(null)} title={`Ações — ${menuOrder?.orderNumber ?? ""}`}>
        {menuOrder && (
          <div className="space-y-1">
            {menuOrder.clientPhone && (
              <a
                className="block px-3 py-2 rounded-lg hover:bg-ink-700 text-sm"
                href={`https://wa.me/55${onlyDigits(menuOrder.clientPhone)}`}
                target="_blank"
                rel="noreferrer"
              >
                Abrir WhatsApp do cliente
              </a>
            )}
            <button
              className="w-full text-left px-3 py-2 rounded-lg hover:bg-ink-700 text-sm"
              onClick={() => {
                setMenuOrder(null);
                navigate(`/clientes?buscar=${encodeURIComponent(menuOrder.clientCpf)}`);
              }}
            >
              Abrir cadastro do cliente
            </button>
            {can("orders", "edit") && (
              <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-ink-700 text-sm" onClick={() => openDatesModal(menuOrder)}>
                Editar datas (prova / retirada / devolução)
              </button>
            )}

            <div className="border-t border-ink-600 my-2" />
            <p className="px-3 text-[10px] uppercase tracking-wide text-mist-700">Financeiro</p>
            {can("financial", "edit") && <MenuAction label="Pagamentos" onClick={() => openPaymentModal(menuOrder)} />}
            {menuOrder.openValue <= 0 && <p className="px-3 text-xs text-success">Pedido já totalmente pago.</p>}

            <div className="border-t border-ink-600 my-2" />
            <p className="px-3 text-[10px] uppercase tracking-wide text-mist-700">Contrato</p>
            {!menuReleased && (
              <p className="px-3 text-[11px] text-warn leading-snug">
                Sem valor lançado neste pedido: imprimir contrato e termo de retirada fica bloqueado até lançar um pagamento.
              </p>
            )}
            <MenuAction label="Visualizar contrato" busy={docBusy === "view-contract"} onClick={() => handleViewContract(menuOrder)} />
            <MenuAction label="Imprimir contrato" locked={!menuReleased} busy={docBusy === "print-contract"} onClick={() => handlePrintContract(menuOrder)} />
            <MenuAction
              label="Baixar contrato em PDF"
              locked={!menuReleased}
              busy={docBusy === "download-contract"}
              onClick={() => handleDownloadContract(menuOrder)}
            />
            <MenuAction
              label="Enviar contrato por e-mail"
              locked={!menuReleased}
              busy={docBusy === "email-contract"}
              onClick={() => handleEmailContract(menuOrder)}
            />

            <div className="border-t border-ink-600 my-2" />
            <p className="px-3 text-[10px] uppercase tracking-wide text-mist-700">Retirada</p>
            <MenuAction label="Visualizar retirada" busy={docBusy === "view-withdrawal"} onClick={() => handleViewWithdrawal(menuOrder)} />
            <MenuAction
              label="Imprimir retirada"
              locked={!menuReleased}
              busy={docBusy === "print-withdrawal"}
              onClick={() => handlePrintWithdrawal(menuOrder)}
            />
            <MenuAction
              label="Baixar retirada em PDF"
              locked={!menuReleased}
              busy={docBusy === "download-withdrawal"}
              onClick={() => handleDownloadWithdrawal(menuOrder)}
            />

            <div className="border-t border-ink-600 my-2" />
            <p className="px-3 text-[10px] uppercase tracking-wide text-mist-700">Pedido interno</p>
            <MenuAction label="Visualizar pedido interno" onClick={() => handleViewInternal(menuOrder)} />
            <MenuAction label="Imprimir pedido interno" onClick={() => handlePrintInternal(menuOrder)} />

            {itemsWithMeasures(menuOrder.items).length > 0 && (
              <>
                <div className="border-t border-ink-600 my-2" />
                <p className="px-3 text-[10px] uppercase tracking-wide text-mist-700">Medidas (uso interno)</p>
                <MenuAction label="Visualizar medidas" onClick={() => handleViewMeasures(menuOrder)} />
                <MenuAction label="Imprimir só as medidas" onClick={() => handlePrintMeasures(menuOrder)} />
                <MenuAction label="Exportar medidas (PDF)" onClick={() => handleDownloadMeasures(menuOrder)} />
              </>
            )}

            {docError && (
              <div className="text-xs text-danger bg-danger/10 border border-danger/30 rounded-lg px-3 py-2 mt-2">{docError}</div>
            )}

            {can("orders", "edit") && (
              <>
                <div className="border-t border-ink-600 my-2" />
                <button
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-ink-700 text-sm"
                  onClick={() => {
                    setEditingOrder(menuOrder);
                    setMenuOrder(null);
                  }}
                >
                  Editar pedido completo (itens, datas, valores)
                </button>
              </>
            )}

            {can("orders", "edit") && (
              <>
                <div className="border-t border-ink-600 my-2" />
                <button
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-danger/10 text-sm text-danger"
                  onClick={() => openCancelApproval(menuOrder)}
                >
                  Excluir pedido (cancelar)
                </button>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Visualização de documento (contrato / retirada / pedido interno) */}
      <Modal open={Boolean(viewDoc)} onClose={() => setViewDoc(null)} title={viewDoc?.title ?? ""} wide>
        {viewDoc && (
          <div className="bg-white text-black rounded-lg p-6 max-h-[70vh] overflow-y-auto">
            <div dangerouslySetInnerHTML={{ __html: viewDoc.html }} />
          </div>
        )}
      </Modal>

      {/* Documento bloqueado: pedido sem valor lançado */}
      <Modal open={Boolean(blockedDoc)} onClose={() => setBlockedDoc(null)} title="Documento bloqueado">
        {blockedDoc && (
          <div className="space-y-4">
            <div className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-3 text-sm text-mist-100">
              O pedido <b>{blockedDoc.order.orderNumber}</b> ainda não tem nenhum valor lançado, então {blockedDoc.docLabel} fica bloqueado. Lance um
              pagamento (sinal ou valor total) para liberar.
            </div>
            {!can("financial", "edit") && (
              <p className="text-xs text-mist-500">Você não tem permissão para lançar pagamentos. Peça para quem tem acesso ao Financeiro registrar o valor.</p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setBlockedDoc(null)}>
                Fechar
              </button>
              {can("financial", "edit") && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    const target = liveOrder(blockedDoc.order);
                    setBlockedDoc(null);
                    openPaymentModal(target);
                  }}
                >
                  Lançar pagamento
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Registrar pagamento */}
      <Modal open={Boolean(paymentOrder)} onClose={() => setPaymentOrder(null)} title={`Pagamentos — ${livePaymentOrder?.orderNumber ?? ""}`} wide>
        {livePaymentOrder && (
          <div className="space-y-5">
            <div>
              <p className="text-sm text-mist-500 mb-2">
                Valor em aberto atual: <span className="text-warn font-semibold">{money(livePaymentOrder.openValue)}</span>
              </p>
              {orderPayments.length > 0 ? (
                <div className="overflow-x-auto">
                <table className="table-shell">
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Forma</th>
                      <th>Bandeira</th>
                      <th>Parcelas</th>
                      <th>Valor</th>
                      <th>Lançado por</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderPayments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.date?.split("-").reverse().join("/")}</td>
                        <td>{PAYMENT_METHOD_LABELS[p.method]}</td>
                        <td>{p.cardBrand || "—"}</td>
                        <td>{p.installments ? `${p.installments}x` : "—"}</td>
                        <td className="text-success">{money(p.amount)}</td>
                        <td className="text-mist-500">{p.registeredByName}</td>
                        <td>
                          <button className="btn-ghost !px-2 !py-1 text-xs text-danger" onClick={() => openDeletePayment(p)}>
                            Excluir
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              ) : (
                <p className="text-xs text-mist-500">Nenhum pagamento lançado ainda para este pedido.</p>
              )}
            </div>

            <form onSubmit={handleRegisterPayment} className="space-y-4 border-t border-ink-600 pt-4">
              <p className="font-display text-lg">Lançar novo pagamento</p>
              <div>
                <label>Valor pago agora (R$)</label>
                <input
                  id="payment-amount-input"
                  type="number"
                  step="0.01"
                  min={0.01}
                  required
                  value={paymentAmount || ""}
                  onChange={(e) => setPaymentAmount(Number(e.target.value))}
                  placeholder="0"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label>Forma de pagamento</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Data</label>
                  <input type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                </div>
              </div>
              {(paymentMethod === "credito" || paymentMethod === "debito") && (
                <div>
                  <label>Bandeira do cartão</label>
                  <input value={paymentCardBrand} onChange={(e) => setPaymentCardBrand(e.target.value)} placeholder="Bandeira do cartão" />
                </div>
              )}
              {paymentMethod === "credito" && (
                <div>
                  <label>Parcelas</label>
                  <select value={paymentInstallments} onChange={(e) => setPaymentInstallments(Number(e.target.value))}>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}x
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {paymentError && <p className="text-sm text-danger">{paymentError}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary" onClick={() => setPaymentOrder(null)}>
                  Fechar
                </button>
                <button type="submit" className="btn-primary" disabled={paymentSaving}>
                  {paymentSaving ? "Salvando..." : "Lançar pagamento"}
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>

      {/* Confirmação de exclusão de pagamento — exige senha de administrador ou gerente */}
      <Modal open={Boolean(deleteTargetPayment)} onClose={() => setDeleteTargetPayment(null)} title="Excluir pagamento — aprovação necessária">
        {deleteTargetPayment && (
          <form onSubmit={handleConfirmDeletePayment} className="space-y-4">
            <p className="text-sm text-mist-300">
              Excluir o pagamento de <b>{money(deleteTargetPayment.amount)}</b> ({PAYMENT_METHOD_LABELS[deleteTargetPayment.method]}) lançado em{" "}
              {deleteTargetPayment.date?.split("-").reverse().join("/")}. Essa ação atualiza o valor em aberto do pedido e fica registrada
              no log.
            </p>
            <p className="text-xs text-mist-500">Digite o usuário e a senha de um administrador ou gerente para autorizar:</p>
            <div>
              <label>Usuário (administrador ou gerente)</label>
              <input required value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} placeholder="Usuário do administrador ou gerente" />
            </div>
            <div>
              <label>Senha</label>
              <input type="password" required value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} />
            </div>
            {adminAuthError && <p className="text-sm text-danger">{adminAuthError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTargetPayment(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn-danger" disabled={adminAuthLoading}>
                {adminAuthLoading ? "Verificando..." : "Autorizar e excluir"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Editar datas de prova/retirada/devolução */}
      <Modal open={Boolean(datesOrder)} onClose={() => setDatesOrder(null)} title={`Editar datas — ${datesOrder?.orderNumber ?? ""}`}>
        {datesOrder && (
          <form onSubmit={handleSaveDates} className="space-y-4">
            <p className="text-xs text-mist-700">
              Pedido criado em {formatDateTimeBR(datesOrder.createdAt)} — este registro não pode ser alterado.
            </p>
            {datesOrder.eventDate && (
              <p className="text-xs text-mist-500">
                Data do evento: <b className="text-mist-100">{dateBR(datesOrder.eventDate)}</b> — não muda aqui; as outras datas precisam respeitar a ordem
                Prova → Retirada → Evento → Devolução.
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label>Data da prova</label>
                {renderEditDate("fittingDate", editFittingDate, setEditFittingDate)}
              </div>
              <div>
                <label>Horário da prova</label>
                <input type="time" value={editFittingTime} onChange={(e) => setEditFittingTime(e.target.value)} />
              </div>
              <div>
                <label>Data da retirada</label>
                {renderEditDate("pickupDate", editPickupDate, setEditPickupDate)}
              </div>
              <div>
                <label>Data da devolução</label>
                {renderEditDate("returnDate", editReturnDate, setEditReturnDate)}
              </div>
            </div>

            {editDateCheck.messages.length > 0 && (
              <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger space-y-0.5">
                <p className="font-semibold">Revise as datas antes de salvar:</p>
                {editDateCheck.messages.map((m) => (
                  <p key={m}>• {m}</p>
                ))}
              </div>
            )}

            <button type="button" className="btn-secondary text-xs" onClick={handleCheckDateConflicts} disabled={datesChecking}>
              {datesChecking ? "Verificando..." : "Verificar disponibilidade com as novas datas"}
            </button>

            {datesConflicts.length > 0 && (
              <div className="card p-3 border-danger/50 space-y-2">
                <p className="text-danger text-xs font-semibold">⚠ Conflito de disponibilidade com outro pedido</p>
                {datesConflicts.map((c, idx) => (
                  <p key={idx} className="text-xs text-mist-300">
                    {c.productName} (disp. {c.availableQty}) — pedido {c.conflictingOrderNumber} ({c.conflictingClientName}), retirada{" "}
                    {dateBR(c.pickupDate)} / devolução {dateBR(c.returnDate)}
                  </p>
                ))}
                <p className="text-[11px] text-mist-500">
                  Isso é só um alerta — você ainda pode salvar, mas confira com o estoque antes de confirmar com o cliente.
                </p>
              </div>
            )}

            {datesError && <p className="text-sm text-danger">{datesError}</p>}

            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setDatesOrder(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn-primary" disabled={datesSaving}>
                {datesSaving ? "Salvando..." : "Salvar datas"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Cancelar pedido — exige senha de administrador ou gerente */}
      <Modal open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} title="Cancelar pedido — aprovação necessária">
        {cancelTarget && (
          <form onSubmit={handleConfirmCancel} className="space-y-4">
            <p className="text-sm text-mist-300">
              Cancelar o pedido <b>{cancelTarget.orderNumber}</b> ({cancelTarget.clientName}). O valor em aberto dele
              será zerado, o estoque comprometido é liberado, e um eventual crédito usado é estornado ao cliente.
              Essa ação fica registrada no log.
            </p>
            <p className="text-xs text-mist-500">Digite o usuário e a senha de um administrador ou gerente para autorizar:</p>
            <div>
              <label>Usuário (administrador ou gerente)</label>
              <input required value={cancelUsername} onChange={(e) => setCancelUsername(e.target.value)} placeholder="Usuário do administrador ou gerente" />
            </div>
            <div>
              <label>Senha</label>
              <input type="password" required value={cancelPassword} onChange={(e) => setCancelPassword(e.target.value)} />
            </div>
            {cancelAuthError && <p className="text-sm text-danger">{cancelAuthError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setCancelTarget(null)}>
                Voltar
              </button>
              <button type="submit" className="btn-danger" disabled={cancelAuthLoading}>
                {cancelAuthLoading ? "Verificando..." : "Autorizar e cancelar"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Editar pedido completo */}
      <Modal open={Boolean(editingOrder)} onClose={() => setEditingOrder(null)} title={`Editar pedido — ${editingOrder?.orderNumber ?? ""}`} wide>
        {editingOrder && (
          <OrderForm existingOrder={editingOrder} onCancel={() => setEditingOrder(null)} onSaved={() => setEditingOrder(null)} />
        )}
      </Modal>
    </div>
  );
}

function MenuAction({ label, onClick, busy, locked }: { label: string; onClick: () => void; busy?: boolean; locked?: boolean }) {
  return (
    <button
      className={`w-full text-left px-3 py-2 rounded-lg hover:bg-ink-700 text-sm flex items-center justify-between disabled:opacity-50 ${
        locked ? "text-mist-500" : ""
      }`}
      onClick={onClick}
      disabled={busy}
      title={locked ? "Bloqueado: o pedido ainda não tem valor lançado" : undefined}
    >
      {label}
      {busy && <span className="text-xs text-mist-500">gerando...</span>}
      {locked && !busy && <span className="text-[11px] text-warn">🔒 bloqueado</span>}
    </button>
  );
}
