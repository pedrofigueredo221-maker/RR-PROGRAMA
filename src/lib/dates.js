/**
 * Datas no formato AAAA-MM-DD sempre no fuso local do computador.
 *
 * Evita `toISOString()`, que converte para UTC: no Brasil (UTC-3), depois
 * das 21h ele já devolve o dia seguinte.
 */
const pad = (value) => String(value).padStart(2, "0");

export const localISODate = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * Soma meses a uma data AAAA-MM-DD sem "pular" mês no fim do mês:
 * 31/01 + 1 mês = 28/02 (ou 29/02), e não 03/03.
 */
export function addMonthsClamped(isoDate, months) {
  const [year, month, day] = String(isoDate || "").slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) throw new Error("Data inválida.");
  const target = new Date(year, month - 1 + months, 1, 12);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return localISODate(target);
}

/** Primeiro e último dia do mês atual (ou do mês da data informada). */
export function currentMonthRange(reference = new Date()) {
  const start = new Date(reference.getFullYear(), reference.getMonth(), 1, 12);
  const end = new Date(reference.getFullYear(), reference.getMonth() + 1, 0, 12);
  return { start: localISODate(start), end: localISODate(end) };
}

/**
 * Verdadeiro quando a data cai no período. Período vazio aceita tudo;
 * período invertido (início depois do fim) não aceita nada.
 */
export function isWithinPeriod(date, startDate, endDate) {
  if (!startDate && !endDate) return true;
  if (startDate && endDate && startDate > endDate) return false;
  const day = String(date || "").slice(0, 10);
  return Boolean(day) && (!startDate || day >= startDate) && (!endDate || day <= endDate);
}
