import { normalizeSearch } from "./recordSearch.js";

/**
 * Filtros por campo específico, usados em todas as telas com tabela.
 *
 * Um campo é descrito por { key, label, get, type?, rows? }:
 * - get(registro) devolve o valor (ou uma lista de valores) do registro;
 * - type "date" compara o dia exato; sem type vira uma lista de opções;
 * - rows (opcional) são os registros de onde saem as opções da lista.
 *
 * A comparação ignora acentos, maiúsculas e espaços repetidos.
 */
const valuesOf = (record, field) =>
  [field.get(record)].flat().map((value) => String(value ?? "").trim()).filter(Boolean);

/** Filtros preenchidos no momento. */
export const activeFilters = (fields, values = {}) => fields.filter((field) => values[field.key]);

/** Verdadeiro quando o registro atende a TODOS os filtros preenchidos. */
export const matchesFilters = (record, fields, values = {}) =>
  activeFilters(fields, values).every((field) => {
    const wanted = values[field.key];
    return valuesOf(record, field).some((value) => field.type === "date"
      ? value.slice(0, 10) === wanted
      : normalizeSearch(value) === normalizeSearch(wanted));
  });

/** Opções da lista: só o que existe nos registros, sem repetir, em ordem alfabética. */
export function filterOptions(records, field) {
  const found = new Map();
  for (const record of field.rows || records || []) {
    for (const value of valuesOf(record, field)) {
      const key = normalizeSearch(value);
      if (!found.has(key)) found.set(key, value);
    }
  }
  return [...found.values()].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
}
