import RefreshButton from "../components/RefreshButton.jsx";
import RouteDisplay from "../components/RouteDisplay.jsx";
import "../styles/freight-table-standard.css";
import "../styles/corporate-table-headings.css";
import { useMemo, useState } from "react";
import { freightCommission, freightDriverPayment, freightOperatingCosts, freightProfit } from "../domain/freightCalculations.js";
import { withoutFuelings } from "../domain/expenseAccounts.js";
import { money, dateLabel } from "../lib/formatters.js";
import { currentMonthRange, isWithinPeriod } from "../lib/dates.js";
import { consumptionAverage, isArla, sortFuelings } from "../domain/fuelings.js";
import FieldFilters from "../components/FieldFilters.jsx";
import { activeFilters, matchesFilters } from "../lib/recordFilters.js";
import { balanceFilters } from "../domain/screenFilters.js";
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

export default function PainelInicial({ data: allData, onRefresh, loading, onOpenRecord }) {
  const [periodStart, setStartDate] = useState(() => currentMonthRange().start);
  const [periodEnd, setEndDate] = useState(() => currentMonthRange().end);
  const [filters, setFilters] = useState({});
  const fields = useMemo(() => balanceFilters(allData), [allData]);
  const filtering = activeFilters(fields, filters).length > 0;
  // Uma data específica vale no lugar do período.
  const startDate = filters.date || periodStart;
  const endDate = filters.date || periodEnd;
  // Cards, tabelas e detalhamento usam os mesmos registros já filtrados.
  const data = useMemo(() => {
    const keep = (list) => (Array.isArray(list) ? list : []).filter((row) => matchesFilters(row, fields, filters));
    return { ...allData, freights: keep(allData.freights), expenses: keep(withoutFuelings(allData.expenses)), fuelings: keep(allData.fuelings) };
  }, [allData, fields, filters]);
  const validRange = Boolean(startDate && endDate && startDate <= endDate);
  const inRange = (date) => validRange && isWithinPeriod(date, startDate, endDate);
  const [detail, setDetail] = useState(null);
  const summary = useMemo(() => {
    const freights = Array.isArray(data.freights) ? data.freights : [];
    const expenses = withoutFuelings(data.expenses);
    const selected = freights.filter((f) => inRange(f.date));
    // Usa as funções financeiras do domínio React para manter os indicadores consistentes.
    const expenseTotal = expenses
      .filter((exp) => inRange(exp.created))
      .reduce((sum, exp) => sum + Number(exp.value || 0), 0);
    return {
      selected,
      revenue: selected.reduce((sum, f) => sum + Number(f.value || 0), 0),
      profit: selected.reduce((sum, f) => sum + freightProfit(f), 0) - expenseTotal,
      // Pedágio + combustível + outros custos de todas as viagens (mesma conta da coluna "Custo da viagem").
      costs: selected.reduce((sum, f) => sum + freightOperatingCosts(f), 0),
      // Comissão + bônus de todos os motoristas no período.
      drivers: selected.reduce((sum, f) => sum + freightDriverPayment(f), 0),
      recent: [...selected].sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, filtering ? undefined : 6),
    };
  }, [data, startDate, endDate, filtering]);
  const recentFuelings = useMemo(() => {
    const history = Array.isArray(allData.fuelings) ? allData.fuelings : [];
    return sortFuelings(data.fuelings.filter((item) => inRange(item.date)))
      .reverse()
      .slice(0, filtering ? undefined : 6)
      // A média usa o histórico inteiro do caminhão, não só o período escolhido.
      .map((item) => ({ ...item, average: consumptionAverage(history, item) }));
  }, [allData.fuelings, data.fuelings, startDate, endDate, filtering]);
  const nameOf = (list, id) => (list || []).find((item) => String(item.id) === String(id))?.name || "—";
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
                  value={periodStart}
                  max={periodEnd || undefined}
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
                  value={periodEnd}
                  min={periodStart || undefined}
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
      <FieldFilters fields={fields} values={filters} onChange={setFilters}>
        {(filters.driver || filters.city) && " · com motorista ou cidade, o lucro conta só as viagens, sem as despesas gerais"}
      </FieldFilters>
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
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>{filtering ? `VIAGENS FILTRADAS (${summary.recent.length})` : "ÚLTIMAS VIAGENS"}</h3>
          </div>
          <RefreshButton onRefresh={onRefresh} loading={loading} />
        </div>
        {summary.recent.length === 0 ? (
          <div className="empty-state">
            <strong>Nenhum frete encontrado</strong>
            <p>{filtering ? "Nenhuma viagem atende aos filtros escolhidos." : "Os fretes cadastrados no Supabase aparecerão aqui."}</p>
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
                  {/* Sem comissão e bônus: o "Custo total" da tela Fretes inclui os dois. */}
                  <th>Custo da viagem</th>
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
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>{filtering ? `ABASTECIMENTOS FILTRADOS (${recentFuelings.length})` : "ÚLTIMOS ABASTECIMENTOS"}</h3>
          </div>
        </div>
        {recentFuelings.length === 0 ? (
          <div className="empty-state">
            <strong>Nenhum abastecimento encontrado</strong>
            <p>{filtering ? "Nenhum abastecimento atende aos filtros escolhidos." : "Os abastecimentos lançados no período aparecerão aqui."}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="balance-fueling-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Caminhão</th>
                  <th>Motorista</th>
                  <th>Posto</th>
                  <th>Litros</th>
                  <th>Valor</th>
                  <th>Média</th>
                </tr>
              </thead>
              <tbody>
                {recentFuelings.map((item) => (
                  <tr
                    key={item.id}
                    className="balance-data-row"
                    title="Clique para abrir o abastecimento"
                    onClick={() => onOpenRecord?.("fuelings", item.id)}
                  >
                    <td>{dateLabel(item.date)}</td>
                    <td>{nameOf(data.trucks, item.truckId)}</td>
                    <td>{nameOf(data.employees, item.driverId)}</td>
                    <td>{item.station || item.location || "—"}</td>
                    <td className="numeric">
                      {Number(item.liters || 0).toLocaleString("pt-BR")} L{isArla(item) ? " (ARLA)" : ""}
                    </td>
                    <td className="numeric">{money(item.amount)}</td>
                    <td className="numeric">
                      {item.average === null ? "—" : `${item.average.toFixed(2).replace(".", ",")} km/l`}
                    </td>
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
