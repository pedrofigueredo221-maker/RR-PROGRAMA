/**
 * Regras das etapas do frete (Viagem Vazia + Viagem Carregada) e do KM do caminhão.
 * Funções puras, sem React, para poderem ser testadas.
 */
const filled = (value) => String(value ?? "").trim() !== "";
const number = (value) => Math.max(0, Number(value) || 0);
const round = (value, digits) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/**
 * Valor do litro da etapa.
 * Fretes antigos só guardavam litros + valor abastecido: o preço é deduzido deles.
 */
export function stageDieselPrice(stage = {}) {
  if (stage.dieselPrice !== undefined) return stage.dieselPrice;
  if (filled(stage.fuelTotal) && number(stage.liters) > 0) {
    return String(round(number(stage.fuelTotal) / number(stage.liters), 3));
  }
  return "";
}

/** Valor abastecido = litros × valor do litro (vazio enquanto faltar um dos dois). */
export function stageFuelTotal(liters, dieselPrice) {
  if (!filled(liters) || !filled(dieselPrice)) return "";
  return String(round(number(liters) * number(dieselPrice), 2));
}

/** Atualiza um campo da etapa, recalculando o valor abastecido quando mudam litros ou valor do litro. */
export function updateStageField(stage = {}, field, next) {
  if (field !== "liters" && field !== "dieselPrice") return { ...stage, [field]: next };
  const liters = field === "liters" ? next : stage.liters;
  const dieselPrice = field === "dieselPrice" ? next : stageDieselPrice(stage);
  return { ...stage, liters, dieselPrice, fuelTotal: stageFuelTotal(liters, dieselPrice) };
}

/* ---------- KM do caminhão ---------- */

/** Data e KM final da última etapa preenchida do frete. */
function freightLastKm(freight = {}) {
  const stages = [freight.loadedTrip, freight.emptyTrip].filter(Boolean);
  const stage = stages.find((item) => filled(item.kmEnd));
  if (!stage) return null;
  return { km: number(stage.kmEnd), date: stage.date || freight.date || "" };
}

/**
 * Último KM final registrado nas viagens de um caminhão:
 * a viagem mais recente pela data; no empate, o maior KM.
 */
export function lastTruckKmFromFreights(freights = [], truckName, ignoreId) {
  let best = null;
  for (const freight of freights) {
    if (!truckName || freight.truck !== truckName || (ignoreId && freight.id === ignoreId)) continue;
    const last = freightLastKm(freight);
    if (!last) continue;
    if (!best || last.date > best.date || (last.date === best.date && last.km > best.km)) best = last;
  }
  return best;
}

/** Atualiza o "último KM" no cadastro dos caminhões afetados por um frete salvo/excluído. */
export function syncTrucksLastKm(trucks = [], freights = [], truckNames = []) {
  const names = new Set(truckNames.filter(Boolean));
  return trucks.map((truck) => {
    if (!names.has(truck.name)) return truck;
    const last = lastTruckKmFromFreights(freights, truck.name);
    if (!last) return truck;
    return { ...truck, lastKm: last.km, lastKmDate: last.date };
  });
}

/** KM inicial sugerido para uma nova viagem do caminhão. */
export function suggestedKmStart(truck, freights = [], ignoreId) {
  if (!truck) return "";
  const fromFreights = lastTruckKmFromFreights(freights, truck.name, ignoreId);
  if (filled(truck.lastKm)) {
    // O cadastro vale, a não ser que exista viagem mais nova do que a data guardada nele.
    if (!fromFreights || !truck.lastKmDate || truck.lastKmDate >= fromFreights.date) return String(truck.lastKm);
  }
  return fromFreights ? String(fromFreights.km) : "";
}
