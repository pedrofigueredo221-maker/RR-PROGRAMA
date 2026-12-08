import { creditReceiptsDue, withDueCreditReceipts } from "./creditInstallments.js";
import { applyFreightReceipt, freightReceivableBalance } from "./freightReceivables.js";

/**
 * Regras da tela Contas a Receber, retiradas de ContasAReceber.jsx.
 * `number` é o conversor da tela (valores negativos ou inválidos viram 0).
 */
const defaultNumber = (value) => Math.max(0, Number(value) || 0);

/** Saldo de uma conta manual: valor + juros − recebido. */
export const manualReceivableBalance = (item, number = defaultNumber) =>
  Math.max(0, number(item.value) + number(item.interest) - number(item.received));

/** Situação usada no filtro (Pendente / Parcial / Fechada). */
export const filterStatus = (balance, received) => (balance <= 0 ? "Fechada" : received > 0 ? "Parcial" : "Pendente");

/** Situação exibida na tabela de contas manuais. */
export const manualReceivableStatus = (item, number = defaultNumber) => {
  const balance = manualReceivableBalance(item, number);
  return balance === 0 ? "Recebida" : number(item.received) > 0 ? "Parcial" : "Pendente";
};

/** Fretes: situação usada pelo filtro. */
export const freightFilterStatus = (freight, number = defaultNumber) =>
  filterStatus(freightReceivableBalance(freight, number), number(freight.received));

/** Manuais: situação usada pelo filtro. */
export const manualFilterStatus = (item, number = defaultNumber) =>
  filterStatus(manualReceivableBalance(item, number), number(item.received));

/**
 * Lança como recebidas as parcelas de cartão de crédito já vencidas,
 * tanto nas contas manuais quanto nos fretes. Devolve `null` quando nada mudou.
 */
export function syncDueCreditReceipts(data, asOf, number = defaultNumber) {
  const receivables = (data.receivables || []).map((item) => withDueCreditReceipts(item, asOf));
  const manualChanged = receivables.some((item, index) => item !== (data.receivables || [])[index]);
  let freights = data.freights || [];
  let freightChanged = false;
  for (const freight of freights.slice()) {
    const due = creditReceiptsDue({
      ...freight,
      paymentMethod: freight.receivablePaymentMethod,
      creditInstallments: freight.receivableCreditInstallments,
    }, asOf);
    for (const receipt of due) {
      freights = applyFreightReceipt(freights, freight.id, receipt, number);
      freightChanged = true;
    }
  }
  return manualChanged || freightChanged ? { receivables, freights } : null;
}

/**
 * Salva o que foi editado no recebível de um frete: novos recebimentos
 * e os dados financeiros (título, observações, vencimento, forma de pagamento).
 */
export function applyFreightAccountEdit(freights, freightId, record, number = defaultNumber) {
  const current = freights.find((item) => item.id === freightId);
  if (!current) throw new Error("Frete não encontrado. Atualize a tela.");
  const previousIds = new Set((current.receipts || []).map((receipt) => receipt.id));
  let next = freights;
  for (const receipt of record.receipts.filter((item) => !previousIds.has(item.id))) {
    next = applyFreightReceipt(next, current.id, receipt, number);
  }
  return next.map((item) => item.id !== current.id ? item : {
    ...item,
    receivableTitle: record.title,
    receivableNotes: record.description,
    receivableDue: record.due,
    receivablePaymentMethod: record.paymentMethod,
    receivableCreditInstallments: record.creditInstallments,
    receivableInstallmentPrincipal: record.installmentPrincipal,
  });
}
