import test from "node:test";
import assert from "node:assert/strict";
import { buildReport, fortnightOf, fueledWithoutTrips, hasShortStage, monthlyCostPerKm, reportMonths, reportPeriod, shiftFortnight, variation } from "../src/domain/reports.js";

test("quinzenas: 1 a 15 e 16 ao último dia, inclusive fevereiro e virada de ano", () => {
  assert.deepEqual(fortnightOf("2026-12-15"), { month: "2026-12", half: 1 });
  assert.deepEqual(fortnightOf("2026-12-16"), { month: "2026-12", half: 2 });
  assert.deepEqual(shiftFortnight({ month: "2026-01", half: 1 }, -1), { month: "2025-12", half: 2 });
  assert.deepEqual(shiftFortnight({ month: "2026-12", half: 2 }, 1), { month: "2027-01", half: 1 });
  const feb = reportPeriod({ month: "2028-02", half: 2 }, "2028-06-01");
  assert.deepEqual([feb.start, feb.end, feb.partial], ["2028-02-16", "2028-02-29", false]);
});

test("período em andamento vai até hoje e compara os mesmos dias do anterior", () => {
  const half = reportPeriod({ month: "2026-12", half: 2 }, "2026-12-23");
  assert.deepEqual([half.start, half.end, half.partial, half.previous], ["2026-12-16", "2026-12-23", true, { start: "2026-12-01", end: "2026-12-08" }]);
  const month = reportPeriod({ month: "2026-12" }, "2026-12-23");
  assert.deepEqual([month.start, month.end, month.previous], ["2026-12-01", "2026-12-23", { start: "2026-11-01", end: "2026-11-23" }]);
  const march = reportPeriod({ month: "2026-03" }, "2026-03-30");
  assert.equal(march.previous.end, "2026-02-28", "não passa do fim do mês anterior");
  const closed = reportPeriod({ month: "2026-11" }, "2026-12-23");
  assert.deepEqual([closed.end, closed.partial, closed.previous.end], ["2026-11-30", false, "2026-10-31"]);
});

const data = {
  trucks: [{ id: "t1", name: "Volvo", plate: "FZH-0672" }],
  freights: [
    { id: "1", date: "2026-12-01", driver: "Fábio", truck: "Volvo", value: 10000, discount: 100, toll: 500, fuelActual: 3000, otherCosts: 100, commission: 10, bonus: 200, km: 1000, liters: 400 },
    { id: "2", date: "2026-12-15", driver: "fabio ", truck: "Volvo", value: 5000, toll: 0, fuelActual: 1000, commissionType: "fixed", commission: 500, km: 500, liters: 200 },
    { id: "3", date: "2026-12-16", driver: "Samuel", truck: "Volvo", value: 7000, km: 300, liters: 0 },
    { id: "4", date: "", driver: "Samuel", truck: "Volvo", value: 9999 },
  ],
  expenses: [
    { id: "a", created: "2026-12-05", truck: "Volvo", category: "Pneus", value: 800 },
    { id: "b", created: "2026-12-06", truck: "", category: "Seguro", value: 300 },
    { id: "c", created: "2026-12-06", truck: "Volvo", category: "Combustível", value: 4000, fuelingId: "x" },
  ],
  fuelings: [{ id: "x", date: "2026-12-06", truckId: "t1", liters: 600, amount: 4000 }],
};

test("relatório da quinzena: motorista, caminhão e firma batem entre si", () => {
  const report = buildReport(data, { start: "2026-12-01", end: "2026-12-15" });
  assert.equal(report.drivers.length, 1, "junta Fábio e fabio");
  const [driver] = report.drivers;
  assert.deepEqual([driver.trips, driver.revenue, driver.tripCosts, driver.commission, driver.bonus], [2, 15000, 4600, 1490, 200]);
  assert.equal(driver.profit, 15000 - 100 - 4600 - 1490 - 200);
  assert.equal(driver.average, 1500 / 600);
  assert.equal(report.total.expenses, 1100, "abastecimento não entra como despesa");
  assert.equal(report.total.profit, driver.profit - 1100);
  assert.equal(report.trucks.reduce((sum, truck) => sum + truck.profit, 0), report.total.profit);
  assert.deepEqual(report.trucks.map((truck) => [truck.name, truck.plate, truck.expenses]), [["Volvo", "FZH-0672", 800], ["Sem caminhão", "", 300]]);
  assert.equal(report.fueling.diesel, 4000);
});

test("viagem sem litros não distorce a média e viagem sem data fica fora", () => {
  const report = buildReport(data, { start: "2026-12-16", end: "2026-12-31" });
  assert.deepEqual([report.total.trips, report.total.average], [1, null]);
});

test("meses disponíveis e variação", () => {
  assert.deepEqual(reportMonths({ freights: [{ date: "2026-10-03" }] }, "2026-12-23"), ["2026-12", "2026-11", "2026-10"]);
  assert.equal(variation(150, 100), 50);
  assert.equal(variation(150, 0), null);
});

test("custo por KM usa custos e KM do mês inteiro, não só da quinzena", () => {
  const month = monthlyCostPerKm(data, "2026-12", "2027-01-10");
  // Viagens: 4600 gastos + 1690 motoristas. Despesas: 800 do Volvo e 300 sem caminhão. KM: 1000 + 500 + 300.
  assert.equal(month.trucks.volvo, (4600 + 1690 + 800) / 1800);
  assert.equal(month.total, (4600 + 1690 + 1100) / 1800);
  const partial = monthlyCostPerKm(data, "2026-12", "2026-12-10");
  assert.equal(partial.trucks.volvo, (3600 + 1190 + 800) / 1000, "mês atual vai até hoje");
});

test("KM inicial 0 não conta o hodômetro inteiro como distância", () => {
  const trip = (id, date, kmStart, km) => ({
    id, date, truck: "AYZ", value: 1000, km, liters: 500,
    emptyTrip: { kmStart, kmEnd: "969522" }, loadedTrip: { kmStart: "969522", kmEnd: "970692" },
  });
  const { total } = buildReport({ freights: [trip("1", "2026-12-02", "0", 970692), trip("2", "2026-12-03", "969442", 1250)] }, { start: "2026-12-01", end: "2026-12-15" });
  assert.equal(total.km, 1170 + 1250);
  assert.equal(total.average, 1250 / 500, "a viagem incompleta fica fora da média");
});

test("trecho de 1 km entre cidades diferentes é apontado e fica fora da média", () => {
  const trip = (destination, kmEnd) => ({ date: "2026-12-03", truck: "EUX", km: 140 + kmEnd - 200, liters: 50, value: 1,
    emptyTrip: { kmStart: "60", kmEnd: "200", origin: "A", destination: "B" }, loadedTrip: { kmStart: "200", kmEnd: String(kmEnd), origin: "B", destination } });
  assert.equal(hasShortStage(trip("Gurupi", 201)), true);
  assert.equal(hasShortStage(trip("B", 201)), false, "mesma cidade pode ser curto mesmo");
  assert.equal(hasShortStage(trip("Gurupi", 200)), false, "sem rodar não é erro de digitação");
  assert.equal(buildReport({ freights: [trip("Gurupi", 201)] }, { start: "2026-12-01", end: "2026-12-15" }).total.average, null);
});

test("caminhão abastecido sem viagem vira aviso", () => {
  const report = buildReport({ ...data, freights: [] }, { start: "2026-12-01", end: "2026-12-15" });
  assert.deepEqual(fueledWithoutTrips(report), [{ key: "volvo", name: "Volvo", count: 1, amount: 4000 }]);
});
