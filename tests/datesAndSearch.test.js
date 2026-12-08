import test from "node:test";
import assert from "node:assert/strict";
import { addMonthsClamped, currentMonthRange, isWithinPeriod, localISODate } from "../src/lib/dates.js";
import { matchesRecordSearch, normalizeSearch } from "../src/lib/recordSearch.js";
import { freightStagesError } from "../src/domain/freightValidation.js";

test("data local não vira o dia seguinte à noite", () => {
  // 22h30 no horário local: toISOString() (UTC) já marcaria o dia 8 no Brasil.
  assert.equal(localISODate(new Date(2026, 11, 7, 22, 30)), "2026-12-07");
  assert.equal(localISODate(new Date(2026, 0, 1, 0, 5)), "2026-01-01");
});

test("soma de meses respeita o último dia do mês", () => {
  assert.equal(addMonthsClamped("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonthsClamped("2026-03-31", 1), "2026-04-30");
  assert.equal(addMonthsClamped("2026-12-15", 2), "2027-02-15");
  assert.throws(() => addMonthsClamped("", 1), /Data inválida/);
});

test("período do mês atual e filtro de período", () => {
  assert.deepEqual(currentMonthRange(new Date(2026, 1, 10)), { start: "2026-02-01", end: "2026-02-28" });
  assert.equal(isWithinPeriod("2026-02-10", "2026-02-01", "2026-02-28"), true);
  assert.equal(isWithinPeriod("2026-03-01", "2026-02-01", "2026-02-28"), false);
  assert.equal(isWithinPeriod("", "", ""), true);
  assert.equal(isWithinPeriod("2026-02-10", "2026-02-28", "2026-02-01"), false);
});

test("busca ignora acentos, maiúsculas e ordem das palavras", () => {
  const expense = { description: "Óleo do motor", category: "Manutenção", supplier: "Auto Peças São João" };
  const fields = ["description", "category", "supplier"];
  assert.equal(normalizeSearch("  ÓLEO   Motor "), "oleo motor");
  assert.equal(matchesRecordSearch(expense, "oleo motor", fields), true);
  assert.equal(matchesRecordSearch(expense, "motor oleo", fields), true);
  assert.equal(matchesRecordSearch(expense, "manutencao sao joao", fields), true);
  assert.equal(matchesRecordSearch(expense, "pneu", fields), false);
});

const stage = (overrides = {}) => ({ date: "2026-12-01", origin: "Capivari", destination: "Campinas", kmStart: "100", kmEnd: "180", liters: "0", fuelTotal: "0", toll: "0", ...overrides });
const freight = (overrides = {}) => ({
  emptyTrip: stage(), loadedTrip: stage({ date: "2026-12-02", kmStart: "180", kmEnd: "300", liters: "40", fuelTotal: "250" }),
  driver: "Motorista", truck: "Caminhão 1", commissionType: "percent", commission: "13", value: "3000", received: "0", currentBalance: "",
  ...overrides,
});

test("frete com Viagem Vazia sem diesel (zero) pode ser salvo", () => {
  assert.equal(freightStagesError(freight()), "");
});

test("frete em etapas recusa campo vazio, km invertido e datas fora de ordem", () => {
  assert.match(freightStagesError(freight({ emptyTrip: stage({ liters: "" }) })), /datas, quilômetros/);
  assert.match(freightStagesError(freight({ emptyTrip: stage({ kmEnd: "50" }) })), /datas, quilômetros/);
  assert.match(freightStagesError(freight({ loadedTrip: stage({ date: "2026-11-30" }) })), /datas, quilômetros/);
  assert.match(freightStagesError(freight({ driver: "" })), /financeiros/);
});

test("frete sem etapas não passa pela validação de etapas", () => {
  assert.equal(freightStagesError({ value: "100" }), "");
});

import { freightContradiction, freightMinimumMissing, freightSaveMode } from "../src/domain/freightValidation.js";

const minimal = () => ({
  emptyTrip: { date: "2026-12-07", origin: "Gurupi - TO", destination: "", kmStart: "578875", kmEnd: "", liters: "", fuelTotal: "", toll: "" },
  loadedTrip: { date: "", origin: "", destination: "", kmStart: "", kmEnd: "", liters: "", fuelTotal: "", toll: "" },
  driver: "Anderson", truck: "EUX - FH Volvo 460", commissionType: "percent", commission: "13", value: "", received: "", currentBalance: "",
});

test("frete com só motorista, data e origem da viagem vazia, comissão e caminhão salva como inacabado", () => {
  assert.deepEqual(freightMinimumMissing(minimal()), []);
  assert.equal(freightSaveMode(minimal()), "incomplete");
});

test("sem o mínimo, o frete não pode ser salvo e informa o que falta", () => {
  const form = { ...minimal(), driver: "", emptyTrip: { ...minimal().emptyTrip, origin: "" } };
  assert.deepEqual(freightMinimumMissing(form), ["Motorista", "Origem da viagem vazia"]);
  assert.equal(freightSaveMode(form), "blocked");
});

test("dados contraditórios bloqueiam até o frete inacabado", () => {
  const form = minimal();
  form.emptyTrip.kmEnd = "100";
  assert.match(freightContradiction(form), /KM final/);
  assert.equal(freightSaveMode(form), "blocked");
});

test("frete completo continua salvando normalmente", () => {
  assert.equal(freightSaveMode(freight()), "complete");
});
