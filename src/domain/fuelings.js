/**
 * Regras de Abastecimentos, retiradas de screens/Abastecimentos.jsx.
 * Cada abastecimento gera (ou atualiza) uma despesa vinculada em "Combustível".
 */
export const roundCents = (value) => Math.round(Number(value) * 100) / 100;
export const isPositive = (value) => Number.isFinite(Number(value)) && Number(value) > 0;

/** Ordena por data e, no mesmo dia, pela quilometragem. */
export const sortFuelings = (items) =>
  [...items].sort((a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.odometer) - Number(b.odometer));

/** Média apenas entre tanques completos, somando litros de abastecimentos intermediários. */
export function consumptionAverage(items, entry) {
  const history = sortFuelings(items.filter((item) => String(item.truckId) === String(entry.truckId)));
  const index = history.findIndex((item) => item.id === entry.id);
  if (index < 0 || !entry.fullTank || !isPositive(entry.odometer)) return null;
  let previous = index - 1;
  while (previous >= 0 && !history[previous].fullTank) previous--;
  if (previous < 0 || !isPositive(history[previous].odometer)) return null;
  const distance = Number(entry.odometer) - Number(history[previous].odometer);
  const liters = history.slice(previous + 1, index + 1).reduce((sum, item) => sum + Number(item.liters || 0), 0);
  return distance > 0 && liters > 0 ? distance / liters : null;
}

/** Média (km/l) do formulário aberto, considerando o histórico já salvo. */
export function previewConsumption(records, form, editingId) {
  if (!form || !form.truckId || !form.date || !isPositive(form.odometer) || !isPositive(form.liters) || !form.fullTank) return null;
  const candidate = { ...form, id: editingId || "__fueling_preview__", liters: Number(form.liters), odometer: Number(form.odometer) };
  const history = editingId ? records.map((item) => item.id === editingId ? candidate : item) : [...records, candidate];
  return consumptionAverage(history, candidate);
}

/** A despesa vinculada já tem pagamento? */
export const expenseHasPayments = (expense) =>
  Boolean(expense?.installments?.some((item) => Number(item.paid || 0) > 0 || (item.payments || []).length));

/**
 * Confere o formulário e devolve a mensagem de erro, ou "" se puder salvar.
 * Com pagamento na despesa vinculada, valor, caminhão e data ficam travados.
 */
export function fuelingFormError({ form, truck, existing, linkedExpense }) {
  const badOdometer = form.odometer !== "" && (!Number.isFinite(Number(form.odometer)) || Number(form.odometer) < 0);
  if (!truck || !form.date || !isPositive(form.liters) || !isPositive(form.amount) || badOdometer) {
    return "Confira caminhão, data, litros, valor e quilometragem.";
  }
  const lockedChanged = roundCents(linkedExpense?.value) !== roundCents(form.amount)
    || String(existing?.truckId) !== String(form.truckId)
    || existing?.date !== form.date;
  if (expenseHasPayments(linkedExpense) && lockedChanged) {
    return "A despesa vinculada já tem pagamentos. Não é permitido alterar valor, caminhão ou data.";
  }
  return "";
}

/** Registro de abastecimento pronto para salvar. */
export const buildFuelingEntry = (form, truck, id) => ({
  ...form,
  id,
  truckId: String(truck.id),
  liters: Number(form.liters),
  amount: roundCents(form.amount),
  odometer: form.odometer === "" ? null : Number(form.odometer),
  fullTank: Boolean(form.fullTank),
  plate: truck.plate || "",
  driverId: String(form.driverId || ""),
});

/**
 * Despesa vinculada ao abastecimento. Parcelas com pagamento são preservadas;
 * caso contrário vira uma parcela única com vencimento na data do abastecimento.
 */
export function buildFuelingExpense(entry, truck, oldExpense, expenseId) {
  const keepInstallments = oldExpense?.installments?.some((item) => Number(item.paid || 0) > 0);
  return {
    ...(oldExpense || {}),
    id: expenseId,
    fuelingId: entry.id,
    created: entry.date,
    description: `Abastecimento · ${truck.name}`,
    category: "Combustível",
    truck: truck.name,
    supplier: entry.station,
    value: entry.amount,
    notes: entry.notes,
    installments: keepInstallments ? oldExpense.installments : [{ due: entry.date, value: entry.amount, paid: 0, payments: [] }],
  };
}
