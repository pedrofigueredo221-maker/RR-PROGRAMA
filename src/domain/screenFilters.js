import { expenseListStatus, withoutFuelings } from "./expenseAccounts.js";
import { isArla } from "./fuelings.js";
import { normalizeSearch } from "../lib/recordSearch.js";

/**
 * Campos de filtro de cada tela (ver lib/recordFilters.js).
 * Viagens e despesas guardam o NOME do caminhão; abastecimentos guardam o id.
 */
const sameId = (a, b) => String(a ?? "") === String(b ?? "") && String(a ?? "") !== "";
const yesNo = (value) => (value ? "Sim" : "Não");
const byId = (list, id) => (list || []).find((item) => sameId(item.id, id));
const plateOf = (data, truckName) => (data.trucks || [])
  .find((truck) => truckName && normalizeSearch(truck.name) === normalizeSearch(truckName))?.plate;

const tripTruck = { key: "truck", label: "Caminhão", get: (row) => row.truck };
const tripPlate = (data) => ({ key: "plate", label: "Placa", get: (row) => plateOf(data, row.truck) });
/** Uma despesa "é do dia" pela data de lançamento ou pelo vencimento de uma parcela. */
const expenseDates = (row) => [row.created, ...(row.installments || []).map((item) => item.due)];

export const freightFilters = (data) => [
  { key: "date", label: "Data específica", type: "date", get: (row) => row.date },
  { key: "driver", label: "Motorista", get: (row) => row.driver },
  tripPlate(data),
  tripTruck,
  { key: "origin", label: "Origem", get: (row) => row.origin },
  { key: "destination", label: "Destino", get: (row) => row.destination },
  { key: "stage", label: "Situação", get: (row) => (row.incomplete ? "Inacabada" : "Completa") },
];

export const fuelingFilters = (data) => {
  const truck = (row) => byId(data.trucks, row.truckId);
  return [
    { key: "date", label: "Data específica", type: "date", get: (row) => row.date },
    { key: "driver", label: "Motorista", get: (row) => byId(data.employees, row.driverId)?.name },
    { key: "plate", label: "Placa", get: (row) => truck(row)?.plate || row.plate },
    { key: "truck", label: "Caminhão", get: (row) => truck(row)?.name },
    { key: "location", label: "Cidade", get: (row) => row.location },
    { key: "station", label: "Posto", get: (row) => row.station },
    { key: "fuelType", label: "Combustível", get: (row) => (isArla(row) ? "ARLA 32" : "Diesel") },
    { key: "fullTank", label: "Tanque completo", get: (row) => (isArla(row) ? "" : yesNo(row.fullTank)) },
  ];
};

export const expenseFilters = (data) => [
  { key: "date", label: "Data específica", type: "date", get: expenseDates },
  { key: "category", label: "Categoria", get: (row) => row.category },
  tripPlate(data),
  tripTruck,
  { key: "supplier", label: "Fornecedor", get: (row) => row.supplier },
  { key: "status", label: "Situação", get: expenseListStatus },
];

export const employeeFilters = (data) => {
  const driver = (row) => (row.role || "Motorista") === "Motorista";
  const truck = (row) => (data.trucks || []).find((item) => sameId(item.driverId, row.id));
  return [
    { key: "name", label: "Nome", get: (row) => row.name },
    { key: "role", label: "Função", get: (row) => row.role || "Motorista" },
    { key: "plate", label: "Placa", get: (row) => truck(row)?.plate },
    { key: "truck", label: "Caminhão", get: (row) => (driver(row) ? truck(row)?.name || "Não vinculado" : "") },
    { key: "commissionType", label: "Tipo de comissão", get: (row) =>
      (driver(row) ? { fixed: "Valor fixo", percent: "Percentual" }[row.commissionType] : "") },
    { key: "deductToll", label: "Descontar pedágio", get: (row) => (driver(row) ? yesNo(row.deductToll === true) : "") },
    { key: "active", label: "Status", get: (row) => (row.active === false ? "Inativo" : "Ativo") },
  ];
};

export const truckFilters = (data) => [
  { key: "truck", label: "Caminhão", get: (row) => row.name },
  { key: "plate", label: "Placa", get: (row) => row.plate },
  { key: "driver", label: "Motorista", get: (row) => byId(data.employees, row.driverId)?.name || "Não vinculado" },
  { key: "lastKm", label: "Último KM", get: (row) => (row.lastKm === "" || row.lastKm == null ? "Não informado" : "Informado") },
  { key: "active", label: "Status", get: (row) => (row.active === false ? "Inativo" : "Ativo") },
];

/** A categoria só tem nome: os outros filtros olham as despesas lançadas nela. */
export const categoryFilters = (data) => {
  const expenses = withoutFuelings(data.expenses);
  const used = (row) => expenses.filter((expense) => expense.category === row.name);
  return [
    { key: "name", label: "Categoria", get: (row) => row.name },
    { key: "used", label: "Tem despesas", get: (row) => yesNo(used(row).length) },
    { key: "plate", label: "Usada na placa", get: (row) => used(row).map((item) => plateOf(data, item.truck)) },
    { key: "truck", label: "Usada no caminhão", get: (row) => used(row).map((item) => item.truck) },
    { key: "supplier", label: "Usada no fornecedor", get: (row) => used(row).map((item) => item.supplier) },
  ];
};

/**
 * Balanço Geral: os mesmos filtros valem para viagens, abastecimentos e despesas.
 * Despesa não tem motorista nem cidade; por isso sai da conta nesses dois filtros.
 */
export const balanceFilters = (data) => {
  const truck = (row) => byId(data.trucks, row.truckId);
  const isFueling = (row) => row.truckId != null;
  const rows = [...(data.freights || []), ...(data.fuelings || []), ...withoutFuelings(data.expenses)];
  return [
    { key: "date", label: "Data específica", type: "date", get: (row) => row.date || row.created },
    { key: "driver", label: "Motorista", rows, get: (row) => row.driver || byId(data.employees, row.driverId)?.name },
    { key: "plate", label: "Placa", rows, get: (row) => (isFueling(row) ? truck(row)?.plate || row.plate : plateOf(data, row.truck)) },
    { key: "truck", label: "Caminhão", rows, get: (row) => (isFueling(row) ? truck(row)?.name : row.truck) },
    { key: "city", label: "Cidade", rows, get: (row) => [row.origin, row.destination, row.location] },
  ];
};

/** Relatórios: data, placa e caminhão valem para tudo; o resto, só para viagens ou só para despesas. */
export const reportFilters = (data) => {
  const freights = data.freights || [];
  const expenses = withoutFuelings(data.expenses);
  const shared = [
    { key: "date", label: "Data específica", type: "date", get: (row) => row.date || row.created },
    { ...tripPlate(data), rows: [...freights, ...expenses] },
    { ...tripTruck, rows: [...freights, ...expenses] },
  ];
  const pick = (fields, keys, rows) => keys.map((key) => ({ ...fields.find((field) => field.key === key), rows }));
  const trips = pick(freightFilters(data), ["driver", "origin", "destination"], freights);
  const costs = pick(expenseFilters(data), ["category", "supplier"], expenses);
  return { all: [...shared, ...trips, ...costs], freights: [...shared, ...trips], expenses: [...shared, ...costs] };
};
