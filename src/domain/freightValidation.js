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
