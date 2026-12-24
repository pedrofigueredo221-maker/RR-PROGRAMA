import test from "node:test";
import assert from "node:assert/strict";
import { buildExpenseInstallments, expenseListStatus, expenseOpen, expensePaid, installmentPlanChanged } from "../src/domain/expenseAccounts.js";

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
  assert.equal(expenseListStatus(expense), "Parcial");
  assert.equal(expenseListStatus({ value: 300, installments: [{ value: 300, paid: 0 }] }), "Pendente");
  assert.equal(expenseListStatus({ value: 300, installments: [{ value: 300, paid: 300 }] }), "Paga");
});

test("despesas antigas sem parcelas usam o campo paid", () => {
  assert.equal(expenseOpen({ value: 80, paid: 30 }), 50);
});

test("mudar só o vencimento refaz as parcelas; editar descrição não", () => {
  const expense = { value: 100, installments: [{ due: "2026-12-20", value: 50 }, { due: "2027-01-20", value: 50 }] };
  const same = { value: 100, count: 2, firstDue: "2026-12-20" };
  assert.equal(installmentPlanChanged(expense, same), false);
  assert.equal(installmentPlanChanged(expense, { ...same, firstDue: "2027-01-15" }), true);
  assert.equal(installmentPlanChanged(expense, { ...same, value: 90 }), true);
  assert.equal(installmentPlanChanged(expense, { ...same, count: 3 }), true);
  assert.equal(installmentPlanChanged(undefined, same), true, "despesa nova");
});
