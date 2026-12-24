import { freightBonus, freightCommission, freightOperatingCosts, freightProfit } from "./freightCalculations.js";
import { withoutFuelings } from "./expenseAccounts.js";
import { isArla } from "./fuelings.js";
import { normalizeSearch } from "../lib/recordSearch.js";
import { addMonthsClamped, isWithinPeriod, localISODate } from "../lib/dates.js";

/**
 * Relatórios quinzenais e mensais (somente leitura).
 *
 * Lucro = faturamento − descontos − gastos da viagem − comissão − bônus − despesas.
 * Abastecimentos entram só como informação: o diesel que conta no lucro é o da viagem.
 * Despesas contam pelo valor total, na data de lançamento (igual ao Balanço Geral).
 */
const amount = (value) => Number(value) || 0;
const sum = (list, get) => list.reduce((total, item) => total + amount(get(item)), 0);
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/* ---------- Períodos ---------- */

export const monthLabel = (month) => `${MONTHS[Number(month.slice(5, 7)) - 1]}/${month.slice(0, 4)}`;
const shiftMonth = (month, step) => addMonthsClamped(`${month}-01`, step).slice(0, 7);
const lastDay = (month) => {
  const [year, number] = month.split("-").map(Number);
  return localISODate(new Date(year, number, 0, 12));
};
const dayNumber = (iso) => Math.round(Date.parse(`${iso}T12:00:00Z`) / 86400000);
const addDays = (iso, days) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/** 1ª quinzena: dia 1 a 15. 2ª quinzena: dia 16 ao último dia do mês. */
export const fortnightOf = (iso) => ({ month: iso.slice(0, 7), half: Number(iso.slice(8, 10)) <= 15 ? 1 : 2 });
export const shiftFortnight = ({ month, half }, step) => {
  const index = half - 1 + step;
  return { month: shiftMonth(month, Math.floor(index / 2)), half: (((index % 2) + 2) % 2) + 1 };
};

/**
 * Período pronto para o relatório. Com `half` vazio é o mês; no mês atual, até hoje.
 * `previous` é o período anterior; se o atual ainda não fechou, compara os mesmos dias.
 */
export function reportPeriod({ month, half = null }, today) {
  const range = (m, h) => ({ start: h === 2 ? `${m}-16` : `${m}-01`, end: h === 1 ? `${m}-15` : lastDay(m) });
  const full = range(month, half);
  const partial = today >= full.start && today < full.end;
  const end = partial ? today : full.end;
  const before = half ? shiftFortnight({ month, half }, -1) : { month: shiftMonth(month, -1), half: null };
  const previous = range(before.month, before.half);
  if (partial) {
    const sameDays = addDays(previous.start, dayNumber(end) - dayNumber(full.start));
    if (sameDays < previous.end) previous.end = sameDays;
  }
  return { start: full.start, end, partial, previous, label: half ? `${half}ª quinzena de ${monthLabel(month)}` : `Mês de ${monthLabel(month)}` };
}

/** Meses para escolher: do primeiro lançamento até o mês atual, do mais novo para o mais antigo. */
export function reportMonths(data, today) {
  const dates = [...(data.freights || []).map((row) => row.date), ...(data.expenses || []).map((row) => row.created), ...(data.fuelings || []).map((row) => row.date)]
    .map((date) => String(date || "").slice(0, 7)).filter((month) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(month));
  const current = today.slice(0, 7);
  const first = dates.reduce((min, month) => (month < min ? month : min), current);
  const months = [dates.reduce((max, month) => (month > max ? month : max), current)];
  while (months.at(-1) > first && months.length < 60) months.push(shiftMonth(months.at(-1), -1));
  return months;
}

/* ---------- Totais ---------- */

const stagesOf = (freight) => [freight.emptyTrip, freight.loadedTrip].filter(Boolean);
/** Trecho com KM final e sem KM inicial (vazio ou 0): a conta daria o hodômetro inteiro. */
const missingStart = (stage) => amount(stage.kmEnd) > 0 && amount(stage.kmStart) <= 0;
export const hasMissingKmStart = (freight) => stagesOf(freight).some(missingStart);

/** Trecho com início e fim, mas de até 5 km entre cidades diferentes: quase sempre KM final digitado errado. */
const shortStage = (stage) => {
  const km = amount(stage.kmEnd) - amount(stage.kmStart);
  return !missingStart(stage) && km > 0 && km <= 5 && normalizeSearch(stage.origin) !== normalizeSearch(stage.destination);
};
export const hasShortStage = (freight) => stagesOf(freight).some(shortStage);

/** KM realmente rodado na viagem, sem os trechos em que falta o KM inicial. */
export function tripKm(freight) {
  if (!hasMissingKmStart(freight)) return amount(freight.km);
  return sum(stagesOf(freight).filter((stage) => !missingStart(stage)), (stage) => Math.max(0, amount(stage.kmEnd) - amount(stage.kmStart)));
}

/** Números de um conjunto de viagens e despesas. */
export function totals(freights, expenses = []) {
  // Média: só viagens com KM completo e litros lançados, para não distorcer.
  const measured = freights.filter((row) => !hasMissingKmStart(row) && !hasShortStage(row) && tripKm(row) > 0 && amount(row.liters) > 0);
  const liters = sum(measured, (row) => row.liters);
  const revenue = sum(freights, (row) => row.value);
  const km = sum(freights, tripKm);
  const tripCosts = sum(freights, freightOperatingCosts);
  const commission = sum(freights, freightCommission);
  const bonus = sum(freights, freightBonus);
  const expenseTotal = sum(expenses, (row) => row.value);
  const profit = sum(freights, freightProfit) - expenseTotal;
  return {
    trips: freights.length, km, revenue, tripCosts, commission, bonus, profit,
    discount: sum(freights, (row) => row.discount),
    toll: sum(freights, (row) => row.toll),
    fuel: sum(freights, (row) => row.fuelActual),
    other: sum(freights, (row) => row.otherCosts),
    drivers: commission + bonus,
    expenses: expenseTotal,
    average: liters > 0 ? sum(measured, tripKm) / liters : null,
    margin: revenue > 0 ? (profit / revenue) * 100 : null,
    costPerKm: km > 0 ? (tripCosts + commission + bonus + expenseTotal) / km : null,
    profitPerKm: km > 0 ? profit / km : null,
  };
}

/** Agrupa por nome ignorando acento, maiúscula e espaço ("Fábio " = "fabio"). */
function groupBy(rows, nameOf, emptyName) {
  const groups = new Map();
  for (const row of rows) {
    const name = String(nameOf(row) || "").trim() || emptyName;
    const key = normalizeSearch(name);
    if (!groups.has(key)) groups.set(key, { key, name, rows: [] });
    groups.get(key).rows.push(row);
  }
  return groups;
}

/** Monta todos os números de um período. */
export function buildReport(data, { start, end }) {
  const inside = (date) => Boolean(date) && isWithinPeriod(date, start, end);
  const byDate = (key) => (a, b) => String(a[key]).localeCompare(String(b[key]));
  const freights = (data.freights || []).filter((row) => inside(row.date)).sort(byDate("date"));
  const expenses = withoutFuelings(data.expenses).filter((row) => inside(row.created)).sort(byDate("created"));
  const truckById = new Map((data.trucks || []).map((truck) => [String(truck.id), truck]));
  const fuelings = (data.fuelings || []).filter((row) => inside(row.date)).sort(byDate("date"))
    .map((row) => ({ ...row, truck: truckById.get(String(row.truckId))?.name || "" }));
  const plates = new Map((data.trucks || []).map((truck) => [normalizeSearch(truck.name), truck.plate]));

  const byRevenue = (a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name, "pt-BR");
  const drivers = [...groupBy(freights, (row) => row.driver, "Sem motorista").values()]
    .map(({ key, name, rows }) => ({ key, name, freights: rows, ...totals(rows) })).sort(byRevenue);

  const EMPTY_TRUCK = "Sem caminhão";
  const truckTrips = groupBy(freights, (row) => row.truck, EMPTY_TRUCK);
  const truckCosts = groupBy(expenses, (row) => row.truck, EMPTY_TRUCK);
  const truckFuel = groupBy(fuelings, (row) => row.truck, EMPTY_TRUCK);
  const trucks = [...new Set([...truckTrips.keys(), ...truckCosts.keys(), ...truckFuel.keys()])].map((key) => {
    const trips = truckTrips.get(key)?.rows || [];
    const costs = truckCosts.get(key)?.rows || [];
    const fuel = truckFuel.get(key)?.rows || [];
    const name = (truckTrips.get(key) || truckCosts.get(key) || truckFuel.get(key)).name;
    return { key, name, plate: plates.get(key) || "", freights: trips, expenseRows: costs, fuelings: fuel, ...totals(trips, costs) };
  }).sort(byRevenue);

  const categories = [...groupBy(expenses, (row) => row.category, "Sem categoria").values()]
    .map(({ key, name, rows }) => ({ key, name, count: rows.length, total: sum(rows, (row) => row.value) }))
    .sort((a, b) => b.total - a.total);

  const diesel = fuelings.filter((row) => !isArla(row));
  return {
    start, end, freights, expenses, drivers, trucks, categories,
    total: totals(freights, expenses),
    fueling: { liters: sum(diesel, (row) => row.liters), diesel: sum(diesel, (row) => row.amount), arla: sum(fuelings.filter(isArla), (row) => row.amount) },
  };
}

/**
 * Custo por KM do mês: todos os custos do mês ÷ KM rodados no mês (no mês atual, até hoje).
 * Vale também dentro do relatório da quinzena. Devolve o total e o valor de cada caminhão.
 */
export function monthlyCostPerKm(data, month, today) {
  const report = buildReport(data, reportPeriod({ month }, today));
  return { freights: report.freights, total: report.total.costPerKm, trucks: Object.fromEntries(report.trucks.map((truck) => [truck.key, truck.costPerKm])) };
}

/** Caminhões com abastecimento e nenhuma viagem no período: falta lançar viagem ou o diesel não foi descontado. */
export const fueledWithoutTrips = (report) => report.trucks
  .filter((truck) => truck.fuelings.length > 0 && truck.trips === 0)
  .map((truck) => ({ key: truck.key, name: truck.name, count: truck.fuelings.length, amount: sum(truck.fuelings, (row) => row.amount) }));

/** Variação percentual em relação ao período anterior; null quando não há base. */
export const variation = (current, previous) =>
  (previous === null || current === null || previous <= 0 ? null : ((current - previous) / previous) * 100);
