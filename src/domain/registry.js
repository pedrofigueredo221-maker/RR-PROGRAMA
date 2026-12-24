import { normalizeSearch } from "../lib/recordSearch.js";

/**
 * Regras de Cadastros. Viagens guardam o NOME do motorista e do caminhão;
 * despesas, o nome do caminhão; abastecimentos, o id dos dois.
 */
const sameId = (a, b) => String(a ?? "") !== "" && String(a) === String(b);
const plural = (count, one, many) => (count === 1 ? `1 ${one}` : `${count} ${many}`);

/** Troca o nome nos registros já lançados, para o histórico acompanhar o cadastro. Só o nome muda. */
const rename = (list, field, oldName, newName) =>
  (list || []).map((row) => (oldName && row[field] === oldName ? { ...row, [field]: newName } : row));

export function renameTruck(data, oldName, newName) {
  if (!oldName || oldName === newName) return {};
  return { freights: rename(data.freights, "truck", oldName, newName), expenses: rename(data.expenses, "truck", oldName, newName) };
}

export function renameEmployee(data, oldName, newName) {
  if (!oldName || oldName === newName) return {};
  return { freights: rename(data.freights, "driver", oldName, newName) };
}

/** Dois cadastros com o mesmo nome misturariam o histórico. */
export const nameTaken = (list, name, ignoreId) =>
  (list || []).some((row) => !sameId(row.id, ignoreId) && normalizeSearch(row.name) === normalizeSearch(name));

/** Motivo para não excluir um caminhão ou funcionário que já tem lançamentos, ou "". */
export function deleteBlockReason(data, collection, record) {
  const truck = collection === "trucks";
  if (!truck && collection !== "employees") return "";
  const count = (list, test) => (list || []).filter(test).length;
  const trips = count(data.freights, (row) => record.name && row[truck ? "truck" : "driver"] === record.name);
  const fuelings = count(data.fuelings, (row) => sameId(row[truck ? "truckId" : "driverId"], record.id));
  const expenses = truck ? count(data.expenses, (row) => record.name && row.truck === record.name && !row.fuelingId) : 0;
  const used = [
    trips && plural(trips, "viagem", "viagens"),
    fuelings && plural(fuelings, "abastecimento", "abastecimentos"),
    expenses && plural(expenses, "despesa", "despesas"),
  ].filter(Boolean);
  return used.length
    ? `${record.name} já tem ${used.join(", ")} e não pode ser excluído, para não perder o histórico. Para tirar das listas, edite o cadastro e desmarque "Ativo".`
    : "";
}
