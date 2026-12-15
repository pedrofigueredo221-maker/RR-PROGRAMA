import RefreshButton from "../components/RefreshButton.jsx";
import RouteDisplay from "../components/RouteDisplay.jsx";
import "../styles/freight-table-standard.css";
import "../styles/corporate-table-headings.css";
import { useMemo, useState } from "react";
import { freightCommission, freightDriverPayment, freightOperatingCosts, freightProfit } from "../domain/freightCalculations.js";
import { money, dateLabel, todayISO } from "../lib/formatters.js";
import { currentMonthRange, isWithinPeriod } from "../lib/dates.js";
import { upcomingInstallments } from "../domain/expenseAccounts.js";
import BalanceDetailDialog from "../components/BalanceDetailDialog.jsx";
import "../styles/balanco-geral.css";

function StatCard({ label, value, hint, tone = "" }) {
  return (
    <article className={`stat-card ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </article>
  );
}

export default function PainelInicial({ data, onRefresh, loading, onOpenRecord }) {
  const [startDate, setStartDate] = useState(() => currentMonthRange().start);
  const [endDate, setEndDate] = useState(() => currentMonthRange().end);
  const validRange = Boolean(startDate && endDate && startDate <= endDate);
  const inRange = (date) => validRange && isWithinPeriod(date, startDate, endDate);
  const [detail, setDetail] = useState(null);
  const summary = useMemo(() => {
    const freights = Array.isArray(data.freights) ? data.freights : [];
    const expenses = Array.isArray(data.expenses) ? data.expenses : [];
    const selected = freights.filter((f) => inRange(f.date));
    // Usa as funções financeiras do domínio React para manter os indicadores consistentes.
    const expenseTotal = expenses
      .filter((exp) => inRange(exp.created))
      .reduce((sum, exp) => sum + Number(exp.value || 0), 0);
    return {
      selected,
      revenue: selected.reduce((sum, f) => sum + Number(f.value || 0), 0),
      profit: selected.reduce((sum, f) => sum + freightProfit(f), 0) - expenseTotal,
      // Pedágio + combustível + outros custos de todas as viagens (mesma conta da coluna "Custo total").
      costs: selected.reduce((sum, f) => sum + freightOperatingCosts(f), 0),
      // Comissão + bônus de todos os motoristas no período.
      drivers: selected.reduce((sum, f) => sum + freightDriverPayment(f), 0),
      recent: [...selected].sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 6),
    };
  }, [data, startDate, endDate]);
  // Independe do período escolhido: sempre olha a partir de hoje.
  const dueSoon = useMemo(() => upcomingInstallments(data.expenses, todayISO(), 7), [data.expenses]);
  return (
    <>
      <section className="welcome-panel">
        <div>
          <h2 className="balance-heading">PAINEL DA TRANSPORTADORA</h2>
        </div>
        <div className="balance-range">
          <div className="balance-range-controls">
            <label className="balance-period-picker">
              <span className="balance-period-label">INÍCIO DO PERÍODO</span>
              <span className="balance-period-input">
                <input
                  aria-label="Início do período"
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </span>
            </label>
            <label className="balance-period-picker">
              <span className="balance-period-label">FINAL DO PERÍODO</span>
              <span className="balance-period-input">
                <input
                  aria-label="Final do período"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </span>
            </label>
          </div>
          {!validRange && (
            <span className="balance-range-error" role="alert">
              Selecione um período válido: a data final não pode ser anterior à inicial.
            </span>
          )}
        </div>
      </section>
      <div className="stats-grid">
        <button
          type="button"
          className="balance-stat-action"
          onClick={() => setDetail("revenue")}
          aria-label="Ver detalhamento do faturamento do período"
        >
          <StatCard label="Faturamento do período" value={money(summary.revenue)} />
        </button>
        <button
          type="button"
          className="balance-stat-action"
          onClick={() => setDetail("costs")}
          aria-label="Ver detalhamento do custo das viagens"
        >
          <StatCard label="Custo das viagens" value={money(summary.costs)} tone="negative" />
        </button>
        <button
          type="button"
          className="balance-stat-action"
          onClick={() => setDetail("profit")}
          aria-label="Ver detalhamento do lucro estimado"
        >
          <StatCard label="Lucro estimado" value={money(summary.profit)} tone="positive" />
        </button>
        <button
          type="button"
          className="balance-stat-action"
          onClick={() => setDetail("drivers")}
          aria-label="Ver detalhamento do pagamento dos motoristas"
        >
          <StatCard label="Pagamento dos motoristas" value={money(summary.drivers)} tone="attention" />
        </button>
      </div>
      {(dueSoon.overdue.length > 0 || dueSoon.upcoming.length > 0) && (
        <section className="panel balance-due-panel" aria-label="Vencimentos de despesas">
          <div className="panel-heading">
            <div>
              <h3>VENCIMENTOS DE DESPESAS</h3>
              <p>Parcelas em aberto vencidas e as que vencem nos próximos 7 dias.</p>
            </div>
          </div>
          <div className="balance-due-groups">
            {[
              ["Vencidas", dueSoon.overdue, "overdue"],
              ["Próximos 7 dias", dueSoon.upcoming, "upcoming"],
            ].map(([label, rows, tone]) => (
              <div key={tone} className={`balance-due-group balance-due-${tone}`}>
                <h4>
                  {label}{" "}
                  <span>
                    ({rows.length} · {money(rows.reduce((sum, row) => sum + row.open, 0))})
                  </span>
                </h4>
                {rows.length === 0 ? (
                  <p className="muted">Nenhuma parcela.</p>
                ) : (
                  <ul>
                    {rows.slice(0, 8).map((row) => (
                      <li key={`${row.expenseId}-${row.number}`}>
                        <button
                          type="button"
                          title="Clique para abrir a despesa"
                          onClick={() => onOpenRecord?.("expenses", row.expenseId)}
                        >
                          <span className="balance-due-date">{dateLabel(row.due)}</span>
                          <span className="balance-due-name">
                            {row.description}
                            {row.total > 1 ? ` — parcela ${row.number}/${row.total}` : ""}
                          </span>
                          <strong className="numeric">{money(row.open)}</strong>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {rows.length > 8 && <p className="muted">E mais {rows.length - 8} parcela(s) em Despesas.</p>}
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>ÚLTIMAS VIAGENS</h3>
          </div>
          <RefreshButton onRefresh={onRefresh} loading={loading} />
        </div>
        {summary.recent.length === 0 ? (
          <div className="empty-state">
            <strong>Nenhum frete encontrado</strong>
            <p>Os fretes cadastrados no Supabase aparecerão aqui.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="rr-freight-table rr-balance-freight-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Motorista</th>
                  <th>Trajeto</th>
                  <th>Valor</th>
                  <th>Custo total</th>
                  <th>Comissão</th>
                  <th>Lucro</th>
                </tr>
              </thead>
              <tbody>
                {summary.recent.map((f, i) => (
                  <tr
                    key={f.id ?? `${f.date}-${i}`}
                    className="balance-data-row"
                    title="Clique para abrir o frete"
                    onClick={() => onOpenRecord?.("freights", f.id)}
                  >
                    <td>{dateLabel(f.date)}</td>
                    <td>{f.driver || "—"}</td>
                    <td>
                      <RouteDisplay origin={f.origin} destination={f.destination} />
                    </td>
                    <td className="numeric">{money(f.value)}</td>
                    <td className="numeric">{money(freightOperatingCosts(f))}</td>
                    <td className="numeric">{money(freightCommission(f))}</td>
                    <td className="numeric">{money(freightProfit(f))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {detail && (
        <BalanceDetailDialog
          type={detail}
          startDate={startDate}
          endDate={endDate}
          data={data}
          onOpenRecord={onOpenRecord}
          onClose={() => setDetail(null)}
        />
      )}
    </>
  );
}
