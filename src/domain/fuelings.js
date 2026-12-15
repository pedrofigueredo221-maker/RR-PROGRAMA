/**
 * Regras de Abastecimentos, retiradas de screens/Abastecimentos.jsx.
 * Cada abastecimento gera (ou atualiza) uma despesa vinculada em "Combustível".
 */
export const roundCents = (value) => Math.round(Number(value) * 100) / 100;
export const isPositive = (value) => Number.isFinite(Number(value)) && Number(value) > 0;

/** Ordena por data e, no mesmo dia, pela quilometragem. */
export const sortFuelings = (items) =>
  [...items].sort((a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.odometer) - Number(b.odometer));

/** ARLA não é diesel: não entra na média nem no total de litros de diesel. */
export const FUEL_TYPES = [{ value: "diesel", label: "Diesel" }, { value: "arla", label: "ARLA 32" }];
export const isArla = (item) => item?.fuelType === "arla";

/** Média apenas entre tanques completos, somando litros de abastecimentos intermediários. */
export function consumptionAverage(items, entry) {
  if (isArla(entry)) return null;
  const history = sortFuelings(items.filter((item) => String(item.truckId) === String(entry.truckId) && !isArla(item)));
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

/* ---------- Preenchimento rápido ---------- */

const toNumber = (value) => Number(String(value ?? "").replace(",", "."));
const filled = (value) => String(value ?? "").trim() !== "" && Number.isFinite(toNumber(value));

/**
 * Litros × preço do litro = valor total, como na folha de papel.
 * Digitar o total (com litros preenchidos) recalcula o preço do litro.
 */
export function updateFuelingField(form, field, value) {
  const next = { ...form, [field]: value };
  if (field === "fuelType" && value === "arla") next.fullTank = false;
  const priceFromAmount = () => isPositive(toNumber(next.liters)) && filled(next.amount)
    ? String(Math.round((toNumber(next.amount) / toNumber(next.liters)) * 1000) / 1000) : "";
  if ((field === "liters" || field === "price") && filled(next.liters) && filled(next.price)) {
    next.amount = String(roundCents(toNumber(next.liters) * toNumber(next.price)));
  } else if (field === "liters") {
    next.price = priceFromAmount();
  }
  if (field === "amount") next.price = priceFromAmount();
  return next;
}

/** Último abastecimento salvo do caminhão (para sugerir motorista e mostrar o último KM). */
export function lastTruckFueling(records, truckId, editingId) {
  if (!truckId) return null;
  const history = sortFuelings(records.filter((item) => String(item.truckId) === String(truckId) && item.id !== editingId));
  return history[history.length - 1] || null;
}

/** Postos e cidades já usados, mais frequentes primeiro, para sugerir enquanto digita. */
export function usedValues(records, key) {
  const count = new Map();
  for (const item of records) {
    const value = String(item[key] || "").trim();
    if (value) count.set(value, (count.get(value) || 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([value]) => value);
}

/** Formulário em branco; com "base", mantém data, caminhão e motorista para lançar a próxima linha da folha. */
export function blankFuelingForm(today, base = null) {
  return {
    date: base?.date || today, truckId: base?.truckId || "", driverId: base?.driverId || "",
    fuelType: "diesel", liters: "", price: "", amount: "", odometer: "",
    fullTank: true, location: "", station: "", notes: "",
  };
}

const kmLabel = (value) => Number(value).toLocaleString("pt-BR");

/**
 * Avisos que não impedem salvar, mas pegam os erros comuns da folha:
 * data trocada (KM fora de ordem), dois "tanque completo" quase no mesmo KM e média estranha.
 */
export function fuelingWarnings(records, form, editingId, today) {
  const warnings = [];
  if (!form?.truckId || !form.date) return warnings;
  if (today && form.date > today) warnings.push("A data está no futuro. Confira o dia e o mês.");
  if (isArla(form) || !isPositive(form.odometer)) return warnings;

  const km = Number(form.odometer);
  const others = records.filter((item) => String(item.truckId) === String(form.truckId) && item.id !== editingId && !isArla(item) && isPositive(item.odometer));
  const before = others.find((item) => item.date < form.date && Number(item.odometer) > km);
  const after = others.find((item) => item.date > form.date && Number(item.odometer) < km);
  const wrong = before || after;
  if (wrong) {
    warnings.push(`KM fora de ordem: em ${wrong.date.split("-").reverse().join("/")} o caminhão já estava com ${kmLabel(wrong.odometer)} km. Confira a data (dia e mês) ou o KM.`);
  }

  if (form.fullTank) {
    const previousFull = sortFuelings(others.filter((item) => item.fullTank && (item.date < form.date || (item.date === form.date && Number(item.odometer) <= km))));
    const last = previousFull[previousFull.length - 1];
    if (last && km - Number(last.odometer) >= 0 && km - Number(last.odometer) < 100) {
      warnings.push(`Já existe um tanque completo a ${kmLabel(km - Number(last.odometer))} km deste. Se foi o mesmo abastecimento em dois postos, marque o anterior como "Não completou" para a média sair certa.`);
    }
    const average = previewConsumption(records, form, editingId);
    if (average !== null && (average < 1 || average > 5)) {
      warnings.push(`Média de ${average.toFixed(2).replace(".", ",")} km/l parece fora do normal. Confira KM, litros e se completou o tanque.`);
    }
  }
  return warnings;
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
export function buildFuelingEntry(form, truck, id) {
  const { price, ...rest } = form;
  const arla = isArla(form);
  return {
    ...rest,
    id,
    truckId: String(truck.id),
    fuelType: arla ? "arla" : "diesel",
    liters: Number(form.liters),
    amount: roundCents(form.amount),
    odometer: form.odometer === "" || form.odometer == null ? null : Number(form.odometer),
    fullTank: arla ? false : Boolean(form.fullTank),
    plate: truck.plate || "",
    driverId: String(form.driverId || ""),
  };
}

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
    description: `${isArla(entry) ? "ARLA" : "Abastecimento"} · ${truck.name}`,
    category: "Combustível",
    truck: truck.name,
    supplier: entry.station,
    value: entry.amount,
    notes: entry.notes,
    installments: keepInstallments ? oldExpense.installments : [{ due: entry.date, value: entry.amount, paid: 0, payments: [] }],
  };
}
