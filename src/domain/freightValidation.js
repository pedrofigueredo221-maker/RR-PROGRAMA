/**
 * Validação do frete em duas etapas (Viagem Vazia + Viagem Carregada),
 * retirada de EditablePage para poder ser testada.
 *
 * Retorna a mensagem de erro, ou "" quando o formulário pode ser salvo.
 * Zero é um valor aceito em todos os campos numéricos (PRs #216 e #218):
 * só o campo vazio é recusado.
 */
const STAGE_FIELDS = ["date", "origin", "destination", "kmStart", "kmEnd", "liters", "fuelTotal", "toll"];
const filled = (value) => String(value ?? "").trim() !== "";
const number = (value) => Math.max(0, Number(value) || 0);

export function freightStagesError(form) {
  if (!form?.emptyTrip || !form?.loadedTrip) return "";
  const trips = [form.emptyTrip, form.loadedTrip];
  const invalidTrip = trips.some((stage) => !STAGE_FIELDS.every((key) => filled(stage[key])) || number(stage.kmEnd) < number(stage.kmStart));
  if (invalidTrip || form.loadedTrip.date < form.emptyTrip.date) return "Confira as datas, quilômetros e abastecimentos das duas viagens.";
  const missingFinancial = !form.driver || !form.truck || !form.commissionType || form.commission === "" || form.value === ""
    || (form.received === "" && form.currentBalance === "");
  if (missingFinancial) return "Preencha todos os campos financeiros obrigatórios.";
  return "";
}

/* ---------- Frete inacabado ---------- */

const pick = (form, path) => path.split(".").reduce((value, key) => value?.[key], form);

/** Mínimo para salvar um frete como INACABADO. */
export const MINIMUM_FREIGHT_FIELDS = [
  ["driver", "Motorista"],
  ["emptyTrip.date", "Data da viagem vazia"],
  ["emptyTrip.origin", "Origem da viagem vazia"],
  ["commission", "Comissão"],
  ["truck", "Caminhão"],
];

/** Campos de topo que podem ficar em branco num frete inacabado (restaurados ao reabrir). */
export const DRAFT_TOP_FIELDS = ["value", "discount", "commissionType", "commission", "bonus", "otherCosts", "received", "currentBalance"];

/** Nomes dos campos mínimos que ainda faltam. */
export const freightMinimumMissing = (form) =>
  MINIMUM_FREIGHT_FIELDS.filter(([path]) => !filled(pick(form, path))).map(([, label]) => label);

/** Erros que impedem salvar mesmo um frete inacabado (dados contraditórios). */
export function freightContradiction(form) {
  const trips = [form?.emptyTrip || {}, form?.loadedTrip || {}];
  if (trips.some((stage) => filled(stage.kmStart) && filled(stage.kmEnd) && number(stage.kmEnd) < number(stage.kmStart))) {
    return "O KM final não pode ser menor que o inicial.";
  }
  if (filled(trips[0].date) && filled(trips[1].date) && trips[1].date < trips[0].date) {
    return "A data da viagem carregada não pode ser anterior à data da viagem vazia.";
  }
  return "";
}

/**
 * Como o frete em etapas pode ser salvo:
 * "complete" — tudo preenchido; "incomplete" — só o mínimo (vira INACABADO);
 * "blocked" — falta o mínimo ou há dado contraditório.
 */
export function freightSaveMode(form) {
  if (freightContradiction(form)) return "blocked";
  if (!freightStagesError(form)) return "complete";
  return freightMinimumMissing(form).length ? "blocked" : "incomplete";
}
