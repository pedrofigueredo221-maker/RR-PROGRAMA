import { useMemo, useState } from "react";
import RefreshButton from "../components/RefreshButton.jsx";
import StatCard from "../components/StatCard.jsx";
import RelatorioConsulta from "./RelatorioConsulta.jsx";
import { buildReport, fortnightOf, fueledWithoutTrips, hasMissingKmStart, hasShortStage, monthLabel, monthlyCostPerKm, reportMonths, reportPeriod, shiftFortnight, totals, tripKm, variation } from "../domain/reports.js";
import { freightBonus, freightCommission, freightOperatingCosts, freightProfit } from "../domain/freightCalculations.js";
import { isArla } from "../domain/fuelings.js";
import { normalizeSearch } from "../lib/recordSearch.js";
import { dateLabel, money, todayISO } from "../lib/formatters.js";
import "../styles/corporate-table-headings.css";
import "../styles/reports.css";

const TABS = [
  { id: "drivers", label: "Por motorista", title: "RELATÓRIO POR MOTORISTA" },
  { id: "trucks", label: "Por caminhão", title: "RELATÓRIO POR CAMINHÃO" },
  { id: "company", label: "Firma completa", title: "RELATÓRIO DA FIRMA" },
  { id: "month", label: "Mês até hoje", title: "RELATÓRIO DO MÊS" },
  { id: "free", label: "Consulta livre" },
];
const decimal = (value, digits = 2) => value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const kmText = (value) => (value ? `${Math.round(value).toLocaleString("pt-BR")} km` : "—");
const averageText = (value) => (value === null ? "—" : `${decimal(value)} km/l`);
const moneyOrDash = (value) => (value === null ? "—" : money(value));

export default function Relatorios({ data, onRefresh, loading }) {
  const today = todayISO();
  const [tab, setTab] = useState("drivers");
  const [choice, setChoice] = useState(() => fortnightOf(today));
  const [selected, setSelected] = useState({ drivers: "", trucks: "" });
  const months = useMemo(() => reportMonths(data, today), [data, today]);

  const current = TABS.find((item) => item.id === tab);
  const monthly = tab === "month";
  const period = useMemo(() => reportPeriod({ month: choice.month, half: monthly ? null : choice.half }, today), [choice, monthly, today]);
  const report = useMemo(() => buildReport(data, period), [data, period]);
  const costPerKm = useMemo(() => monthlyCostPerKm(data, choice.month, today), [data, choice.month, today]);
  const previous = useMemo(() => buildReport(data, period.previous), [data, period]);

  const step = (direction) => {
    // No mês anda de mês em mês; nos outros, de quinzena em quinzena.
    const next = shiftFortnight(choice, monthly ? direction * 2 : direction);
    if (next.month >= months.at(-1) && next.month <= months[0]) setChoice(next);
  };
  const list = tab === "drivers" ? report.drivers : tab === "trucks" ? report.trucks : [];
  // Quem foi escolhido continua escolhido ao trocar a quinzena, mesmo sem lançamentos nela.
  const chosenKey = selected[tab] || "";
  const chosen = chosenKey ? list.find((item) => item.key === chosenKey) : null;
  const names = useMemo(() => allNames(data), [data]);
  const chosenName = chosen?.name || names[tab]?.find((item) => item.key === chosenKey)?.name;

  // O título da página vira o nome sugerido do arquivo ao salvar em PDF.
  const print = () => {
    const old = document.title;
    document.title = [current.label, chosenName, period.label].filter(Boolean).join(" - ").replaceAll("/", "-");
    window.addEventListener("afterprint", () => { document.title = old; }, { once: true });
    window.print();
  };

  return (
    <>
      <div className="tabs-row rr-report-tabs" role="tablist" aria-label="Tipos de relatório">
        {TABS.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </div>

      {tab === "free" ? <RelatorioConsulta data={data} onRefresh={onRefresh} loading={loading} /> : (
        <>
          <div className="rr-report-controls">
            <button type="button" className="secondary-button" onClick={() => step(-1)} aria-label={monthly ? "Mês anterior" : "Quinzena anterior"}>‹</button>
            <label>Mês
              <select value={choice.month} onChange={(event) => setChoice({ ...choice, month: event.target.value })}>
                {months.map((month) => <option key={month} value={month}>{monthLabel(month)}</option>)}
              </select>
            </label>
            {!monthly && <label>Quinzena
              <select value={choice.half} onChange={(event) => setChoice({ ...choice, half: Number(event.target.value) })}>
                <option value={1}>1ª (dia 1 a 15)</option>
                <option value={2}>2ª (dia 16 ao fim)</option>
              </select>
            </label>}
            <button type="button" className="secondary-button" onClick={() => step(1)} aria-label={monthly ? "Próximo mês" : "Próxima quinzena"}>›</button>
            {names[tab] && <label>{tab === "drivers" ? "Motorista" : "Caminhão"}
              <select value={chosenKey} onChange={(event) => setSelected({ ...selected, [tab]: event.target.value })}>
                <option value="">Todos</option>
                {names[tab].map((item) => <option key={item.key} value={item.key}>{item.name}</option>)}
              </select>
            </label>}
            <span className="rr-report-spacer" />
            <button type="button" className="primary-button" onClick={print}>Imprimir / Salvar PDF</button>
            <RefreshButton onRefresh={onRefresh} loading={loading} />
          </div>

          <article className="panel rr-report">
            <header className="rr-report-header">
              <img src="./imagens/logo-rr-figueredo-transportes.png" alt="R&R Figueredo Transportes" />
              <div>
                <h2>{current.title}{chosenName ? ` · ${chosenName}` : ""}</h2>
                <p>{period.label} · {dateLabel(period.start)} a {dateLabel(period.end)}{period.partial ? " (parcial, até hoje)" : ""}</p>
              </div>
              <small>Gerado em {dateLabel(today)}</small>
            </header>
            <Warnings report={report} chosen={chosen} chosenKey={chosenKey} trucks={tab !== "drivers"} monthTrips={tab === "trucks" ? costPerKm.freights : null} />
            {tab === "drivers" && (chosenKey
              ? <DriverDetail item={chosen} />
              : <>
                <GroupTable rows={report.drivers} total={report.total} first="Motorista" onSelect={(key) => setSelected({ ...selected, drivers: key })} />
                {report.total.expenses > 0 && <p className="rr-report-note">Lucro das viagens. As despesas e manutenções do período ({money(report.total.expenses)}) não têm motorista e são descontadas no relatório da firma.</p>}
              </>)}
            {tab === "trucks" && (chosenKey
              ? <TruckDetail item={chosen} costPerKm={costPerKm.trucks[chosenKey] ?? null} />
              : <GroupTable rows={withMovement(report.trucks)} total={report.total} first="Caminhão" truck costPerKm={costPerKm} onSelect={(key) => setSelected({ ...selected, trucks: key })} />)}
            {(tab === "company" || monthly) && <Company report={report} previous={previous} data={data} month={monthly ? choice.month : null} today={today} />}
          </article>
        </>
      )}
    </>
  );
}

/** Caminhão só com abastecimento sairia todo zerado: ele aparece no aviso, não na tabela. */
const withMovement = (trucks) => trucks.filter((truck) => truck.trips > 0 || truck.expenseRows.length > 0);

/** Nomes já lançados, para o seletor não depender da quinzena aberta. */
function allNames(data) {
  const everything = buildReport(data, { start: "0000-01-01", end: "9999-12-31" });
  const pick = (list) => list.map(({ key, name, plate }) => ({ key, name: plate && plate !== name ? `${name} (${plate})` : name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
  return { drivers: pick(everything.drivers), trucks: pick(everything.trucks) };
}

function Warnings({ report, chosen, chosenKey, trucks, monthTrips }) {
  const freights = chosenKey ? chosen?.freights || [] : report.freights;
  const incomplete = freights.filter((row) => row.incomplete).length;
  const withoutFuel = freights.filter((row) => !(Number(row.fuelActual) > 0)).length;
  // O Custo/KM é do mês: um KM errado na outra quinzena também precisa aparecer aqui.
  const kmTrips = monthTrips ? monthTrips.filter((row) => !chosenKey || normalizeSearch(row.truck || "Sem caminhão") === chosenKey) : freights;
  const missingKm = kmTrips.filter(hasMissingKmStart);
  const shortKm = kmTrips.filter(hasShortStage);
  const which = (rows) => rows.map((row) => `${dateLabel(row.date)} (${row.truck || "sem caminhão"})`).join(", ");
  const idle = trucks ? fueledWithoutTrips(report).filter((truck) => !chosenKey || truck.key === chosenKey) : [];
  const trips = (count) => (count === 1 ? "1 viagem" : `${count} viagens`);
  const messages = [
    incomplete && `${trips(incomplete)} em aberto (inacabada): os números ainda podem mudar.`,
    withoutFuel && `${trips(withoutFuel)} sem valor de diesel: o lucro aparece maior do que o real.`,
    missingKm.length > 0 && `${trips(missingKm.length)} com KM inicial vazio ou 0: esse trecho não entra no KM e a viagem não entra na média. Corrija em Fretes: ${which(missingKm)}.`,
    shortKm.length > 0 && `${trips(shortKm.length)} com trecho de até 5 km entre cidades diferentes: parece KM final errado. Fica fora da média e aumenta o custo por KM. Confira em Fretes: ${which(shortKm)}.`,
    ...idle.map((truck) => `${truck.name}: ${truck.count === 1 ? "1 abastecimento" : `${truck.count} abastecimentos`} (${money(truck.amount)}) e nenhuma viagem no período. Esse diesel não está descontado do lucro.`),
  ].filter(Boolean);
  if (!messages.length) return null;
  return <ul className="rr-report-warnings">{messages.map((text) => <li key={text}>⚠ {text}</li>)}</ul>;
}

/**
 * Tabela com linha de total no rodapé (fora da ordenação por coluna).
 * Coluna: { label, value(linha), foot, text? }.
 */
function ReportTable({ title, columns, rows, keyOf, empty, onRow, fixed }) {
  const visible = columns.filter(Boolean);
  return (
    <section className="rr-report-section">
      {title && <h3>{title}</h3>}
      {rows.length === 0 ? <p className="rr-report-empty">{empty}</p> : (
        <div className="table-scroll"><table>
          <thead><tr>{visible.map((column) => <th key={column.label} data-sort={fixed ? "off" : undefined}>{column.label}</th>)}</tr></thead>
          <tbody>{rows.map((row, index) => (
            <tr key={keyOf(row, index)} className={onRow ? "balance-data-row" : undefined} title={onRow ? "Clique para abrir o detalhe" : undefined} onClick={onRow ? () => onRow(row) : undefined}>
              {visible.map((column) => <td key={column.label} className={column.text ? undefined : "numeric"}>{column.value(row)}</td>)}
            </tr>
          ))}</tbody>
          {visible.some((column) => column.foot !== undefined) && <tfoot><tr>
            {visible.map((column) => <td key={column.label} className={column.text ? undefined : "numeric"}>{column.foot ?? ""}</td>)}
          </tr></tfoot>}
        </table></div>
      )}
    </section>
  );
}

/** Resumo por motorista ou por caminhão. Descontos e bônus só aparecem se existirem. */
function GroupTable({ rows, total, first, truck = false, costPerKm, onSelect }) {
  const column = (label, key, format = money) => ({ label, value: (row) => format(row[key]), foot: format(total[key]) });
  return <ReportTable
    rows={rows} keyOf={(row) => row.key} onRow={(row) => onSelect(row.key)} empty="Nenhum lançamento nesta quinzena."
    columns={[
      { label: first, text: true, value: (row) => (truck && row.plate && row.plate !== row.name ? `${row.name} · ${row.plate}` : row.name), foot: "TOTAL" },
      column("Viagens", "trips", String),
      column("KM", "km", kmText),
      column(truck ? "Faturamento" : "Faturamento bruto", "revenue"),
      total.discount > 0 && column("Descontos", "discount"),
      column("Gastos", "tripCosts"),
      truck ? column("Motoristas", "drivers") : column("Comissão", "commission"),
      !truck && total.bonus > 0 && column("Bônus", "bonus"),
      truck && column("Despesas", "expenses"),
      truck
        ? column("Lucro", "profit")
        // Despesas não têm motorista: o total daqui é o lucro das viagens.
        : { label: "Lucro estimado", value: (row) => money(row.profit), foot: money(total.profit + total.expenses) },
      truck && { label: "Custo/KM no mês", value: (row) => moneyOrDash(costPerKm.trucks[row.key] ?? null), foot: moneyOrDash(costPerKm.total) },
      column("Média", "average", averageText),
    ]}
  />;
}

function TripTable({ freights, total, truck = false }) {
  return <ReportTable title={`VIAGENS (${freights.length})`} rows={freights} keyOf={(row, index) => row.id ?? index} empty="Nenhuma viagem no período."
    columns={[
      { label: "Data", text: true, value: (row) => dateLabel(row.date), foot: "TOTAL" },
      truck ? { label: "Motorista", text: true, value: (row) => row.driver || "—" } : { label: "Caminhão", text: true, value: (row) => row.truck || "—" },
      { label: "Trajeto", text: true, value: (row) => `${row.origin || "—"} → ${row.destination || "—"}` },
      { label: "KM", value: (row) => kmText(tripKm(row)), foot: kmText(total.km) },
      { label: "Faturamento", value: (row) => money(row.value), foot: money(total.revenue) },
      total.discount > 0 && { label: "Descontos", value: (row) => money(row.discount), foot: money(total.discount) },
      { label: "Gastos", value: (row) => money(freightOperatingCosts(row)), foot: money(total.tripCosts) },
      { label: "Comissão", value: (row) => money(freightCommission(row)), foot: money(total.commission) },
      total.bonus > 0 && { label: "Bônus", value: (row) => money(freightBonus(row)), foot: money(total.bonus) },
      { label: "Lucro", value: (row) => money(freightProfit(row)), foot: money(total.profit + total.expenses) },
      { label: "Média", value: (row) => averageText(totals([row]).average), foot: averageText(total.average) },
    ]} />;
}

const Empty = () => <p className="rr-report-empty">Nenhum lançamento nesta quinzena.</p>;

function DriverDetail({ item }) {
  if (!item) return <Empty />;
  return <>
    <div className="stats-grid">
      <StatCard label="Faturamento bruto" value={money(item.revenue)} hint={`${item.trips} viagem(ns) · ${kmText(item.km)}`} />
      <StatCard label="Gastos das viagens" value={money(item.tripCosts)} hint={`Diesel ${money(item.fuel)} · Pedágio ${money(item.toll)}`} tone="negative" />
      <StatCard label="Comissão" value={money(item.commission)} hint={item.bonus ? `Mais ${money(item.bonus)} de bônus` : "Sem bônus"} tone="attention" />
      <StatCard label="Lucro estimado" value={money(item.profit)} hint={`Média ${averageText(item.average)}`} tone="positive" />
    </div>
    <TripTable freights={item.freights} total={item} />
  </>;
}

function TruckDetail({ item, costPerKm }) {
  if (!item) return <Empty />;
  const fuelTotal = item.fuelings.reduce((total, row) => total + Number(row.amount || 0), 0);
  return <>
    <div className="stats-grid">
      <StatCard label="Faturamento bruto" value={money(item.revenue)} hint={`${item.trips} viagem(ns) · ${kmText(item.km)}`} />
      <StatCard label="Gastos das viagens" value={money(item.tripCosts)} hint={`Mais ${money(item.drivers)} do motorista`} tone="negative" />
      <StatCard label="Manutenção e despesas" value={money(item.expenses)} hint={`Custo por KM no mês: ${moneyOrDash(costPerKm)}`} tone="attention" />
      <StatCard label="Lucro estimado" value={money(item.profit)} hint={`Por KM no período ${moneyOrDash(item.profitPerKm)} · Média ${averageText(item.average)}`} tone="positive" />
    </div>
    <TripTable freights={item.freights} total={item} truck />
    <ReportTable title="MANUTENÇÃO E DESPESAS" rows={item.expenseRows} keyOf={(row) => row.id} empty="Nenhuma despesa neste caminhão."
      columns={[
        { label: "Data", text: true, value: (row) => dateLabel(row.created), foot: "TOTAL" },
        { label: "Descrição", text: true, value: (row) => row.description || "—" },
        { label: "Categoria", text: true, value: (row) => row.category || "—" },
        { label: "Valor", value: (row) => money(row.value), foot: money(item.expenses) },
      ]} />
    <ReportTable title="ABASTECIMENTOS (à vista, só para conferência)" rows={item.fuelings} keyOf={(row) => row.id} empty="Nenhum abastecimento lançado."
      columns={[
        { label: "Data", text: true, value: (row) => dateLabel(row.date), foot: "TOTAL" },
        { label: "Posto", text: true, value: (row) => row.station || row.location || "—" },
        { label: "Tipo", text: true, value: (row) => (isArla(row) ? "ARLA" : "Diesel") },
        { label: "Litros", value: (row) => `${Number(row.liters || 0).toLocaleString("pt-BR")} L` },
        { label: "Valor", value: (row) => money(row.amount), foot: money(fuelTotal) },
      ]} />
  </>;
}

/** Firma completa (quinzena) e mês até hoje. */
function Company({ report, previous, data, month, today }) {
  const { total, fueling } = report;
  const before = previous.total;
  const versus = (key) => {
    const change = variation(total[key], before[key]);
    return change === null ? "Sem comparação anterior" : `${change >= 0 ? "▲" : "▼"} ${decimal(Math.abs(change), 1)}% sobre o período anterior`;
  };
  const line = (label, key, sign = 1) => ({ label, now: total[key] * sign, then: before[key] * sign });
  const statement = [
    line("Faturamento bruto", "revenue"),
    line("(−) Descontos", "discount", -1),
    line("(−) Diesel das viagens", "fuel", -1),
    line("(−) Pedágio", "toll", -1),
    line("(−) Outros gastos de viagem", "other", -1),
    line("(−) Comissões", "commission", -1),
    line("(−) Bônus", "bonus", -1),
    line("(−) Manutenção e despesas", "expenses", -1),
    line("(=) Lucro estimado", "profit"),
  ].filter((row) => row.now || row.then || row.label.startsWith("(=)"));
  const halves = month ? [1, 2].map((half) => ({ half, period: reportPeriod({ month, half }, today) }))
    .filter(({ period }) => period.start <= report.end)
    .map(({ half, period }) => ({ half, ...buildReport(data, { ...period, end: period.end < report.end ? period.end : report.end }).total })) : [];
  return <>
    <div className="stats-grid">
      <StatCard label="Faturamento bruto" value={money(total.revenue)} hint={versus("revenue")} />
      <StatCard label="Gastos das viagens" value={money(total.tripCosts)} hint={versus("tripCosts")} tone="negative" />
      <StatCard label="Lucro estimado" value={money(total.profit)} hint={versus("profit")} tone="positive" />
      <StatCard label="Margem de lucro" value={total.margin === null ? "—" : `${decimal(total.margin, 1)}%`} hint={`${total.trips} viagem(ns) · ${kmText(total.km)} · ${averageText(total.average)}`} tone="attention" />
    </div>
    <ReportTable title="RESULTADO DO PERÍODO" rows={statement} keyOf={(row) => row.label} fixed
      columns={[
        { label: "Resumo", text: true, value: (row) => (row.label.startsWith("(=)") ? <strong>{row.label}</strong> : row.label) },
        { label: "Este período", value: (row) => (row.label.startsWith("(=)") ? <strong>{money(row.now)}</strong> : money(row.now)) },
        { label: `Anterior (${dateLabel(previous.start)} a ${dateLabel(previous.end)})`, value: (row) => money(row.then) },
      ]} />
    {month && <ReportTable title="QUINZENAS DO MÊS" rows={halves} keyOf={(row) => row.half} fixed
      columns={[
        { label: "Quinzena", text: true, value: (row) => `${row.half}ª quinzena`, foot: "TOTAL" },
        { label: "Viagens", value: (row) => row.trips, foot: total.trips },
        { label: "Faturamento bruto", value: (row) => money(row.revenue), foot: money(total.revenue) },
        { label: "Gastos", value: (row) => money(row.tripCosts), foot: money(total.tripCosts) },
        { label: "Motoristas", value: (row) => money(row.drivers), foot: money(total.drivers) },
        { label: "Despesas", value: (row) => money(row.expenses), foot: money(total.expenses) },
        { label: "Lucro estimado", value: (row) => money(row.profit), foot: money(total.profit) },
      ]} />}
    <Ranking title="POR MOTORISTA" first="Motorista" rows={report.drivers} />
    <Ranking title="POR CAMINHÃO" first="Caminhão" rows={withMovement(report.trucks)} />
    <ReportTable title="DESPESAS POR CATEGORIA" rows={report.categories} keyOf={(row) => row.key} empty="Nenhuma despesa no período."
      columns={[
        { label: "Categoria", text: true, value: (row) => row.name, foot: "TOTAL" },
        { label: "Lançamentos", value: (row) => row.count, foot: report.expenses.length },
        { label: "Valor", value: (row) => money(row.total), foot: money(total.expenses) },
      ]} />
    <p className="rr-report-note">
      Abastecimentos lançados no período: {fueling.liters.toLocaleString("pt-BR")} L de diesel, {money(fueling.diesel)}
      {fueling.arla > 0 && `, mais ${money(fueling.arla)} de ARLA`}. É só conferência: no lucro entra o diesel lançado nas viagens ({money(total.fuel)}).
    </p>
  </>;
}

function Ranking({ title, first, rows }) {
  const add = (key) => rows.reduce((total, row) => total + row[key], 0);
  return <ReportTable title={title} rows={rows} keyOf={(row) => row.key} empty="Nenhum lançamento no período."
    columns={[
      { label: first, text: true, value: (row) => row.name, foot: "TOTAL" },
      { label: "Viagens", value: (row) => row.trips, foot: add("trips") },
      { label: "Faturamento bruto", value: (row) => money(row.revenue), foot: money(add("revenue")) },
      { label: "Lucro estimado", value: (row) => money(row.profit), foot: money(add("profit")) },
      { label: "Média", value: (row) => averageText(row.average) },
    ]} />;
}
