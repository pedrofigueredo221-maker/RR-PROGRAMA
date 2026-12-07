import { cents } from "./accountLedger.js";
import { addMonthsClamped, localISODate } from "../lib/dates.js";

/**
 * Regras das despesas parceladas, antes espalhadas por EditablePage,
 * Despesas, ContasAPagar e Balanço Geral.
 */
const positive = (value) => Math.max(0, Number(value) || 0);

/** Total já pago, somando as parcelas (ou o campo antigo `paid`). */
export const expensePaid = (expense) => Array.isArray(expense?.installments)
  ? cents(expense.installments.reduce((sum, item) => sum + positive(item.paid), 0)) / 100
  : positive(expense?.paid);

/** Valor ainda em aberto, nunca negativo. */
export const expenseOpen = (expense) => Math.max(0, cents(positive(expense?.value) - expensePaid(expense)) / 100);

/** Mesma classificação usada no filtro "Situação" das telas. */
export const expenseStatus = (expense) => {
  const paid = expensePaid(expense);
  return expenseOpen(expense) <= 0 ? "Fechada" : paid > 0 ? "Parcial" : "Pendente";
};

/**
 * Gera as parcelas de uma despesa. Divide em centavos (a última parcela
 * absorve a sobra) e mantém o dia de vencimento: 31/01 → 28/02 → 31/03.
 */
export function buildExpenseInstallments(total, count, firstDue) {
  const totalCents = cents(positive(total));
  const quantity = Math.max(1, Math.min(120, Math.floor(Number(count) || 1)));
  const base = Math.round(totalCents / quantity);
  let assigned = 0;
  return Array.from({ length: quantity }, (_, index) => {
    const amount = index === quantity - 1 ? totalCents - assigned : base;
    assigned += amount;
    return { due: addMonthsClamped(firstDue, index), value: amount / 100, paid: 0, payments: [] };
  });
}

/**
 * Parcelas em aberto agrupadas para o Balanço Geral:
 * vencidas (antes de hoje) e a vencer nos próximos `days` dias (hoje incluso).
 */
export function upcomingInstallments(expenses, today, days = 7) {
  const limit = addDays(today, days);
  const overdue = [];
  const upcoming = [];
  for (const expense of Array.isArray(expenses) ? expenses : []) {
    (expense.installments || []).forEach((item, index) => {
      const open = Math.max(0, cents(positive(item.value) - positive(item.paid)) / 100);
      if (!item.due || open <= 0) return;
      const row = {
        expenseId: expense.id,
        description: expense.title || expense.description || "Despesa",
        number: index + 1,
        total: expense.installments.length,
        due: item.due,
        open,
      };
      if (item.due < today) overdue.push(row);
      else if (item.due <= limit) upcoming.push(row);
    });
  }
  const byDue = (a, b) => a.due.localeCompare(b.due);
  return { overdue: overdue.sort(byDue), upcoming: upcoming.sort(byDue) };
}

function addDays(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return localISODate(new Date(year, month - 1, day + days, 12));
}

/* ---------- Parcelas (tela Despesas e manutenção) ---------- */

/** Saldo de uma parcela, nunca negativo. */
export const installmentOpen = (installment) =>
  Math.max(0, positive(installment?.value) - positive(installment?.paid));

/** Situação exibida na tabela de parcelas. */
export const installmentStatus = (installment) =>
  positive(installment.paid) >= positive(installment.value) ? "Paga" : positive(installment.paid) > 0 ? "Parcial" : "Em aberto";

/** Situação exibida na lista de despesas (Paga / Parcial / Pendente). */
export const expenseListStatus = (expense) =>
  expenseOpen(expense) <= 0 ? "Paga" : (expense.installments || []).some((item) => positive(item.paid) > 0) ? "Parcial" : "Pendente";

/** Classe CSS usada pelas três situações acima. */
export const statusClass = (status) =>
  ({ Paga: "rr-account-status-paga", Parcial: "rr-account-status-parcial" })[status] || "rr-account-status-pendente";

/** Primeira parcela que ainda tem saldo, ou -1. */
export const firstOpenInstallmentIndex = (expense) =>
  (expense.installments || []).findIndex((item) => positive(item.paid) < positive(item.value));

/** A despesa já tem algum pagamento registrado? (bloqueia exclusão) */
export const hasExpensePayments = (expense) =>
  (expense.installments || []).some((item) => positive(item.paid) > 0 || (item.payments || []).length > 0);

/**
 * Registra um pagamento numa parcela e devolve a despesa atualizada.
 * O total pago é arredondado em centavos para não acumular erro de ponto flutuante.
 */
export function registerInstallmentPayment(expense, index, payment) {
  const installments = (expense.installments || []).map((item, position) => position !== index ? item : {
    ...item,
    paid: cents(positive(item.paid) + payment.amount) / 100,
    payments: [...(item.payments || []), payment],
  });
  return { ...expense, installments };
}
