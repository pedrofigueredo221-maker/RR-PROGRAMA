import test from "node:test";
import assert from "node:assert/strict";
import {
  expenseListStatus, firstOpenInstallmentIndex, hasExpensePayments, installmentStatus, registerInstallmentPayment, statusClass,
} from "../src/domain/expenseAccounts.js";
import {
  applyFreightAccountEdit, freightFilterStatus, manualFilterStatus, manualReceivableBalance, manualReceivableStatus, syncDueCreditReceipts,
} from "../src/domain/receivableAccounts.js";
import {
  buildFuelingEntry, buildFuelingExpense, consumptionAverage, fuelingFormError, previewConsumption,
} from "../src/domain/fuelings.js";

/* ---------- Despesas ---------- */
const expense = { id: "e1", value: 300, installments: [
  { due: "2026-12-01", value: 100, paid: 100, payments: [{ amount: 100 }] },
  { due: "2027-01-01", value: 100, paid: 0, payments: [] },
  { due: "2027-02-01", value: 100, paid: 0, payments: [] },
] };

test("situação de parcelas e despesas", () => {
  assert.equal(installmentStatus({ value: 100, paid: 100 }), "Paga");
  assert.equal(installmentStatus({ value: 100, paid: 40 }), "Parcial");
  assert.equal(installmentStatus({ value: 100, paid: 0 }), "Em aberto");
  assert.equal(expenseListStatus(expense), "Parcial");
  assert.equal(expenseListStatus({ value: 100, installments: [{ value: 100, paid: 100 }] }), "Paga");
  assert.equal(statusClass("Em aberto"), "rr-account-status-pendente");
});

test("primeira parcela em aberto e bloqueio de exclusão", () => {
  assert.equal(firstOpenInstallmentIndex(expense), 1);
  assert.equal(firstOpenInstallmentIndex({ installments: [{ value: 10, paid: 10 }] }), -1);
  assert.equal(hasExpensePayments(expense), true);
  assert.equal(hasExpensePayments({ installments: [{ value: 10, paid: 0, payments: [] }] }), false);
});

test("pagamento na parcela soma em centavos e guarda o histórico", () => {
  const once = registerInstallmentPayment(expense, 1, { date: "2026-12-07", amount: 33.3, method: "PIX" });
  const twice = registerInstallmentPayment(once, 1, { date: "2026-12-08", amount: 33.4, method: "PIX" });
  assert.equal(twice.installments[1].paid, 66.7);
  assert.equal(twice.installments[1].payments.length, 2);
  assert.equal(expense.installments[1].paid, 0, "não altera a despesa original");
});

/* ---------- Contas a receber ---------- */
test("saldo e situação das contas manuais", () => {
  const item = { value: 800, interest: 50, received: 300 };
  assert.equal(manualReceivableBalance(item), 550);
  assert.equal(manualReceivableStatus(item), "Parcial");
  assert.equal(manualReceivableStatus({ value: 500, received: 500 }), "Recebida");
  assert.equal(manualFilterStatus({ value: 500, received: 500 }), "Fechada");
  assert.equal(freightFilterStatus({ value: 1000, received: 0 }), "Pendente");
});

test("parcelas de crédito vencidas viram recebimento; nada muda se não houver", () => {
  const data = {
    receivables: [{ id: "m", value: 1200, paymentMethod: "Crédito", receipts: [], received: 0,
      creditInstallments: [{ id: "c1", due: "2026-12-04", amount: 600 }, { id: "c2", due: "2027-01-04", amount: 600 }] }],
    freights: [{ id: "f", value: 2000, received: 0, receipts: [], receivablePaymentMethod: "Crédito",
      receivableCreditInstallments: [{ id: "k1", due: "2026-12-05", amount: 1000 }, { id: "k2", due: "2027-01-05", amount: 1000 }] }],
  };
  const changes = syncDueCreditReceipts(data, "2026-12-07");
  assert.equal(changes.receivables[0].received, 600);
  assert.equal(changes.freights[0].received, 1000);
  assert.equal(syncDueCreditReceipts({ receivables: [], freights: [] }, "2026-12-07"), null);
});

test("edição do recebível do frete soma só os recebimentos novos", () => {
  const freights = [{ id: "f", value: 1000, received: 200, receipts: [{ id: "r1", amount: 200 }] }];
  const record = { title: "Frete X", description: "obs", due: "2026-12-20", paymentMethod: "PIX", creditInstallments: [], installmentPrincipal: null,
    receipts: [{ id: "r1", amount: 200 }, { id: "r2", amount: 300 }] };
  const [updated] = applyFreightAccountEdit(freights, "f", record);
  assert.equal(updated.received, 500);
  assert.equal(updated.receivableTitle, "Frete X");
  assert.throws(() => applyFreightAccountEdit(freights, "x", record), /Frete não encontrado/);
});

/* ---------- Abastecimentos ---------- */
const fuelings = [
  { id: "a", truckId: "t1", date: "2026-12-01", liters: 200, odometer: 10000, fullTank: true },
  { id: "b", truckId: "t1", date: "2026-12-06", liters: 100, odometer: 10400, fullTank: false },
  { id: "c", truckId: "t1", date: "2026-12-07", liters: 150, odometer: 11000, fullTank: true },
];

test("média de consumo soma os abastecimentos parciais entre tanques cheios", () => {
  assert.equal(consumptionAverage(fuelings, fuelings[2]), 1000 / 250);
  assert.equal(consumptionAverage(fuelings, fuelings[0]), null);
  const form = { truckId: "t1", date: "2026-12-08", liters: "100", odometer: "11500", fullTank: true };
  assert.equal(previewConsumption(fuelings, form, null), 5);
});

test("validação do abastecimento e trava quando a despesa já foi paga", () => {
  const truck = { id: "t1", name: "Caminhão 1", plate: "ABC1D23" };
  const form = { truckId: "t1", date: "2026-12-07", liters: "100", amount: "600", odometer: "" };
  assert.equal(fuelingFormError({ form, truck }), "");
  assert.match(fuelingFormError({ form: { ...form, liters: "0" }, truck }), /Confira caminhão/);
  const paidExpense = { value: 500, installments: [{ paid: 500, payments: [{}] }] };
  const existing = { truckId: "t1", date: "2026-12-07" };
  assert.match(fuelingFormError({ form, truck, existing, linkedExpense: paidExpense }), /já tem pagamentos/);
  assert.equal(fuelingFormError({ form: { ...form, amount: "500" }, truck, existing, linkedExpense: paidExpense }), "");
});

test("abastecimento gera despesa em Combustível e preserva parcelas pagas", () => {
  const truck = { id: "t1", name: "Caminhão 1", plate: "ABC1D23" };
  const entry = buildFuelingEntry({ truckId: "t1", date: "2026-12-07", liters: "100", amount: "600.004", odometer: "", fullTank: 1, station: "Posto", notes: "" }, truck, "fu");
  assert.deepEqual([entry.amount, entry.odometer, entry.fullTank, entry.plate], [600, null, true, "ABC1D23"]);
  const expense = buildFuelingExpense(entry, truck, null, "ex");
  assert.deepEqual([expense.category, expense.description, expense.installments.length], ["Combustível", "Abastecimento · Caminhão 1", 1]);
  const paid = [{ due: "2026-12-07", value: 600, paid: 600, payments: [{}] }];
  assert.equal(buildFuelingExpense(entry, truck, { id: "ex", installments: paid }, "ex").installments, paid);
});
