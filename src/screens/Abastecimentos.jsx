import { useEffect, useMemo, useState } from "react";
import { matchesRecordSearch } from "../lib/recordSearch.js";
import AddRecordButton from "../components/AddRecordButton.jsx";
import FieldFilters from "../components/FieldFilters.jsx";
import FormDialog from "../components/FormDialog.jsx";
import MunicipalityField from "../components/MunicipalityField.jsx";
import PeriodRangeFilter from "../components/PeriodRangeFilter.jsx";
import RefreshButton from "../components/RefreshButton.jsx";
import { matchesFilters } from "../lib/recordFilters.js";
import { fuelingFilters } from "../domain/screenFilters.js";
import { money, dateLabel, todayISO } from "../lib/formatters.js";
import {
  FUEL_TYPES,
  blankFuelingForm,
  buildFuelingEntry,
  consumptionAverage,
  fuelingFormError,
  fuelingWarnings,
  isArla,
  isPositive,
  lastTruckFueling,
  previewConsumption,
  sortFuelings,
  updateFuelingField,
  usedValues,
} from "../domain/fuelings.js";
import "./Abastecimentos.css";

// Mantido para quem importava a média por esta tela.
export { consumptionAverage } from "../domain/fuelings.js";

const newId = () => globalThis.crypto?.randomUUID?.() || `fuel-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const sameId = (a, b) => String(a) === String(b);
const findTruck = (trucks, id) => trucks.find((truck) => sameId(truck.id, id));
const requiredClass = (empty, extra = "") => `editor-field ${extra}${extra ? " " : ""}${empty ? "fueling-required-empty" : ""}`;

export default function Abastecimentos({ data, onSave, readOnly, loading, version, onRefresh, recordNavigation }) {
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [formVersion, setFormVersion] = useState(version);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({ query: "", start: "", end: "" });
  const [fieldValues, setFieldValues] = useState({});
  const setFilter = (key) => (value) => setFilters((old) => ({ ...old, [key]: value }));

  const trucks = data.trucks || [];
  const drivers = (data.employees || []).filter((person) => /motorista/i.test(String(person.role || person.function || "")));
  const records = data.fuelings || [];

  const fields = useMemo(() => fuelingFilters(data), [data]);
  const filtered = useMemo(() => sortFuelings(records.filter((item) =>
    matchesFilters(item, fields, fieldValues)
    // Uma data específica vale no lugar do período.
    && (fieldValues.date || ((!filters.start || item.date >= filters.start) && (!filters.end || item.date <= filters.end)))
    && matchesRecordSearch(item, filters.query, ["location", "station", "notes"], [
      drivers.find((driver) => sameId(driver.id, item.driverId))?.name,
      findTruck(trucks, item.truckId)?.name,
    ]))).reverse(), [records, filters, fields, fieldValues, trucks, drivers]);
  const previewAverage = useMemo(() => previewConsumption(records, form, editing), [form, editing, records]);
  const warnings = useMemo(() => fuelingWarnings(records, form, editing, todayISO()), [form, editing, records]);
  const diesel = filtered.filter((item) => !isArla(item));
  const totalLiters = diesel.reduce((sum, item) => sum + Number(item.liters || 0), 0);
  const dieselAmount = diesel.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const totalAmount = filtered.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const [savedMessage, setSavedMessage] = useState("");

  const open = (record) => {
    setError("");
    setSavedMessage("");
    setEditing(record?.id || null);
    setFormVersion(version);
    setForm(record
      ? {
        ...record,
        fuelType: record.fuelType || "diesel",
        liters: String(record.liters),
        amount: String(record.amount),
        price: record.liters ? String(Math.round((record.amount / record.liters) * 1000) / 1000) : "",
        odometer: String(record.odometer || ""),
      }
      : blankFuelingForm(todayISO()));
  };

  // Clique em ÚLTIMOS ABASTECIMENTOS (Balanço Geral): abre direto o registro escolhido.
  useEffect(() => {
    if (recordNavigation?.page !== "fuelings" || readOnly) return;
    const record = records.find((item) => sameId(item.id, recordNavigation.recordId));
    if (record) open(record);
    else setError("Abastecimento não encontrado.");
    // Só reage a uma nova navegação pedida pelo usuário, não a cada atualização dos dados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordNavigation?.requestId]);

  // Grava com o mesmo controle de versão usado nas outras telas.
  const persist = async (next, expectedVersion, fallbackMessage) => {
    setSaving(true);
    setError("");
    try {
      // O próximo lançamento da folha parte da versão que acabou de ser gravada.
      setFormVersion(await onSave({ ...data, ...next }, expectedVersion));
      return true;
    } catch (e) {
      const message = e?.message || fallbackMessage;
      setError(message);
      // Os dados mudaram em outro computador: fecha, como nas outras telas, para não ficar preso no erro.
      if (message.includes("mudaram") || message.includes("alterou os dados")) setForm(null);
      return false;
    } finally {
      setSaving(false);
    }
  };

  // "Salvar e lançar outro" mantém data, caminhão e motorista: ideal para passar a folha inteira.
  const save = async (event, another = false) => {
    event.preventDefault();
    if (readOnly || saving) return;
    const truck = findTruck(trucks, form.truckId);
    const message = fuelingFormError({ form, truck });
    if (message) { setError(message); return; }

    const entry = buildFuelingEntry(form, truck, editing || newId());
    const saved = await persist({
      fuelings: editing ? records.map((item) => item.id === editing ? entry : item) : [...records, entry],
    }, formVersion, "Não foi possível salvar.");
    if (!saved) return;
    setEditing(null);
    if (another) {
      setSavedMessage(`Salvo: ${entry.liters.toLocaleString("pt-BR")} L em ${dateLabel(entry.date)}. Pode lançar o próximo.`);
      setForm(blankFuelingForm(todayISO(), entry));
    } else {
      setSavedMessage("");
      setForm(null);
    }
  };

  const remove = async (entry) => {
    if (readOnly) return;
    if (!window.confirm("Excluir este abastecimento?")) return;
    await persist({
      fuelings: records.filter((item) => item.id !== entry.id),
      // Lançamentos antigos ainda têm uma despesa vinculada (oculta): sai junto.
      expenses: (data.expenses || []).filter((item) => item.fuelingId !== entry.id),
    }, version, "Não foi possível excluir.");
  };

  return <section className="rr-fuelings rr-operational-page">
    <div className="panel-heading fueling-page-heading">
      <h3>ABASTECIMENTOS</h3>
      {!readOnly && <AddRecordButton disabled={saving || loading} onClick={() => open(null)} title="Adicionar abastecimento" />}
    </div>
    {error && !form && <div className="error-banner" role="alert">{error}</div>}

    <div className="fueling-filter-panel">
      <div className="page-filters fueling-filters">
        <input aria-label="Buscar registros" placeholder="Buscar registros" value={filters.query} onChange={(e) => setFilter("query")(e.target.value)} />
        <PeriodRangeFilter startDate={filters.start} endDate={filters.end} onStartDateChange={setFilter("start")} onEndDateChange={setFilter("end")} />
        <button type="button" className="secondary-button" onClick={() => { setFilters({ query: "", start: "", end: "" }); setFieldValues({}); }}>Limpar filtros</button>
      </div>
      <FieldFilters fields={fields} rows={records} values={fieldValues} onChange={setFieldValues} />
    </div>

    <div className="fueling-summary">
      <div><span>Litros de diesel</span><strong>{totalLiters.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L</strong></div>
      <div><span>Valor total (diesel + ARLA)</span><strong>{money(totalAmount)}</strong></div>
      <div><span>Preço médio do diesel</span><strong>{totalLiters ? money(dieselAmount / totalLiters) : "—"}</strong></div>
    </div>

    <section className="fueling-table-panel">
      <div className="fueling-table-heading">
        <h3>ABASTECIMENTOS REGISTRADOS</h3>
        <RefreshButton onRefresh={onRefresh} loading={loading} />
      </div>
      <FuelingTable rows={filtered} records={records} trucks={trucks} drivers={drivers} readOnly={readOnly} onOpen={open} onRemove={remove} />
    </section>

    {form && !readOnly && <FormDialog label={editing ? "EDITAR ABASTECIMENTO" : "ADICIONAR ABASTECIMENTO"} resetKey={formVersion} onClose={() => setForm(null)}>
      {error && <div className="error-banner" role="alert">{error}</div>}
      <FuelingForm
        form={form} setForm={setForm} editing={editing} saving={saving}
        trucks={trucks} drivers={drivers} records={records} previewAverage={previewAverage}
        warnings={warnings} savedMessage={savedMessage}
        onSubmit={save} onCancel={() => { setForm(null); setSavedMessage(""); }}
      />
    </FormDialog>}
  </section>;
}

function FuelingTable({ rows, records, trucks, drivers, readOnly, onOpen, onRemove }) {
  const stop = (action, entry) => (event) => { event.stopPropagation(); action(entry); };
  return <div className="table-scroll"><table>
    <thead><tr>
      <th>Data</th><th>Caminhão</th><th>Placa</th><th>Motorista</th><th>Cidade / Posto</th><th>Litros</th>
      <th>Valor</th><th>R$/L</th><th>Tanque completo</th><th>KM</th><th>Média</th>{!readOnly && <th>Ações</th>}
    </tr></thead>
    <tbody>
      {rows.map((entry) => {
        const truck = findTruck(trucks, entry.truckId);
        const average = consumptionAverage(records, entry);
        return <tr key={entry.id} className={!readOnly ? "editable-row" : ""} onClick={!readOnly ? () => onOpen(entry) : undefined}>
          <td>{dateLabel(entry.date)}</td>
          <td>{truck?.name || "Caminhão não encontrado"}</td>
          <td>{truck?.plate || entry.plate || "—"}</td>
          <td>{drivers.find((driver) => sameId(driver.id, entry.driverId))?.name || "—"}</td>
          <td>{[entry.location, entry.station].filter(Boolean).join(" · ") || "—"}</td>
          <td>{Number(entry.liters).toLocaleString("pt-BR")}{isArla(entry) ? " (ARLA)" : ""}</td>
          <td>{money(entry.amount)}</td>
          <td>{money(entry.amount / entry.liters)}</td>
          <td>{isArla(entry) ? "—" : entry.fullTank ? "Sim" : "Não"}</td>
          <td>{entry.odometer ? Number(entry.odometer).toLocaleString("pt-BR") : "—"}</td>
          <td>{average === null ? "—" : `${average.toFixed(2).replace(".", ",")} km/l`}</td>
          {!readOnly && <td>
            <button type="button" className="secondary-button" onClick={stop(onOpen, entry)}>Editar</button>{" "}
            <button type="button" className="secondary-button" onClick={stop(onRemove, entry)}>Excluir</button>
          </td>}
        </tr>;
      })}
      {!rows.length && <tr><td colSpan={readOnly ? 11 : 12}>Nenhum abastecimento encontrado.</td></tr>}
    </tbody>
  </table></div>;
}

function FuelingForm({ form, setForm, editing, saving, trucks, drivers, records, previewAverage, warnings, savedMessage, onSubmit, onCancel }) {
  const set = (key) => (event) => setForm((prev) => updateFuelingField(prev, key, event.target.value));
  const title = editing ? "EDITAR ABASTECIMENTO" : "ADICIONAR ABASTECIMENTO";
  const arla = isArla(form);
  const last = lastTruckFueling(records, form.truckId, editing);
  const stations = useMemo(() => usedValues(records, "station"), [records]);

  // Ao escolher o caminhão, já sugere o motorista que usou ele por último.
  const chooseTruck = (event) => {
    const truckId = event.target.value;
    setForm((prev) => {
      const previous = lastTruckFueling(records, truckId, editing);
      return { ...prev, truckId, driverId: prev.driverId || previous?.driverId || "" };
    });
  };

  return <form className="record-editor fueling-record-editor" onSubmit={(event) => onSubmit(event, false)}>
    <div className="editor-heading fueling-editor-heading">
      <h3>{title}</h3>
      <button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button>
    </div>
    {savedMessage && <div className="fueling-saved" role="status">✓ {savedMessage}</div>}

    <div className="editor-grid fueling-editor-grid">
      <label className={requiredClass(!form.date)}> Data *<input type="date" required value={form.date} onChange={set("date")} /></label>
      <label className={requiredClass(!form.truckId)}> Caminhão *<select required autoFocus={!form.truckId} value={form.truckId} onChange={chooseTruck}>
        <option value="">Selecione</option>
        {trucks.filter((truck) => truck.active !== false || sameId(truck.id, form.truckId)).map((truck) => <option key={truck.id} value={String(truck.id)}>{truck.name}{truck.plate ? ` · ${truck.plate}` : ""}</option>)}
      </select></label>
      <label className="editor-field">Motorista<select value={form.driverId || ""} onChange={set("driverId")}>
        <option value="">Selecione</option>
        {drivers.filter((driver) => driver.active !== false || sameId(driver.id, form.driverId)).map((driver) => <option key={driver.id} value={String(driver.id)}>{driver.name}</option>)}
      </select></label>

      <label className="editor-field">Tipo<select value={form.fuelType || "diesel"} onChange={set("fuelType")}>
        {FUEL_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
      </select></label>
      <label className="editor-field">Preço do litro (R$)<input type="number" inputMode="decimal" autoFocus={Boolean(form.truckId)} min="0" step="0.001" placeholder="Ex.: 6,39" value={form.price ?? ""} onChange={set("price")} /></label>
      <label className={requiredClass(!isPositive(form.liters))}> Litros *<input type="number" inputMode="decimal" min="0.001" step="0.001" required value={form.liters} onChange={set("liters")} /></label>

      <label className={requiredClass(!isPositive(form.amount), "fueling-amount-field")}><span>Valor total (R$) *</span><input type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="Calcula sozinho" value={form.amount} onChange={set("amount")} /></label>
      {!arla && <label className="editor-field">Completou o tanque?<select value={form.fullTank ? "sim" : "nao"} onChange={(e) => setForm({ ...form, fullTank: e.target.value === "sim" })}>
        <option value="sim">Sim</option>
        <option value="nao">Não</option>
      </select></label>}
      {!arla && <label className="editor-field">Quilometragem<input type="number" inputMode="numeric" min="0" step="1" placeholder={last?.odometer ? `Último: ${Number(last.odometer).toLocaleString("pt-BR")}` : ""} value={form.odometer ?? ""} onChange={set("odometer")} /></label>}

      <label className="editor-field">Posto<input list="fueling-stations" value={form.station} onChange={set("station")} /></label>
      <datalist id="fueling-stations">{stations.map((name) => <option key={name} value={name} />)}</datalist>
      <MunicipalityField label="Cidade" value={form.location} onChange={(location) => setForm((prev) => ({ ...prev, location }))} placeholder="Cidade - UF" />
      {!arla && <label className="editor-field">Média (km/l)<input readOnly value={previewAverage === null ? "" : previewAverage.toFixed(2).replace(".", ",")} /></label>}

      <label className="editor-field fueling-notes">Observações (Opcional)<textarea value={form.notes} onChange={set("notes")} /></label>
    </div>

    {warnings.length > 0 && <ul className="fueling-warnings" role="alert">
      {warnings.map((text) => <li key={text}>⚠ {text}</li>)}
    </ul>}
    <p className="fueling-help">Digite o preço do litro e depois os litros: o total sai sozinho (ou digite o total da nota). A média só é calculada entre tanques completos; ARLA não entra na média. Abastecimento é à vista: já fica como pago e não entra em Despesas.</p>
    <div className="editor-actions fueling-actions">
      {!editing && <button className="secondary-button" disabled={saving} type="button" onClick={(event) => onSubmit(event, true)}>SALVAR E LANÇAR OUTRO</button>}
      <button className="primary-button" disabled={saving} type="submit">{saving ? "Salvando…" : "SALVAR ABASTECIMENTO"}</button>
    </div>
  </form>;
}
