import test from "node:test";
import assert from "node:assert/strict";
import { cellSortValue, compareCells } from "../src/lib/tableSort.js";

test("reconhece datas, valores em R$, números e texto", () => {
  assert.deepEqual(cellSortValue("08/12/2026"), { type: "number", value: 20261208 });
  assert.deepEqual(cellSortValue("R$ 7.214,57"), { type: "number", value: 7214.57 });
  assert.deepEqual(cellSortValue("13%"), { type: "number", value: 13 });
  assert.deepEqual(cellSortValue("2,83 km/L"), { type: "number", value: 2.83 });
  assert.deepEqual(cellSortValue("Diego"), { type: "text", value: "diego" });
  assert.deepEqual(cellSortValue("—"), { type: "empty", value: null });
});

test("ordena datas pela data real, não pelo texto", () => {
  const dates = ["03/12/2026", "08/12/2026", "01/12/2026", "15/11/2026"];
  assert.deepEqual([...dates].sort((a, b) => compareCells(a, b)), ["15/11/2026", "01/12/2026", "03/12/2026", "08/12/2026"]);
  assert.deepEqual([...dates].sort((a, b) => compareCells(a, b, "desc"))[0], "08/12/2026");
});

test("ordena valores em R$ pelo número", () => {
  const values = ["R$ 9.531,73", "R$ 14.000,00", "R$ 785,43"];
  assert.deepEqual([...values].sort((a, b) => compareCells(a, b)), ["R$ 785,43", "R$ 9.531,73", "R$ 14.000,00"]);
});

test("vazios ficam no fim nas duas direções", () => {
  assert.ok(compareCells("—", "Diego") > 0);
  assert.ok(compareCells("—", "Diego", "desc") > 0);
});

test("texto com acentos em ordem alfabética", () => {
  const names = ["Gurupi - TO", "Anápolis - GO", "Saltinho - SP"];
  assert.deepEqual([...names].sort((a, b) => compareCells(a, b)), ["Anápolis - GO", "Gurupi - TO", "Saltinho - SP"]);
});
