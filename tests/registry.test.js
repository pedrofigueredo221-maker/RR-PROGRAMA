import test from "node:test";
import assert from "node:assert/strict";
import { deleteBlockReason, nameTaken, renameEmployee, renameTruck } from "../src/domain/registry.js";
import { freightProfit } from "../src/domain/freightCalculations.js";

const data = {
  trucks: [{ id: "t1", name: "Volvo" }, { id: "t2", name: "Scania" }],
  employees: [{ id: "e1", name: "Fábio" }, { id: "e2", name: "Ana" }],
  freights: [{ id: "f1", truck: "Volvo", driver: "Fábio", value: 100, toll: 10, commission: 10 }, { id: "f2", truck: "Scania", driver: "Diego", value: 50 }],
  expenses: [{ id: "d1", truck: "Volvo", value: 5 }, { id: "d2", truck: "", value: 5 }],
  fuelings: [{ id: "a1", truckId: "t1", driverId: "" }],
};

test("renomear caminhão ou motorista leva o histórico junto, sem mexer nos valores", () => {
  const truck = renameTruck(data, "Volvo", "Volvo 460");
  assert.deepEqual(truck.freights.map((row) => row.truck), ["Volvo 460", "Scania"]);
  assert.deepEqual(truck.expenses.map((row) => row.truck), ["Volvo 460", ""]);
  assert.deepEqual({ ...truck.freights[0], truck: "Volvo" }, data.freights[0], "só o nome muda");
  assert.equal(freightProfit(truck.freights[0]), freightProfit(data.freights[0]));
  assert.deepEqual(renameEmployee(data, "Fábio", "Fábio Silva").freights.map((row) => row.driver), ["Fábio Silva", "Diego"]);
  assert.deepEqual(renameTruck(data, undefined, "Novo"), {}, "cadastro novo não altera viagens");
  assert.deepEqual(renameTruck(data, "Volvo", "Volvo"), {});
});

test("não exclui quem tem lançamentos nem aceita nome repetido", () => {
  assert.match(deleteBlockReason(data, "trucks", data.trucks[0]), /1 viagem, 1 abastecimento, 1 despesa/);
  assert.match(deleteBlockReason(data, "employees", data.employees[0]), /1 viagem/);
  assert.equal(deleteBlockReason(data, "employees", data.employees[1]), "");
  assert.equal(deleteBlockReason(data, "freights", data.freights[0]), "");
  assert.equal(nameTaken(data.trucks, " volvo ", "t2"), true);
  assert.equal(nameTaken(data.trucks, "Volvo", "t1"), false);
});
