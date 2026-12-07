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
