import test from "node:test";
import assert from "node:assert/strict";
import { filterOptions, matchesFilters } from "../src/lib/recordFilters.js";
import {
  balanceFilters, categoryFilters, employeeFilters, expenseFilters, freightFilters, fuelingFilters, reportFilters, truckFilters,
} from "../src/domain/screenFilters.js";

const data = {
  trucks: [{ id: "t1", name: "Volvo", plate: "FZH-0672", driverId: "m1" }, { id: "t2", name: "Scania", plate: "ABC-1234" }],
  employees: [{ id: "m1", name: "Samuel", role: "Motorista", commissionType: "percent" }, { id: "g1", name: "Ana", role: "Gerente" }],
  freights: [
    { id: "f1", date: "2026-12-01", driver: "Samuel", truck: "Volvo", origin: "Capivari - SP", destination: "Gurupi - TO" },
    { id: "f2", date: "2026-12-02", driver: "Fábio ", truck: "Scania", origin: "Amparo - SP", destination: "Capivari - SP", incomplete: true },
  ],
  fuelings: [
    { id: "a1", date: "2026-12-01", truckId: "t1", driverId: "m1", location: "Capivari - SP", station: "Pavão", fullTank: true },
    { id: "a2", date: "2026-12-04", truckId: "t2", driverId: "", location: "", station: "Ypê", fuelType: "arla" },
  ],
  expenses: [
    { id: "d1", created: "2026-12-01", category: "Pneus", truck: "Volvo", supplier: "Loja A", value: 100, installments: [{ due: "2027-01-05", value: 100, paid: 0 }] },
    { id: "d2", created: "2026-12-01", category: "Combustível", truck: "Volvo", value: 50, fuelingId: "a1" },
  ],
  categories: ["Pneus", "Seguro"],
};
const ids = (rows, fields, values) => rows.filter((row) => matchesFilters(row, fields, values)).map((row) => row.id || row.name);

test("toda tela com tabela tem pelo menos 5 filtros", () => {
  const all = [freightFilters, fuelingFilters, expenseFilters, employeeFilters, truckFilters, categoryFilters, balanceFilters];
  for (const build of all) assert.ok(build(data).length >= 5, build.name);
  assert.ok(reportFilters(data).freights.length >= 5 && reportFilters(data).expenses.length >= 5);
});

test("viagens: data, motorista e placa específicos, e filtros combinados", () => {
  const fields = freightFilters(data);
  assert.deepEqual(ids(data.freights, fields, {}), ["f1", "f2"]);
  assert.deepEqual(ids(data.freights, fields, { date: "2026-12-02" }), ["f2"]);
  assert.deepEqual(ids(data.freights, fields, { driver: "fabio" }), ["f2"], "ignora acento, caixa e espaço");
  assert.deepEqual(ids(data.freights, fields, { plate: "FZH-0672" }), ["f1"]);
  assert.deepEqual(ids(data.freights, fields, { stage: "Inacabada" }), ["f2"]);
  assert.deepEqual(ids(data.freights, fields, { driver: "Samuel", plate: "ABC-1234" }), []);
});

test("abastecimentos e despesas", () => {
  const fuel = fuelingFilters(data);
  assert.deepEqual(ids(data.fuelings, fuel, { driver: "Samuel" }), ["a1"]);
  assert.deepEqual(ids(data.fuelings, fuel, { fuelType: "ARLA 32" }), ["a2"]);
  assert.deepEqual(ids(data.fuelings, fuel, { fullTank: "Não" }), [], "ARLA não tem tanque completo");
  const cost = expenseFilters(data);
  assert.deepEqual(ids(data.expenses, cost, { date: "2027-01-05" }), ["d1"], "vencimento de parcela");
  assert.deepEqual(ids(data.expenses, cost, { status: "Pendente", supplier: "Loja A" }), ["d1"]);
});

test("cadastros", () => {
  assert.deepEqual(ids(data.employees, employeeFilters(data), { plate: "FZH-0672" }), ["m1"]);
  assert.deepEqual(ids(data.trucks, truckFilters(data), { driver: "Não vinculado" }), ["t2"]);
  const rows = data.categories.map((name) => ({ name }));
  assert.deepEqual(ids(rows, categoryFilters(data), { truck: "Volvo" }), ["Pneus"]);
  assert.deepEqual(ids(rows, categoryFilters(data), { used: "Não" }), ["Seguro"]);
});

test("Balanço Geral: um filtro vale para viagens e abastecimentos", () => {
  const fields = balanceFilters(data);
  const values = { plate: "FZH-0672" };
  assert.deepEqual([ids(data.freights, fields, values), ids(data.fuelings, fields, values)], [["f1"], ["a1"]]);
  assert.deepEqual(ids(data.freights, fields, { city: "Capivari - SP" }), ["f1", "f2"], "origem ou destino");
  assert.deepEqual(ids(data.expenses, fields, { driver: "Samuel" }), [], "despesa não tem motorista");
});

test("opções da lista: sem repetir, sem vazios e em ordem", () => {
  const field = { key: "x", get: (row) => row.x };
  assert.deepEqual(filterOptions([{ x: "Samuel" }, { x: "samuel " }, { x: "" }, { x: "Ângela" }], field), ["Ângela", "Samuel"]);
});
