import { withoutFuelings } from "../domain/expenseAccounts.js";
import { useEffect } from "react";
import { money, dateLabel } from "../lib/formatters.js";
import { freightBonus, freightCommission, freightDriverPayment, freightOperatingCosts, freightProfit } from "../domain/freightCalculations.js";
import "../styles/balanco-geral.css";

const amount = (value) => Number(value) || 0;
const titles = {
  revenue: "Faturamento do período",
  costs: "Custo das viagens",
  profit: "Lucro estimado",
  drivers: "Pagamento dos motoristas",
};
const routeOf = (f) => (f.origin && f.destination ? f.origin + " → " + f.destination : f.origin || f.destination || "");
const freightRow = (f, i, detail, value) => ({
  id: f.id || i,
  sourceId: f.id,
  sourcePage: "freights",
  date: f.date,
  description: [f.driver, routeOf(f)].filter(Boolean).join(" · "),
  detail,
  value,
});
export default function BalanceDetailDialog({ type, startDate, endDate, data, onClose, onOpenRecord }) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  const inRange = (date) =>
    Boolean(
      startDate &&
      endDate &&
      startDate <= endDate &&
      date &&
      String(date).slice(0, 10) >= startDate &&
      String(date).slice(0, 10) <= endDate,
    );
  const freights = Array.isArray(data.freights) ? data.freights : [];
  const expenses = withoutFuelings(data.expenses);
  const selectedFreights = freights.filter((f) => inRange(f.date));
  const selectedExpenses = expenses.filter((e) => inRange(e.created));
  const rows =
    type === "revenue"
      ? selectedFreights.map((f, i) => freightRow(f, i, "Valor do frete", amount(f.value)))
      : type === "costs"
        ? selectedFreights
            .map((f, i) =>
              freightRow(
                f,
                i,
                "Pedágio " + money(f.toll) + " · Combustível " + money(f.fuelActual) + " · Outros " + money(f.otherCosts),
                freightOperatingCosts(f),
              ),
            )
            .filter((r) => r.value > 0)
        : type === "drivers"
          ? selectedFreights
              .map((f, i) =>
                freightRow(f, i, "Comissão " + money(freightCommission(f)) + " · Bônus " + money(freightBonus(f)), freightDriverPayment(f)),
              )
              .filter((r) => r.value > 0)
          : [
              ...selectedFreights.map((f, i) => ({
                ...freightRow(
                  f,
                  i,
                  "Frete " + money(f.value) + " · Custos " + money(freightOperatingCosts(f)) + " · Comissão " + money(freightCommission(f)),
                  freightProfit(f),
                ),
                id: "f" + (f.id || i),
              })),
              ...selectedExpenses.map((e, i) => ({
                id: "e" + (e.id || i),
                sourceId: e.id,
                sourcePage: "expenses",
                date: e.created,
                description: e.description || e.category || "Despesa",
                detail: "Despesa do período deduzida do lucro",
                value: -amount(e.value),
              })),
            ];
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const periodLabel = `Período: ${dateLabel(startDate)} - ${dateLabel(endDate)}`;
  return (
    <div
      className="balance-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="balance-dialog" role="dialog" aria-modal="true" aria-labelledby="balance-dialog-title">
        <header className="balance-dialog-header">
          <div>
            <p className="balance-dialog-kicker">BALANÇO GERAL · DETALHAMENTO</p>
            <h2 id="balance-dialog-title">{titles[type]}</h2>
            <p>{periodLabel}</p>
          </div>
          <button type="button" className="balance-close" onClick={onClose} aria-label="Fechar relatório">
            ×
          </button>
        </header>
        <div className="balance-dialog-total">
          <span>Total do indicador</span>
          <strong>{money(total)}</strong>
          <small>{rows.length} registro(s) compondo o valor</small>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Origem dos dados</th>
                <th>Composição</th>
                <th>Valor</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className={r.sourceId ? "balance-data-row" : undefined}
                  title={r.sourceId ? "Clique para abrir o registro" : undefined}
                  onClick={() => {
                    if (r.sourceId && onOpenRecord) {
                      onClose();
                      onOpenRecord(r.sourcePage, r.sourceId);
                    }
                  }}
                >
                  <td>{dateLabel(r.date)}</td>
                  <td>{r.description || "Não informado"}</td>
                  <td>{r.detail}</td>
                  <td className="numeric">{money(r.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <p className="balance-empty">Nenhum lançamento encontrado para este indicador.</p>}
        <footer className="balance-dialog-footer">
          <span>Consulta somente leitura. Valores calculados a partir dos registros atuais.</span>
          <button type="button" className="secondary-button" onClick={onClose}>
            Fechar
          </button>
        </footer>
      </section>
    </div>
  );
}
