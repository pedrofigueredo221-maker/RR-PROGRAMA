import test from "node:test";
import assert from "node:assert/strict";
import {
  lastTruckKmFromFreights,
  stageDieselPrice,
  stageFuelTotal,
  suggestedKmStart,
  syncTrucksLastKm,
  updateStageField,
} from "../src/domain/freightStages.js";

test("valor abastecido = litros × valor do litro", () => {
  assert.equal(stageFuelTotal("50", "6"), "300");
  assert.equal(stageFuelTotal("123.4", "6.159"), "760.02");
  assert.equal(stageFuelTotal("50", ""), "");
  assert.equal(stageFuelTotal("", "6"), "");
  assert.equal(stageFuelTotal("0", "6"), "0");
});

test("digitar litros ou valor do litro recalcula o valor abastecido", () => {
  let stage = { liters: "", dieselPrice: "", fuelTotal: "" };
  stage = updateStageField(stage, "liters", "50");
  assert.equal(stage.fuelTotal, "");
  stage = updateStageField(stage, "dieselPrice", "6");
  assert.equal(stage.fuelTotal, "300");
  stage = updateStageField(stage, "liters", "60");
  assert.equal(stage.fuelTotal, "360");
  assert.equal(updateStageField(stage, "toll", "40").fuelTotal, "360");
});

test("frete antigo sem valor do litro deduz o preço do total salvo", () => {
  const old = { liters: "100", fuelTotal: "615.9" };
  assert.equal(stageDieselPrice(old), "6.159");
  assert.equal(updateStageField(old, "liters", "50").fuelTotal, "307.95");
});

const freights = [
  { id: "a", truck: "Scania", emptyTrip: { date: "2026-12-05", kmEnd: "899800" }, loadedTrip: { date: "2026-12-06", kmEnd: "900200" } },
  { id: "b", truck: "Scania", emptyTrip: { date: "2026-12-01", kmEnd: "898000" }, loadedTrip: { date: "2026-12-02", kmEnd: "898500" } },
  { id: "c", truck: "Volvo", emptyTrip: { date: "2026-12-07", kmEnd: "120000" }, loadedTrip: { date: "", kmEnd: "" } },
];

test("último KM do caminhão vem da viagem mais recente", () => {
  assert.deepEqual(lastTruckKmFromFreights(freights, "Scania"), { km: 900200, date: "2026-12-06" });
  assert.deepEqual(lastTruckKmFromFreights(freights, "Scania", "a"), { km: 898500, date: "2026-12-02" });
  // Frete inacabado: usa o KM final da viagem vazia.
  assert.deepEqual(lastTruckKmFromFreights(freights, "Volvo"), { km: 120000, date: "2026-12-07" });
  assert.equal(lastTruckKmFromFreights(freights, "DAF"), null);
});

test("salvar frete grava o último KM no cadastro do caminhão", () => {
  const trucks = [{ name: "Scania" }, { name: "Volvo", lastKm: 1 }, { name: "DAF" }];
  const synced = syncTrucksLastKm(trucks, freights, ["Scania"]);
  assert.equal(synced[0].lastKm, 900200);
  assert.equal(synced[0].lastKmDate, "2026-12-06");
  assert.equal(synced[1].lastKm, 1);
  assert.equal(synced[2], trucks[2]);
});

test("KM inicial sugerido para a próxima viagem", () => {
  assert.equal(suggestedKmStart({ name: "Scania", lastKm: 900200, lastKmDate: "2026-12-06" }, freights), "900200");
  // Cadastro sem o campo (dados antigos): usa as viagens.
  assert.equal(suggestedKmStart({ name: "Scania" }, freights), "900200");
  // Ajuste manual mais novo que a última viagem vale.
  assert.equal(suggestedKmStart({ name: "Scania", lastKm: 900350, lastKmDate: "2026-12-08" }, freights), "900350");
  // Viagem mais nova que o cadastro vale.
  assert.equal(suggestedKmStart({ name: "Scania", lastKm: 898500, lastKmDate: "2026-12-02" }, freights), "900200");
  assert.equal(suggestedKmStart(undefined, freights), "");
});
