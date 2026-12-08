import { buildExpenseInstallments, expenseOpen, expensePaid } from "../domain/expenseAccounts.js";
import "../styles/expense-form.css";

const QUICK_INSTALLMENTS = [1, 2, 3, 6, 10, 12];
const n = (value) => Math.max(0, Number(value) || 0);
const filled = (value) => String(value ?? "").trim() !== "";

/** Campo do formulário de despesa: asterisco e vermelho enquanto obrigatório vazio. */
function ExpenseField({ label, value, onChange, required = false, type = "text", options, placeholder, readOnly = false, className = "", hint, ...rest }) {
  const empty = required && !readOnly && !filled(value);
  return <label className={`editor-field expense-field ${empty ? "freight-required-empty" : ""} ${className}`}>
    <span>{label}{required ? " *" : ""}</span>
    {options ? <select value={value ?? ""} onChange={(event) => onChange(event.target.value)} required={required} disabled={readOnly}>
      {options.map((item) => typeof item === "string"
        ? <option key={item} value={item}>{item}</option>
        : <option key={item.value} value={item.value}>{item.label}</option>)}
    </select>
      : type === "textarea" ? <textarea value={value ?? ""} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} rows={3} />
        : <input type={type} value={value ?? ""} onChange={(event) => onChange(event.target.value)} required={required} placeholder={placeholder}
          readOnly={readOnly} onWheel={type === "number" ? (event) => event.currentTarget.blur() : undefined} {...rest} />}
    {hint && <small className="expense-field-hint">{hint}</small>}
  </label>;
}

/**
 * Formulário ADICIONAR / EDITAR DESPESA.
 * Segue o padrão visual do formulário de Fretes: blocos com faixa escura,
 * obrigatórios em vermelho e resumo financeiro calculado automaticamente.
 */
export default function ExpenseForm({ value, setValue, onSubmit, onCancel, onDelete, saving, categories = [], trucks = [], editing = null, fmt }) {
  const patch = (key) => (next) => setValue((current) => ({ ...current, [key]: next }));
  const hasPayments = Boolean(editing && (editing.installments || []).some((item) => n(item.paid) > 0 || (item.payments || []).length));
  const count = Math.max(1, Math.min(120, Math.floor(n(value.installmentsCount)) || 1));
  const total = n(value.value);
  const firstDue = value.due || "";
  const preview = hasPayments ? editing.installments || [] : total > 0 && firstDue ? buildExpenseInstallments(total, count, firstDue) : [];
  const truck = trucks.find((item) => item.name === value.truck);
  const paid = editing ? expensePaid(editing) : 0;
  const open = editing ? expenseOpen(editing) : total;
  const equalParts = preview.length > 1 && preview.every((item) => item.value === preview[0].value);
  const plan = !total ? "—"
    : count === 1 ? "À vista"
      : equalParts ? `${count}x de ${fmt.money(preview[0].value)}` : `${count} parcelas`;

  const summary = [
    ["Valor total", fmt.money(total), "expense-summary-total"],
    ["Parcelamento", plan],
    ["1ª parcela", preview[0] ? fmt.dateLabel(preview[0].due) : "—"],
    ["Última parcela", preview.length ? fmt.dateLabel(preview[preview.length - 1].due) : "—"],
    ["Categoria", value.category || "—"],
    ["Caminhão", value.truck ? `${value.truck}${truck?.plate ? ` · ${truck.plate}` : ""}` : "Não vinculado"],
    ...(editing ? [["Pago", fmt.money(paid), "expense-summary-paid"], ["Em aberto", fmt.money(open), "expense-summary-open"]] : []),
  ];
  const valid = filled(value.created) && filled(value.description) && total > 0 && filled(firstDue);
  const truckOptions = [{ value: "", label: "Não vinculado" }, ...trucks.filter((item) => item.active !== false || item.name === value.truck).map((item) => ({ value: item.name, label: item.plate ? `${item.name} · ${item.plate}` : item.name }))];
  const categoryOptions = categories.includes(value.category) || !value.category ? categories : [value.category, ...categories];

  return <form className="record-editor expense-editor" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
    <div className="editor-heading"><h3>{editing ? "EDITAR DESPESA" : "ADICIONAR DESPESA"}</h3><button className="secondary-button" type="button" onClick={onCancel}>Cancelar</button></div>

    <div className="expense-layout">
      <div className="expense-main">
        <section className="expense-block">
          <h4>Dados da despesa</h4>
          <div className="expense-grid">
            <ExpenseField label="Descrição" value={value.description} onChange={patch("description")} required placeholder="Ex.: Troca de pneus dianteiros" className="expense-span-2" />
            <ExpenseField label="Data do lançamento" type="date" value={value.created} onChange={patch("created")} required />
            <ExpenseField label="Categoria" value={value.category} onChange={patch("category")} options={categoryOptions} />
            <ExpenseField label="Caminhão" value={value.truck} onChange={patch("truck")} options={truckOptions} />
            <ExpenseField label="Fornecedor / oficina" value={value.supplier} onChange={patch("supplier")} placeholder="Opcional" />
          </div>
        </section>

        <section className="expense-block">
          <h4>Valor e parcelamento</h4>
          <div className="expense-grid">
            <ExpenseField label="Valor total (R$)" type="number" min="0.01" step="0.01" value={value.value} onChange={patch("value")} required readOnly={hasPayments} placeholder="0,00" />
            <ExpenseField label="Vencimento da 1ª parcela" type="date" value={value.due} onChange={patch("due")} required readOnly={hasPayments} />
            <ExpenseField label="Quantidade de parcelas" type="number" min="1" max="120" step="1" value={value.installmentsCount} onChange={patch("installmentsCount")} required readOnly={hasPayments} />
          </div>
          {!hasPayments && <div className="expense-quick" role="group" aria-label="Parcelamento rápido">
            <span>Parcelamento rápido</span>
            {QUICK_INSTALLMENTS.map((option) => <button key={option} type="button"
              className={`expense-chip ${count === option ? "is-active" : ""}`}
              onClick={() => patch("installmentsCount")(String(option))}>{option === 1 ? "À vista" : `${option}x`}</button>)}
          </div>}
          {hasPayments && <p className="expense-locked-note">Esta despesa já tem pagamentos registrados. Valor, vencimento e parcelas ficam bloqueados para preservar o histórico.</p>}
          {preview.length > 0 && <div className={`expense-preview ${hasPayments ? "has-status" : ""}`}>
            <div className="expense-preview-heading">Parcelas <span>({preview.length})</span></div>
            <ol>{preview.map((item, index) => <li key={index}>
              <span className="expense-preview-number">{index + 1}/{preview.length}</span>
              <span>{fmt.dateLabel(item.due)}</span>
              <strong>{fmt.money(item.value)}</strong>
              {hasPayments && <em className={`expense-preview-status ${n(item.paid) >= n(item.value) - 0.009 ? "is-paid" : n(item.paid) > 0 ? "is-partial" : ""}`}>
                {n(item.paid) >= n(item.value) - 0.009 ? "Paga" : n(item.paid) > 0 ? "Parcial" : "Aberta"}
              </em>}
            </li>)}</ol>
          </div>}
        </section>

        <section className="expense-block">
          <h4>Observações</h4>
          <div className="expense-grid expense-grid-single">
            <ExpenseField label="Informações adicionais" type="textarea" value={value.notes} onChange={patch("notes")} placeholder="Nota fiscal, peça trocada, quilometragem do caminhão…" />
          </div>
        </section>
      </div>

      <aside className="expense-summary" aria-label="Resumo da despesa">
        <h4>RESUMO DA DESPESA</h4>
        <dl>{summary.map(([label, text, className = ""]) => <div key={label} className={className}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
      </aside>
    </div>

    <div className="editor-actions expense-actions">
      {!valid && <p className="expense-save-hint">Preencha os campos em vermelho para salvar.</p>}
      {editing && onDelete && !hasPayments && <button type="button" className="danger-button expense-delete-button" disabled={saving} onClick={onDelete}>Excluir despesa</button>}
      <button type="submit" className="primary-button expense-save-button" disabled={saving || !valid}>{saving ? "Salvando…" : "Salvar despesa"}</button>
    </div>
  </form>;
}
