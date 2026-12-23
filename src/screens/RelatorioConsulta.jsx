import RefreshButton from "../components/RefreshButton.jsx";
import PeriodRangeFilter from "../components/PeriodRangeFilter.jsx";
import "../styles/corporate-table-headings.css";
import { useMemo, useState } from "react";
import { freightCommission, freightProfit } from "../domain/freightCalculations.js";
import { withoutFuelings } from "../domain/expenseAccounts.js";
import { money, dateLabel } from "../lib/formatters.js";
import { currentMonthRange } from "../lib/dates.js";
import { DataTable } from "../components/DataTable.jsx";
import FieldFilters from "../components/FieldFilters.jsx";
import { matchesFilters } from "../lib/recordFilters.js";
import { reportFilters } from "../domain/screenFilters.js";
import StatCard from "../components/StatCard.jsx";

/** Consulta livre: qualquer período, com os filtros por campo. */
export default function RelatorioConsulta({ data, onRefresh, loading }) {
  const [startDate, setStartDate] = useState(() => currentMonthRange().start);
  const [endDate, setEndDate] = useState(() => currentMonthRange().end);
  const [filters, setFilters] = useState({});
  const fields = useMemo(() => reportFilters(data), [data]);
  const inRange = (date) => {
    const day = String(date || "").slice(0, 10);
    // Uma data específica vale no lugar do período.
    if (filters.date) return day === filters.date;
    return (
      Boolean(day) &&
      (!startDate || day >= startDate) &&
      (!endDate || day <= endDate) &&
      (!startDate || !endDate || startDate <= endDate)
    );
  };
  const monthFreights = useMemo(
    () => (data.freights || []).filter((f) => inRange(f.date) && matchesFilters(f, fields.freights, filters)),
    [data.freights, startDate, endDate, fields, filters],
  );
  // A data já é conferida por inRange: no caso das despesas pagas, vale o dia do pagamento.
  const expenses = withoutFuelings(data.expenses).filter((e) => matchesFilters(e, fields.expenses, { ...filters, date: "" }));
  const periodExpenses = expenses.filter((expense) => inRange(expense.created));
  const expensesPaid = (expense) => (expense.installments || []).reduce((sum, item) => sum + Number(item.paid || 0), 0);
  const expensesOpen = (expense) => Math.max(0, Number(expense.value || 0) - expensesPaid(expense));
  const expensePaymentsInMonth = expenses
    .flatMap((expense) => (expense.installments || []).flatMap((item) => item.payments || []))
    .filter((payment) => inRange(payment.date))
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  return (
    <>
      <div className="rr-refresh-control">
        <RefreshButton onRefresh={onRefresh} loading={loading} />
      </div>
      <div className="welcome-panel">
        <div>
          <p className="eyebrow">RELATÓRIOS GERENCIAIS</p>
          <h2>
            {filters.date
              ? `Resumo do dia ${dateLabel(filters.date)}`
              : `Resumo de ${startDate ? dateLabel(startDate) : "—"} - ${endDate ? dateLabel(endDate) : "—"}`}
          </h2>
          <p>Indicadores calculados a partir dos dados já registrados.</p>
        </div>
        <div className="page-filters rr-report-period">
          <PeriodRangeFilter
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
          />
        </div>
      </div>
      <FieldFilters fields={fields.all} values={filters} onChange={setFilters}>
        {(filters.driver || filters.origin || filters.destination) && " · motorista, origem e destino filtram só as viagens"}
        {(filters.category || filters.supplier) && " · categoria e fornecedor filtram só as despesas"}
      </FieldFilters>
      <div className="stats-grid">
        <StatCard
          label="Faturamento"
          value={money(monthFreights.reduce((s, f) => s + Number(f.value || 0), 0))}
          hint={`${monthFreights.length} frete(s)`}
        />
        <StatCard
          label="Despesas pagas no período"
          value={money(expensePaymentsInMonth)}
          hint="Pagamentos registrados no período"
          tone="negative"
        />
        <StatCard
          label="Despesas em aberto"
          value={money(periodExpenses.reduce((s, e) => s + expensesOpen(e), 0))}
          hint="Saldo das parcelas pendentes"
          tone="attention"
        />
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>RESULTADO POR MOTORISTA</h3>
            <p>Fretes do período selecionado.</p>
          </div>
        </div>
        <DataTable
          columns={[
            { key: "driver", label: "Motorista" },
            { key: "count", label: "Fretes", numeric: true, render: (r) => r.freights.length },
            {
              key: "revenue",
              label: "Faturamento",
              numeric: true,
              render: (r) => money(r.freights.reduce((s, f) => s + Number(f.value || 0), 0)),
            },
            {
              key: "commission",
              label: "Comissão",
              numeric: true,
              render: (r) => money(r.freights.reduce((s, f) => s + freightCommission(f), 0)),
            },
            {
              key: "profit",
              label: "Lucro estimado",
              numeric: true,
              render: (r) => money(r.freights.reduce((s, f) => s + freightProfit(f), 0)),
            },
          ]}
          rows={[...new Set(monthFreights.map((f) => f.driver || "Não informado"))]
            .sort()
            .map((driver) => ({
              id: driver,
              driver,
              freights: monthFreights.filter((f) => (f.driver || "Não informado") === driver),
            }))}
          emptyLabel="Sem fretes neste período."
        />
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>DESPESAS POR CATEGORIA</h3>
            <p>Valores totais, pagos e pendentes.</p>
          </div>
        </div>
        <DataTable
          columns={[
            { key: "category", label: "Categoria" },
            {
              key: "total",
              label: "Total",
              numeric: true,
              render: (e) => money(e.expenses.reduce((s, x) => s + Number(x.value || 0), 0)),
            },
            {
              key: "paid",
              label: "Pago",
              numeric: true,
              render: (e) => money(e.expenses.reduce((s, x) => s + expensesPaid(x), 0)),
            },
            {
              key: "open",
              label: "Em aberto",
              numeric: true,
              render: (e) => money(e.expenses.reduce((s, x) => s + expensesOpen(x), 0)),
            },
          ]}
          rows={[...new Set(periodExpenses.map((e) => e.category || "Sem categoria"))]
            .sort()
            .map((category) => ({
              id: category,
              category,
              expenses: periodExpenses.filter((e) => (e.category || "Sem categoria") === category),
            }))}
          emptyLabel="Sem despesas cadastradas."
        />
      </section>
    </>
  );
}
