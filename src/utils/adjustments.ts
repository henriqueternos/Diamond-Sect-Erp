import { Order, OrderItem, OrderStatus, Product } from "../types";
import { effectiveItemComponents } from "./components";

/** Uma peça física que pode ser marcada como ajustada: cada unidade do item
 * e, nos produtos com componentes, cada componente (Paletó, Calça...). */
export interface Piece {
  key: string;
  internalCode: string;
  label: string;
}

/** Status em que o ajuste pode ser marcado na lista de separação. */
export const ADJUSTABLE_STATUSES: OrderStatus[] = ["confirmado", "em_prova", "ajuste_andamento", "pronto_retirada"];

/** Status em que o pedido já saiu da loja: todas as peças contam como ajustadas. */
const LEFT_STORE: OrderStatus[] = ["retirado", "devolvido", "finalizado"];

export function orderPieces(order: Pick<Order, "items">, productById: Map<string, Product>): Piece[] {
  const counter = new Map<string, number>();
  const pieces: Piece[] = [];
  order.items.forEach((item: OrderItem) => {
    const components = effectiveItemComponents(item, productById.get(item.productId)) || [""];
    for (let u = 0; u < (item.quantity || 1); u++) {
      components.forEach((component) => {
        const base = `${item.internalCode}|${component}`;
        const n = (counter.get(base) || 0) + 1;
        counter.set(base, n);
        const name = component || item.productName;
        pieces.push({ key: `${base}|${n}`, internalCode: item.internalCode, label: n > 1 || item.quantity > 1 ? `${name} (un. ${n})` : name });
      });
    }
  });
  return pieces;
}

export function adjustedKeys(order: Order, pieces: Piece[]): Set<string> {
  // Pedido que já saiu, ou marcado como pronto direto na tela de Pedidos (sem marcação por peça).
  if (LEFT_STORE.includes(order.status) || (order.status === "pronto_retirada" && !order.adjustedPieces)) {
    return new Set(pieces.map((p) => p.key));
  }
  return new Set(order.adjustedPieces || []);
}
