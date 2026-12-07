import test from "node:test";
import assert from "node:assert/strict";
import { buildExpenseInstallments, expenseOpen, expensePaid, expenseStatus, upcomingInstallments } from "../src/domain/expenseAccounts.js";

test("parcelas com vencimento no dia 31 não pulam mês", () => {
  const dues = buildExpenseInstallments(300, 3, "2027-01-31").map((item) => item.due);
  assert.deepEqual(dues, ["2027-01-31", "2027-02-28", "2027-03-31"]);
});

test("ano bissexto usa 29 de fevereiro", () => {
  const dues = buildExpenseInstallments(200, 2, "2028-01-31").map((item) => item.due);
  assert.deepEqual(dues, ["2028-01-31", "2028-02-29"]);
});

test("parcelas atravessam a virada do ano", () => {
  const dues = buildExpenseInstallments(300, 3, "2026-11-30").map((item) => item.due);
  assert.deepEqual(dues, ["2026-11-30", "2026-12-30", "2027-01-30"]);
});

test("centavos fecham o total exato e a última parcela absorve a sobra", () => {
  const installments = buildExpenseInstallments(100, 3, "2026-12-10");
  assert.deepEqual(installments.map((item) => item.value), [33.33, 33.33, 33.34]);
  assert.equal(installments.every((item) => item.paid === 0 && item.payments.length === 0), true);
});

test("quantidade de parcelas fica entre 1 e 120", () => {
  assert.equal(buildExpenseInstallments(50, 0, "2026-12-10").length, 1);
  assert.equal(buildExpenseInstallments(500, 999, "2026-12-10").length, 120);
});

test("total pago, em aberto e situação da despesa", () => {
  const expense = { value: 300, installments: [{ value: 100, paid: 100 }, { value: 100, paid: 50 }, { value: 100, paid: 0 }] };
  assert.equal(expensePaid(expense), 150);
  assert.equal(expenseOpen(expense), 150);
  assert.equal(expenseStatus(expense), "Parcial");
  assert.equal(expenseStatus({ value: 300, installments: [{ value: 300, paid: 0 }] }), "Pendente");
  assert.equal(expenseStatus({ value: 300, installments: [{ value: 300, paid: 300 }] }), "Fechada");
});

test("despesas antigas sem parcelas usam o campo paid", () => {
  assert.equal(expenseOpen({ value: 80, paid: 30 }), 50);
});

test("separa parcelas vencidas e as dos próximos 7 dias", () => {
  const expenses = [
    { id: "a", description: "Pneus", installments: [
      { due: "2026-12-01", value: 100, paid: 0 },
      { due: "2026-12-07", value: 100, paid: 0 },
      { due: "2026-12-14", value: 100, paid: 0 },
      { due: "2026-12-15", value: 100, paid: 0 },
    ] },
    { id: "b", description: "Seguro", installments: [{ due: "2026-12-03", value: 50, paid: 50 }] },
  ];
  const { overdue, upcoming } = upcomingInstallments(expenses, "2026-12-07");
  assert.deepEqual(overdue.map((item) => [item.expenseId, item.number, item.due]), [["a", 1, "2026-12-01"]]);
  assert.deepEqual(upcoming.map((item) => item.due), ["2026-12-07", "2026-12-14"]);
  assert.equal(upcoming[0].total, 4);
});
