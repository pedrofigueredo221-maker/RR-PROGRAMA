import { useMemo, useState } from "react";
import { matchesRecordSearch } from "../lib/recordSearch.js";
import AddRecordButton from "../components/AddRecordButton.jsx";
import FormDialog from "../components/FormDialog.jsx";
import MunicipalityField from "../components/MunicipalityField.jsx";
import PeriodRangeFilter from "../components/PeriodRangeFilter.jsx";
import RefreshButton from "../components/RefreshButton.jsx";
import { money, dateLabel, todayISO } from "../lib/formatters.js";
import {
  buildFuelingEntry,
  buildFuelingExpense,
  expenseHasPayments,
  fuelingFormError,
  isPositive,
  previewConsumption,
  sortFuelings,
} from "../domain/fuelings.js";
import "./Abastecimentos.css";

// Mantido para quem importava a média por esta tela.
export { consumptionAverage } from "../domain/fuelings.js";

const newId = () => globalThis.crypto?.randomUUID?.() || `fuel-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const emptyFueling = () => ({
  date: todayISO(), truckId: "", driverId: "", liters: "", amount: "", odometer: "",
  fullTank: true, location: "", station: "", notes: "",
});
const sameId = (a, b) => String(a) === String(b);
const findTruck = (trucks, id) => trucks.find((truck) => sameId(truck.id, id));
const requiredClass = (empty, extra = "") => `editor-field ${extra}${extra ? " " : ""}${empty ? "fueling-required-empty" : ""}`;

export default function Abastecimentos({ data, onSave, readOnly, loading, version, onRefresh }) {
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [formVersion, setFormVersion] = useState(version);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({ query: "", truckId: "", start: "", end: "" });
  const setFilter = (key) => (value) => setFilters((old) => ({ ...old, [key]: value }));

  const trucks = data.trucks || [];
  const drivers = (data.employees || []).filter((person) => /motorista/i.test(String(person.role || person.function || "")));
  const records = data.fuelings || [];

  const filtered = useMemo(() => sortFuelings(records.filter((item) =>
    (!filters.truckId || String(item.truckId) === filters.truckId)
    && (!filters.start || item.date >= filters.start)
    && (!filters.end || item.date <= filters.end)
    && matchesRecordSearch(item, filters.query, ["location", "station", "notes"], [
      drivers.find((driver) => sameId(driver.id, item.driverId))?.name,
      findTruck(trucks, item.truckId)?.name,
    ]))).reverse(), [records, filters, trucks, drivers]);
  const previewAverage = useMemo(() => previewConsumption(records, form, editing), [form, editing, records]);
  const totalLiters = filtered.reduce((sum, item) => sum + Number(item.liters || 0), 0);
  const totalAmount = filtered.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  const open = (record) => {
    setError("");
    setEditing(record?.id || null);
    setFormVersion(version);
    setForm(record
      ? { ...record, liters: String(record.liters), amount: String(record.amount), odometer: String(record.odometer || "") }
      : emptyFueling());
  };

  // Grava com o mesmo controle de versão usado nas outras telas.
  const persist = async (next, expectedVersion, fallbackMessage) => {
    setSaving(true);
    setError("");
    try {
      await onSave({ ...data, ...next }, expectedVersion);
      return true;
    } catch (e) {
      setError(e?.message || fallbackMessage);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (readOnly) return;
    const truck = findTruck(trucks, form.truckId);
    const existing = records.find((item) => item.id === editing);
    const linkedExpense = (data.expenses || []).find((item) => item.fuelingId === editing);
    const message = fuelingFormError({ form, truck, existing, linkedExpense });
    if (message) { setError(message); return; }

    const entry = buildFuelingEntry(form, truck, editing || newId());
    const expense = buildFuelingExpense(entry, truck, linkedExpense, linkedExpense?.id || newId());
    const saved = await persist({
      fuelings: editing ? records.map((item) => item.id === editing ? entry : item) : [...records, entry],
      expenses: linkedExpense
        ? data.expenses.map((item) => item.id === linkedExpense.id ? expense : item)
        : [...(data.expenses || []), expense],
    }, formVersion, "Não foi possível salvar.");
    if (saved) { setForm(null); setEditing(null); }
  };

  const remove = async (entry) => {
    if (readOnly) return;
    const expense = (data.expenses || []).find((item) => item.fuelingId === entry.id);
    if (expenseHasPayments(expense)) {
      setError("Este abastecimento possui pagamentos vinculados. Não pode ser excluído.");
      return;
    }
    if (!window.confirm("Excluir abastecimento e sua despesa vinculada?")) return;
    await persist({
      fuelings: records.filter((item) => item.id !== entry.id),
      expenses: (data.expenses || []).filter((item) => item.fuelingId !== entry.id),
    }, version, "Não foi possível excluir.");
  };

  return <section className="rr-fuelings rr-operational-page">
    <div className="panel-heading fueling-page-heading">
      <h3>ABASTECIMENTOS</h3>
      {!readOnly && <AddRecordButton disabled={saving || loading} onClick={() => open(null)} title="Adicionar abastecimento" />}
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}

    <div className="fueling-filter-panel">
      <div className="page-filters fueling-filters">
        <input aria-label="Buscar registros" placeholder="Buscar registros" value={filters.query} onChange={(e) => setFilter("query")(e.target.value)} />
        <select aria-label="Filtrar caminhão" value={filters.truckId} onChange={(e) => setFilter("truckId")(e.target.value)}>
          <option value="">Todos os caminhões</option>
          {trucks.map((truck) => <option key={truck.id} value={String(truck.id)}>{truck.name}</option>)}
        </select>
        <PeriodRangeFilter startDate={filters.start} endDate={filters.end} onStartDateChange={setFilter("start")} onEndDateChange={setFilter("end")} />
        <button type="button" className="secondary-button" onClick={() => setFilters({ query: "", truckId: "", start: "", end: "" })}>Limpar filtros</button>
      </div>
    </div>

    <div className="fueling-summary">
      <div><span>Litros abastecidos</span><strong>{totalLiters.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L</strong></div>
      <div><span>Valor total</span><strong>{money(totalAmount)}</strong></div>
      <div><span>Preço médio por litro</span><strong>{totalLiters ? money(totalAmount / totalLiters) : "—"}</strong></div>
    </div>

    <section className="fueling-table-panel">
      <div className="fueling-table-heading">
        <h3>ABASTECIMENTOS REGISTRADOS</h3>
        <RefreshButton onRefresh={onRefresh} loading={loading} />
      </div>
      <FuelingTable rows={filtered} trucks={trucks} readOnly={readOnly} onOpen={open} onRemove={remove} />
    </section>

    {form && !readOnly && <FormDialog label={editing ? "EDITAR ABASTECIMENTO" : "ADICIONAR ABASTECIMENTO"} onClose={() => setForm(null)}>
      <FuelingForm
        form={form} setForm={setForm} editing={editing} saving={saving}
        trucks={trucks} drivers={drivers} previewAverage={previewAverage}
        onSubmit={save} onCancel={() => setForm(null)}
      />
    </FormDialog>}
  </section>;
}

function FuelingTable({ rows, trucks, readOnly, onOpen, onRemove }) {
  const stop = (action, entry) => (event) => { event.stopPropagation(); action(entry); };
  return <div className="table-scroll"><table>
    <thead><tr>
      <th>Data</th><th>Caminhão</th><th>Placa</th><th>Cidade / Posto</th><th>Litros</th>
      <th>Valor</th><th>R$/L</th><th>Tanque completo</th>{!readOnly && <th>Ações</th>}
    </tr></thead>
    <tbody>
      {rows.map((entry) => {
        const truck = findTruck(trucks, entry.truckId);
        return <tr key={entry.id} className={!readOnly ? "editable-row" : ""} onClick={!readOnly ? () => onOpen(entry) : undefined}>
          <td>{dateLabel(entry.date)}</td>
          <td>{truck?.name || "Caminhão não encontrado"}</td>
          <td>{truck?.plate || entry.plate || "—"}</td>
          <td>{[entry.location, entry.station].filter(Boolean).join(" · ") || "—"}</td>
          <td>{Number(entry.liters).toLocaleString("pt-BR")}</td>
          <td>{money(entry.amount)}</td>
          <td>{money(entry.amount / entry.liters)}</td>
          <td>{entry.fullTank ? "Sim" : "Não"}</td>
          {!readOnly && <td>
            <button type="button" className="secondary-button" onClick={stop(onOpen, entry)}>Editar</button>{" "}
            <button type="button" className="secondary-button" onClick={stop(onRemove, entry)}>Excluir</button>
          </td>}
        </tr>;
      })}
      {!rows.length && <tr><td colSpan={readOnly ? 8 : 9}>Nenhum abastecimento encontrado.</td></tr>}
    </tbody>
  </table></div>;
}

function FuelingForm({ form, setForm, editing, saving, trucks, drivers, previewAverage, onSubmit, onCancel }) {
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const title = editing ? "EDITAR ABASTECIMENTO" : "ADICIONAR ABASTECIMENTO";
  const dieselPrice = isPositive(form.liters) && isPositive(form.amount) ? (Number(form.amount) / Number(form.liters)).toFixed(3) : "";
  return <form className="record-editor fueling-record-editor" onSubmit={onSubmit}>
    <div className="editor-heading fueling-editor-heading">
      <h3>{title}</h3>
      <button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button>
    </div>
    <div className="editor-grid fueling-editor-grid">
      <label className={requiredClass(!form.date)}> Data *<input type="date" required value={form.date} onChange={set("date")} /></label>
      <label className={requiredClass(!form.truckId)}> Caminhão *<select required value={form.truckId} onChange={set("truckId")}>
        <option value="">Selecione</option>
        {trucks.map((truck) => <option key={truck.id} value={String(truck.id)}>{truck.name}</option>)}
      </select></label>
      <label className="editor-field">Placa<input disabled value={findTruck(trucks, form.truckId)?.plate || ""} /></label>
      <label className="editor-field">Motorista<select value={form.driverId || ""} onChange={set("driverId")}>
        <option value="">Selecione</option>
        {drivers.map((driver) => <option key={driver.id} value={String(driver.id)}>{driver.name}</option>)}
      </select></label>
      <MunicipalityField label="Cidade" value={form.location} onChange={(location) => setForm((prev) => ({ ...prev, location }))} placeholder="Cidade - UF" />
      <label className="editor-field">Posto<input value={form.station} onChange={set("station")} /></label>
      <label className={requiredClass(!isPositive(form.liters))}> Litros *<input type="number" min="0.001" step="0.001" required value={form.liters} onChange={set("liters")} /></label>
      <label className={requiredClass(!isPositive(form.amount), "fueling-amount-field")}><span>Valor abastecido (R$) *</span><input type="number" min="0.01" step="0.01" required value={form.amount} onChange={set("amount")} /></label>
      <label className="editor-field">Preço do diesel (R$/L)<input disabled value={dieselPrice} /></label>
      <label className="editor-field">Média (km/l)<input readOnly value={previewAverage === null ? "" : previewAverage.toFixed(2).replace(".", ",")} /></label>
      <label className="editor-field">Quilometragem<input type="number" min="0" step="1" value={form.odometer ?? ""} onChange={set("odometer")} /></label>
      <label className="editor-field">Completou o tanque?<select value={form.fullTank ? "sim" : "nao"} onChange={(e) => setForm({ ...form, fullTank: e.target.value === "sim" })}>
        <option value="sim">Sim</option>
        <option value="nao">Não</option>
      </select></label>
      <label className="editor-field fueling-notes">Observações (Opcional)<textarea value={form.notes} onChange={set("notes")} /></label>
    </div>
    <p className="fueling-help">O abastecimento gera uma despesa em Combustível. Não vincula automaticamente o custo a um frete.</p>
    <div className="editor-actions">
      <button className="primary-button" disabled={saving} type="submit">{saving ? "Salvando…" : "SALVAR ABASTECIMENTO"}</button>
    </div>
  </form>;
}
