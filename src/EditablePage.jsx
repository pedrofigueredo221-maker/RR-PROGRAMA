import { matchesRecordSearch } from "./lib/recordSearch.js";
import RefreshButton from "./components/RefreshButton.jsx";
import PeriodRangeFilter from "./components/PeriodRangeFilter.jsx";
import "./styles/corporate-table-headings.css";
import { useEffect, useState } from "react";
import { money as formatMoney, dateLabel, todayISO as today } from "./lib/formatters.js";
import { currentMonthRange, isWithinPeriod } from "./lib/dates.js";
import { buildExpenseInstallments, installmentPlanChanged, withoutFuelings } from "./domain/expenseAccounts.js";
import { DRAFT_TOP_FIELDS, freightContradiction, freightMinimumMissing, freightSaveMode } from "./domain/freightValidation.js";
import { categoryFilters, employeeFilters, expenseFilters, freightFilters, truckFilters } from "./domain/screenFilters.js";
import { deleteBlockReason } from "./domain/registry.js";
import { matchesFilters } from "./lib/recordFilters.js";
import FieldFilters from "./components/FieldFilters.jsx";
import { syncTrucksLastKm } from "./domain/freightStages.js";
import Fretes from "./screens/Fretes.jsx";
import Despesas from "./screens/Despesas.jsx";
import Cadastros from "./screens/Cadastros.jsx";

const uid = () =>
  globalThis.crypto?.randomUUID?.() || `rr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
const number = (value) => Math.max(0, Number(value) || 0);
const money = (value) => formatMoney(number(value));
const defaultCategories = [
  "Combustível",
  "Pedágio",
  "Óleo e lubrificantes",
  "Mecânico",
  "Oficina",
  "Pneus",
  "Elétrica",
  "Peças",
  "Documentação",
  "Seguro",
  "Lavagem",
  "Manutenção",
  "Despesas gerais",
  "Outros",
];
const blankStage = () => ({
  date: "",
  origin: "",
  destination: "",
  kmStart: "",
  kmEnd: "",
  liters: "",
  dieselPrice: "",
  fuelTotal: "",
  toll: "",
});
const blankFreight = () => ({
  emptyTrip: blankStage(),
  loadedTrip: blankStage(),
  date: "",
  customer: "",
  driver: "",
  truck: "",
  origin: "",
  destination: "",
  value: "",
  discount: "",
  toll: "",
  deductToll: false,
  commissionType: "",
  commission: "",
  bonus: "",
  km: "",
  liters: "",
  dieselPrice: "",
  fuelActual: "",
  otherCosts: "",
  notes: "",
});
const blankExpense = () => ({
  created: today(),
  description: "",
  category: "Despesas gerais",
  truck: "",
  supplier: "",
  value: "",
  due: today(),
  installmentsCount: "1",
  notes: "",
});
const blankEmployee = () => ({
  name: "",
  role: "Motorista",
  phone: "",
  commissionType: "percent",
  commissionValue: "",
  deductToll: false,
  active: true,
});
const blankTruck = () => ({ name: "", plate: "", driverId: "", active: true });

function Field({ label, value, onChange, type = "text", required = false, min, step, options, placeholder }) {
  return (
    <label className="editor-field">
      {label}
      {options ? (
        <select value={value ?? ""} onChange={(e) => onChange(e.target.value)} required={required}>
          {options.map((item) =>
            typeof item === "string" ? (
              <option key={item} value={item}>
                {item}
              </option>
            ) : (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ),
          )}
        </select>
      ) : (
        <input
          type={type}
          value={type === "checkbox" ? undefined : (value ?? "")}
          checked={type === "checkbox" ? Boolean(value) : undefined}
          onChange={(e) => onChange(type === "checkbox" ? e.target.checked : e.target.value)}
          required={required}
          min={min}
          step={step}
          placeholder={placeholder}
        />
      )}
    </label>
  );
}

function RecordForm({ title, fields, value, setValue, onSubmit, onCancel, saving }) {
  return (
    <form
      className="record-editor"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="editor-heading">
        <h3>{title}</h3>
        <button className="secondary-button" type="button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
      <div className="editor-grid">
        {fields.map((field) => (
          <Field
            key={field.key}
            {...field}
            value={value[field.key]}
            onChange={(next) => setValue((old) => ({ ...old, [field.key]: next }))}
          />
        ))}
      </div>
      <div className="editor-actions">
        <button className="primary-button" type="submit" disabled={saving}>
          {saving ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

function Actions({ onEdit, onDelete }) {
  return (
    <div className="record-actions">
      <button
        className="secondary-button"
        type="button"
        title="Editar registro"
        aria-label="Editar registro"
        onClick={onEdit}
      >
        ✎
      </button>
      <button
        className="danger-button"
        type="button"
        title="Excluir registro"
        aria-label="Excluir registro"
        onClick={onDelete}
      >
        ▤
      </button>
    </div>
  );
}

export default function EditablePage({ page, data, onSave, readOnly, loading, version, onRefresh, recordNavigation }) {
  const [form, setForm] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [formVersion, setFormVersion] = useState(version);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [startDate, setStartDate] = useState(() => currentMonthRange().start);
  const [endDate, setEndDate] = useState(() => currentMonthRange().end);
  const inRange = (date) => isWithinPeriod(date, startDate, endDate);
  const [tab, setTab] = useState("employees");
  const [payment, setPayment] = useState(null);
  // Filtros por campo, guardados separadamente para cada tabela (viagens, despesas e abas de Cadastros).
  const [fieldFilters, setFieldFilters] = useState({});
  const filterScope = page === "cadastros" ? tab : page;
  const filterValues = fieldFilters[filterScope] || {};
  const setFilterValues = (next) => setFieldFilters((old) => ({ ...old, [filterScope]: next }));
  // Ao navegar entre telas, retornar sempre à consulta, sem formulário herdado.
  useEffect(() => {
    setForm(null);
    setEditingId(null);
    setPayment(null);
    setError("");
  }, [page]);

  const startCreate = (kind) => {
    if (readOnly) return;
    setError("");
    setEditingId(null);
    setFormVersion(version);
    setForm(
      kind === "freight"
        ? blankFreight()
        : kind === "expense"
          ? blankExpense()
          : kind === "employee"
            ? blankEmployee()
            : kind === "truck"
              ? blankTruck()
              : { name: "" },
    );
  };
  const startEdit = (kind, record) => {
    if (readOnly) return;
    setError("");
    setEditingId(record.id);
    setFormVersion(version);
    setForm(
      kind === "freight"
        ? {
            ...blankFreight(),
            ...record,
            value: String(record.value ?? ""),
            discount: String(record.discount ?? 0),
            toll: String(record.toll ?? 0),
            bonus: String(record.bonus ?? 0),
            commission: String(record.commission ?? 13),
            // Frete inacabado: campos deixados em branco voltam em branco (e em vermelho).
            ...Object.fromEntries((record.incomplete ? record.blankFields || [] : []).map((key) => [key, ""])),
          }
        : kind === "expense"
          ? {
              ...blankExpense(),
              ...record,
              value: String(record.value ?? ""),
              installmentsCount: String((record.installments || []).length || 1),
              // Mantém o vencimento real da 1ª parcela (antes voltava para hoje ao editar).
              due: record.installments?.[0]?.due || today(),
            }
          : { ...record },
    );
  };
  // Ao chegar por duplo clique em outra tela, localiza o registro original
  // e abre o mesmo formulário de edição já utilizado pela listagem.
  useEffect(() => {
    if (!recordNavigation || recordNavigation.page !== page) return;
    const key = page === "freights" ? "freights" : page === "expenses" ? "expenses" : null;
    const kind = page === "freights" ? "freight" : "expense";
    const record = key && (data[key] || []).find((item) => String(item.id) === String(recordNavigation.recordId));
    if (!record) {
      setError("Registro não encontrado.");
      return;
    }
    setQuery("");
    setStartDate("");
    setEndDate("");
    setFilterValues({});
    if (!readOnly) startEdit(kind, record);
    // O requestId muda apenas em uma nova navegação solicitada pelo usuário.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordNavigation?.requestId, page]);

  const commit = async (next, expectedVersion = form ? formVersion : version) => {
    if (readOnly) {
      setError("Perfil visitante: alterações não são permitidas.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave(next, expectedVersion);
      setForm(null);
      setEditingId(null);
      setPayment(null);
    } catch (e) {
      const message = e?.message || "Não foi possível salvar. Os dados locais foram preservados.";
      setError(message);
      if (message.includes("mudaram") || message.includes("alterou os dados")) {
        setForm(null);
        setEditingId(null);
        setPayment(null);
      }
    } finally {
      setSaving(false);
    }
  };
  const remove = async (key, record) => {
    if (readOnly) {
      setError("Perfil visitante: exclusões não são permitidas.");
      return;
    }
    if (key === "freights" && (number(record.received) > 0 || (record.receipts || []).length > 0)) {
      setError(
        "Este frete já possui recebimentos registrados. Preserve o histórico financeiro; não é possível excluí-lo por esta tela.",
      );
      return;
    }
    if (
      key === "expenses" &&
      (record.installments || []).some((item) => number(item.paid) > 0 || (item.payments || []).length > 0)
    ) {
      setError(
        "Esta despesa já possui pagamentos registrados. Preserve o histórico financeiro; não é possível excluí-la por esta tela.",
      );
      return;
    }
    const blocked = deleteBlockReason(data, key, record);
    if (blocked) {
      setError(blocked);
      return;
    }
    if (!window.confirm("Confirma excluir este registro? Esta ação será salva no banco compartilhado.")) return;
    const remaining = data[key].filter((item) => item.id !== record.id);
    // Excluir uma viagem devolve ao caminhão o KM final da viagem anterior.
    const trucks = key === "freights" ? syncTrucksLastKm(data.trucks || [], remaining, [record.truck]) : data.trucks;
    await commit({ ...data, [key]: remaining, ...(key === "freights" ? { trucks } : {}) });
  };
  const allFreights = data.freights || [];
  const allExpenses = data.expenses || [];
  const categories = data.categories?.length ? data.categories : defaultCategories;
  const categoryRows = categories.map((name) => ({ id: name, name }));
  const [filterFields, filterRows] = {
    freights: () => [freightFilters(data), allFreights],
    expenses: () => [expenseFilters(data), withoutFuelings(allExpenses)],
    employees: () => [employeeFilters(data), data.employees || []],
    trucks: () => [truckFilters(data), data.trucks || []],
    categories: () => [categoryFilters(data), categoryRows],
  }[filterScope]?.() || [[], []];
  const passesFilters = (row) => matchesFilters(row, filterFields, filterValues);
  // Uma data específica vale no lugar do período.
  const inPeriod = (...dates) => Boolean(filterValues.date) || dates.some(inRange);
  // Fretes sempre do mais recente para o mais antigo (mesma data: o lançado por último primeiro).
  const filteredFreights = allFreights
    .map((row, index) => ({ row, index }))
    .filter(
      ({ row }) =>
        matchesRecordSearch(
          row,
          query,
          ["customer", "driver", "truck", "origin", "destination", "notes", "id"],
          [dateLabel(row.date), row.date, money(row.value)],
        ) && inPeriod(row.date) && passesFilters(row),
    )
    .sort((a, b) => String(b.row.date || "").localeCompare(String(a.row.date || "")) || b.index - a.index)
    .map(({ row }) => row);
  const filteredExpenses = withoutFuelings(allExpenses).filter(
    (row) =>
      matchesRecordSearch(
        row,
        query,
        ["title", "description", "category", "truck", "supplier", "notes"],
        [money(row.value)],
      ) &&
      inPeriod(row.created, ...(row.installments || []).map((i) => i.due)) &&
      passesFilters(row),
  );
  const employees = (data.employees || []).filter((row) => matchesRecordSearch(row, query, ["name", "role", "phone"]));
  const trucks = (data.trucks || []).filter((row) => matchesRecordSearch(row, query, ["name", "plate"]));

  const saveFreight = () => {
    const original = editingId ? allFreights.find((freight) => freight.id === editingId) : null;
    const hasStages = Boolean(form.emptyTrip && form.loadedTrip);
    // Com o mínimo preenchido o frete pode ser salvo como INACABADO.
    const mode = hasStages ? freightSaveMode(form) : "complete";
    if (mode === "blocked") {
      const missing = freightMinimumMissing(form);
      setError(freightContradiction(form) || `Para salvar o frete como inacabado, preencha: ${missing.join(", ")}.`);
      return;
    }
    const incomplete = mode === "incomplete";
    const freightValue = number(form.value);
    // Adiantamento e saldo restante não são mais lançados no frete.
    // Recebimentos já existentes continuam preservados no registro.
    const receivedAtTrip = original ? number(original.received) : 0;
    if (receivedAtTrip > freightValue + 0.009) {
      setError("O valor do frete não pode ficar abaixo do total já recebido.");
      return;
    }
    const value = {
      ...form,
      id: editingId || uid(),
      value: freightValue,
      discount: number(form.discount),
      toll: number(form.toll),
      bonus: number(form.bonus),
      commission: number(form.commission),
      received: receivedAtTrip,
      km: number(form.km),
      liters: number(form.liters),
      dieselPrice: number(form.dieselPrice),
      fuelActual: number(form.fuelActual),
      otherCosts: number(form.otherCosts),
    };
    delete value.advance;
    delete value.currentBalance;
    if (hasStages) {
      value.date = form.loadedTrip.date || (incomplete ? form.emptyTrip.date : "");
      value.origin = form.emptyTrip.origin;
      value.destination = form.loadedTrip.destination;
      // Etapa sem KM final (frete inacabado) não entra na soma.
      value.km = [form.emptyTrip, form.loadedTrip].reduce((sum, s) => sum + Math.max(0, number(s.kmEnd) - number(s.kmStart)), 0);
      value.liters = number(form.emptyTrip.liters) + number(form.loadedTrip.liters);
      value.fuelActual = number(form.emptyTrip.fuelTotal) + number(form.loadedTrip.fuelTotal);
      value.toll = number(form.emptyTrip.toll) + number(form.loadedTrip.toll);
      value.dieselPrice = value.liters > 0 ? value.fuelActual / value.liters : 0;
    }
    value.fuelEstimated = number(value.liters) * number(value.dieselPrice);
    if (incomplete) {
      value.incomplete = true;
      value.blankFields = DRAFT_TOP_FIELDS.filter((key) => String(form[key] ?? "").trim() === "");
    } else {
      delete value.incomplete;
      delete value.blankFields;
    }
    value.receipts = original && Array.isArray(original.receipts) ? original.receipts : [];
    const freights = editingId ? allFreights.map((f) => (f.id === editingId ? value : f)) : [value, ...allFreights];
    return commit({
      ...data,
      freights,
      // Guarda no cadastro do caminhão o último KM final, para sugerir o KM inicial da próxima viagem.
      trucks: syncTrucksLastKm(data.trucks || [], freights, [value.truck, original?.truck]),
    });
  };
  const saveExpense = () => {
    const value = number(form.value);
    const count = Math.max(1, Math.min(120, Math.floor(number(form.installmentsCount) || 1)));
    const old = allExpenses.find((e) => e.id === editingId);
    let installments = old?.installments || [];
    const firstDue = form.due || today();
    if (installmentPlanChanged(old, { value, count, firstDue })) {
      // Mantém o dia do vencimento: 31/01 → 28/02 → 31/03 (antes ia para 03/03).
      installments = buildExpenseInstallments(value, count, firstDue);
      if (old?.installments?.some((i) => number(i.paid) > 0)) {
        setError(
          "Esta despesa já tem pagamentos. Para preservar o histórico, edite a descrição/categoria sem alterar valor, vencimento ou quantidade de parcelas.",
        );
        return;
      }
    }
    const expense = { ...form, id: editingId || uid(), value, installments, installmentsCount: undefined };
    delete expense.due;
    delete expense.installmentsCount;
    return commit({
      ...data,
      expenses: editingId ? allExpenses.map((e) => (e.id === editingId ? expense : e)) : [expense, ...allExpenses],
    });
  };

  const toolbar = (
    <>
    <div className="page-filters">
      <input
        aria-label="Buscar registros"
        placeholder="Buscar registros"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {page !== "cadastros" && (
        <PeriodRangeFilter
          startDate={startDate}
          endDate={endDate}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
        />
      )}
      <button
        className="secondary-button"
        onClick={() => {
          setQuery("");
          setStartDate("");
          setEndDate("");
          setFilterValues({});
        }}
        type="button"
      >
        Limpar filtros
      </button>
      <RefreshButton onRefresh={onRefresh} loading={loading} />
    </div>
    <FieldFilters fields={filterFields} rows={filterRows} values={filterValues} onChange={setFilterValues} />
    </>
  );
  const showError = error && (
    <div className="error-banner" role="alert">
      {error}
    </div>
  );

  const controller = {
    page,
    data,
    readOnly,
    loading,
    saving,
    form,
    setForm,
    editingId,
    setEditingId,
    startCreate,
    startEdit,
    saveFreight,
    saveExpense,
    showError,
    toolbar,
    filteredFreights,
    filteredExpenses,
    dateLabel,
    money,
    Actions,
    RecordForm,
    Field,
    remove,
    payment,
    setPayment,
    allFreights,
    allExpenses,
    number,
    commit,
    setError,
    categories,
    categoryRows,
    passesFilters,
    employees,
    trucks,
    tab,
    setTab,
    query,
    uid,
    today,
  };
  if (page === "freights") return <Fretes controller={controller} />;
  if (page === "expenses") return <Despesas controller={controller} />;
  if (page === "cadastros") return <Cadastros controller={controller} />;
  return (
    <section className="panel">
      <h3>Área não editável</h3>
      <p>Esta área é apenas para consulta nesta etapa.</p>
    </section>
  );
}
