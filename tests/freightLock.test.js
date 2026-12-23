import test from "node:test";
import assert from "node:assert/strict";
import { changedFreightCode, currentFreightCode } from "../scripts/freight-lock.mjs";
import { freightBase, freightBonus, freightCommission, freightCost, freightDriverPayment, freightNet, freightOperatingCosts, freightProfit } from "../src/domain/freightCalculations.js";

test("CONGELADO: o código dos cálculos de Fretes é o aprovado pelo proprietário", () => {
  assert.deepEqual(changedFreightCode(), [], "Cálculo de Fretes alterado. Só pode mudar com autorização expressa do proprietário.");
});

test("a trava percebe qualquer alteração", () => {
  const code = { ...currentFreightCode(), "src/domain/freightCalculations.js": "outro" };
  assert.deepEqual(changedFreightCode(code), ["src/domain/freightCalculations.js"]);
});

// Resultados fixos, calculados à mão: não dependem de como o código está escrito.
const close = (actual, expected, name) => assert.ok(Math.abs(actual - expected) < 0.001, `${name}: ${actual} ≠ ${expected}`);
const results = (freight) => ({
  base: freightBase(freight), commission: freightCommission(freight), bonus: freightBonus(freight), costs: freightOperatingCosts(freight),
  driver: freightDriverPayment(freight), total: freightCost(freight), profit: freightProfit(freight), net: freightNet(freight),
});
const cases = [
  ["comissão percentual com pedágio descontado da base",
    { value: 10000, discount: 200, toll: 800, fuelActual: 3000, otherCosts: 50, commission: 13, commissionType: "percent", deductToll: true, bonus: 150 },
    { base: 9000, commission: 1170, bonus: 150, costs: 3850, driver: 1320, total: 5170, profit: 4630, net: 7980 }],
  ["comissão percentual sem descontar o pedágio",
    { value: 10000, discount: 200, toll: 800, fuelActual: 3000, otherCosts: 50, commission: 13, commissionType: "percent", deductToll: false, bonus: 150 },
    { base: 9800, commission: 1274, bonus: 150, costs: 3850, driver: 1424, total: 5274, profit: 4526, net: 8676 }],
  ["comissão em valor fixo",
    { value: 5000, toll: 100, fuelActual: 1500, commission: 600, commissionType: "fixed", deductToll: true },
    { base: 4900, commission: 600, bonus: 0, costs: 1600, driver: 600, total: 2200, profit: 2800, net: 4300 }],
];
for (const [name, freight, expected] of cases) {
  test(`CONGELADO: ${name}`, () => {
    const actual = results(freight);
    for (const key of Object.keys(expected)) close(actual[key], expected[key], key);
  });
}
