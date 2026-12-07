import { useState } from "react";
import FormDialog from "../components/FormDialog.jsx";
import AddRecordButton from "../components/AddRecordButton.jsx";
import AccountActions from "../components/AccountActions.jsx";
import ContasAPagar from "./ContasAPagar.jsx";
import {
  expenseListStatus,
  expenseOpen,
  expensePaid,
  expenseStatus,
  firstOpenInstallmentIndex,
  hasExpensePayments,
  installmentOpen,
  installmentStatus,
  registerInstallmentPayment,
  statusClass,
} from "../domain/expenseAccounts.js";
import "../styles/accounts-standard.css";

const PAYMENT_OPTIONS = ["PIX", "Dinheiro", "Crédito", "Débito", "TED", "Boleto"];
const STATUS_FILTERS = ["Todos", "Pendente", "Parcial", "Fechada"];
const CLOSED_MESSAGE = "CONTA FECHADA — Não é possível alterar.";
const isInteractive = (event) => event.target.closest("button, a, input, select, textarea, [role=button]");

export default function Despesas({ controller }) {
  // Mantém o controlador e a rota Despesas exigidos pela auditoria estrutural.
  // A experiência financeira unificada é exibida somente na página de pagamentos.
  if (controller.page === "payments") return <ContasAPagar controller={controller} />;
  return <DespesasEManutencao controller={controller} />;
}

function DespesasEManutencao({ controller }) {
  const {
    data, readOnly, loading, saving, form, setForm, editingId, startCreate, startEdit, saveExpense,
    showError, toolbar, filteredExpenses, dateLabel, money, RecordForm, Field, remove, payment, setPayment,
    allExpenses, commit, setError, categories, today,
  } = controller;
  const [paymentDraft, setPaymentDraft] = useState({ amount: "", date: "", method: "PIX", notes: "" });
  const [statusFilter, setStatusFilter] = useState("Todos");
  const fmt = { money, dateLabel };

  // Abre o registro de pagamento já com o saldo da parcela preenchido.
  const openPayment = (expense, index) => {
    const installment = expense.installments[index];
    setPayment({ kind: "expense", expense, index, installment });
    setPaymentDraft({ amount: String(installmentOpen(installment)), date: today(), method: "PIX", notes: "" });
  };
  const savePayment = (expense, index, entry) => commit({
    ...data,
    expenses: allExpenses.map((item) => item.id === expense.id ? registerInstallmentPayment(expense, index, entry) : item),
  });

  const rows = filteredExpenses.filter((expense) => statusFilter === "Todos" || statusFilter === expenseStatus(expense));
  const editingExpense = editingId ? allExpenses.find((item) => item.id === editingId) : null;
  const formTitle = editingId ? "Editar despesa" : "Adicionar despesa";

  return <section className="panel rr-accounts">
    <div className="panel-heading">
      <div><h3>DESPESAS E MANUTENÇÃO</h3><p>Cadastre despesas e registre pagamentos por parcela.</p></div>
      {!readOnly && <AddRecordButton disabled={saving || loading} onClick={() => startCreate("expense")} title="Adicionar despesa" />}
    </div>
    {showError}

    {!readOnly && form && <FormDialog label={formTitle} onClose={() => setForm(null)}>
      <RecordForm title={formTitle} value={form} setValue={setForm} saving={saving} onCancel={() => setForm(null)} onSubmit={saveExpense}
        fields={expenseFields(categories, data.trucks)} />
      {editingExpense && <ExpenseLedger
        expense={editingExpense} fmt={fmt} Field={Field} saving={saving}
        payment={payment} draft={paymentDraft} setDraft={setPaymentDraft}
        onStartPayment={() => {
          const index = firstOpenInstallmentIndex(editingExpense);
          if (index >= 0) openPayment(editingExpense, index);
        }}
        onSave={() => {
          const amount = Number(paymentDraft.amount);
          const installment = editingExpense.installments[payment.index];
          if (!Number.isFinite(amount) || amount <= 0 || amount > installmentOpen(installment) || !paymentDraft.date) {
            setError("Confira o valor e a data da baixa.");
            return;
          }
          savePayment(editingExpense, payment.index, { date: paymentDraft.date, amount, method: paymentDraft.method });
          setPayment(null);
        }}
      />}
    </FormDialog>}

    {toolbar}
    <div className="rr-account-filter-bar">
      <label>Situação <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
        {STATUS_FILTERS.map((value) => <option key={value}>{value}</option>)}
      </select></label>
    </div>

    <div className="table-scroll"><table>
      <thead><tr>
        <th>Descrição</th><th>Categoria</th><th>Caminhão</th><th>Total</th><th>Pago</th><th>Em aberto</th><th>Situação</th>
        {!readOnly && <th>Ações</th>}
      </tr></thead>
      <tbody>{rows.map((expense) => {
        const open = expenseOpen(expense);
        const closed = open <= 0;
        const status = expenseListStatus(expense);
        const nextInstallment = firstOpenInstallmentIndex(expense);
        return <tr key={expense.id} className={!readOnly ? "editable-row" : undefined}
          title={!readOnly ? "Clique para editar este lançamento" : undefined}
          onClick={!readOnly ? (event) => {
            if (isInteractive(event)) return;
            if (closed) { window.alert(CLOSED_MESSAGE); return; }
            startEdit("expense", expense);
          } : undefined}>
          <td>{expense.description}</td>
          <td>{expense.category}</td>
          <td>{expense.truck || "—"}</td>
          <td>{money(expense.value)}</td>
          <td>{money(expensePaid(expense))}</td>
          <td className="balance-negative">{money(open)}</td>
          <td className={`rr-account-status ${statusClass(status)}`}>{status}</td>
          {!readOnly && <td><AccountActions
            onEdit={closed ? null : () => startEdit("expense", expense)}
            onDelete={closed || hasExpensePayments(expense) ? null : () => remove("expenses", expense)}
            onPayment={nextInstallment < 0 ? null : () => openPayment(expense, nextInstallment)}
            paymentLabel="Registrar pagamento parcial ou total"
            disabled={saving}
          /></td>}
        </tr>;
      })}</tbody>
    </table></div>

    {rows.map((expense) => <InstallmentDetails key={expense.id} expense={expense} fmt={fmt} readOnly={readOnly}
      onPay={(index) => {
        if (installmentOpen(expense.installments[index]) <= 0) { window.alert(CLOSED_MESSAGE); return; }
        openPayment(expense, index);
      }} />)}

    {!readOnly && !form && payment?.kind === "expense" && <PaymentDialog
      payment={payment} draft={paymentDraft} setDraft={setPaymentDraft} Field={Field} saving={saving}
      onCancel={() => setPayment(null)}
      onSave={() => {
        const amount = Number(paymentDraft.amount);
        if (!Number.isFinite(amount) || amount <= 0) { setError("Informe um valor maior que zero."); return; }
        if (!paymentDraft.date) { setError("Informe a data do pagamento."); return; }
        // Relê a despesa: outra baixa pode ter sido salva enquanto o diálogo estava aberto.
        const fresh = allExpenses.find((item) => item.id === payment.expense.id);
        const installment = fresh?.installments?.[payment.index];
        if (!fresh || !installment) { setError("Conta ou parcela não encontrada. Atualize a tela."); return; }
        if (amount > installmentOpen(installment)) { setError("O valor pago não pode ultrapassar o saldo da parcela."); return; }
        savePayment(fresh, payment.index, { date: paymentDraft.date, amount, method: paymentDraft.method, notes: paymentDraft.notes.trim() });
      }}
    />}
  </section>;
}

const expenseFields = (categories, trucks = []) => [
  { key: "created", label: "Data do lançamento", type: "date", required: true },
  { key: "description", label: "Descrição", required: true },
  { key: "category", label: "Categoria", options: categories },
  { key: "truck", label: "Caminhão", options: [{ value: "", label: "Não vinculado" }, ...trucks.map((truck) => ({ value: truck.name, label: truck.name }))] },
  { key: "value", label: "Valor total (R$)", type: "number", min: "0.01", step: "0.01", required: true },
  { key: "due", label: "Vencimento da primeira parcela", type: "date", required: true },
  { key: "installmentsCount", label: "Quantidade de parcelas", type: "number", min: "1", step: "1", required: true },
  { key: "notes", label: "Observações" },
];

/** Movimentações da despesa aberta no formulário, com baixa rápida. */
function ExpenseLedger({ expense, fmt, Field, saving, payment, draft, setDraft, onStartPayment, onSave }) {
  const paid = expensePaid(expense);
  const balance = expenseOpen(expense);
  const set = (key) => (value) => setDraft((old) => ({ ...old, [key]: value }));
  return <section className="rr-account-ledger">
    <h4>Movimentações desta conta</h4>
    <div className="rr-account-summary">
      <span>Total: {fmt.money(expense.value)}</span>
      <span>Pago: {fmt.money(paid)}</span>
      <span>Saldo: {fmt.money(balance)}</span>
      <span>Situação: {balance <= 0 ? "Paga" : paid > 0 ? "Parcial" : "Pendente"}</span>
    </div>
    {(expense.installments || []).flatMap((item, index) => (item.payments || []).map((entry, entryIndex) =>
      <p key={entry.id || `${index}-${entryIndex}`}>
        {fmt.dateLabel(entry.date)} · {entry.method || "Não informado"} · {fmt.money(entry.amount)} · Parcela {index + 1}
      </p>))}
    {balance > 0 && <div className="editor-actions">
      <button type="button" className="secondary-button" onClick={onStartPayment}>Registrar nova baixa</button>
    </div>}
    {payment?.kind === "expense" && payment.expense.id === expense.id && <div className="rr-account-ledger">
      <h4>Registrar baixa da parcela {payment.index + 1}</h4>
      <div className="editor-grid">
        <Field label="Valor (R$)" type="number" min="0.01" step="0.01" value={draft.amount} onChange={set("amount")} required />
        <Field label="Data" type="date" value={draft.date} onChange={set("date")} required />
        <Field label="Meio" value={draft.method} onChange={set("method")} options={PAYMENT_OPTIONS} />
      </div>
      <button type="button" className="primary-button" disabled={saving} onClick={onSave}>Salvar baixa</button>
    </div>}
  </section>;
}

/** Parcelas de uma despesa, com histórico de pagamentos. */
function InstallmentDetails({ expense, fmt, readOnly, onPay }) {
  const installments = expense.installments || [];
  return <details className="installment-details">
    <summary>{expense.description} — {expense.installments?.length || 0} parcela(s)</summary>
    <div className="table-scroll"><table>
      <thead><tr><th>Parcela</th><th>Vencimento</th><th>Valor</th><th>Pago</th><th>Situação</th>{!readOnly && <th>Ação</th>}</tr></thead>
      <tbody>{installments.map((installment, index) => {
        const status = installmentStatus(installment);
        const settled = status === "Paga";
        return <tr key={index}>
          <td>{index + 1}/{installments.length}</td>
          <td>{fmt.dateLabel(installment.due)}</td>
          <td>{fmt.money(installment.value)}</td>
          <td>
            {fmt.money(installment.paid)}
            {(installment.payments || []).length > 0 && <details className="rr-payment-history">
              <summary>Histórico ({installment.payments.length})</summary>
              {installment.payments.map((entry, entryIndex) => <div key={entry.id || entryIndex}>
                {fmt.dateLabel(entry.date)} · {entry.method || "Não informado"} · {fmt.money(entry.amount)}
              </div>)}
            </details>}
          </td>
          <td className={`rr-account-status ${statusClass(status)}`}>{status}</td>
          {!readOnly && <td>
            <button className="secondary-button rr-installment-action" type="button" title="Registrar pagamento nesta parcela"
              aria-label="Registrar pagamento nesta parcela" disabled={settled} onClick={() => onPay(index)}>＋</button>
          </td>}
        </tr>;
      })}</tbody>
    </table></div>
  </details>;
}

/** Diálogo de pagamento aberto pelo botão ＋ da lista ou da parcela. */
function PaymentDialog({ payment, draft, setDraft, Field, saving, onCancel, onSave }) {
  const set = (key) => (value) => setDraft((old) => ({ ...old, [key]: value }));
  const amount = Number(draft.amount);
  return <FormDialog label="Registrar pagamento" onClose={onCancel}>
    <div className="record-editor">
      <h3>Registrar pagamento</h3>
      <p>{payment.expense.description} — parcela {payment.index + 1}</p>
      <div className="editor-grid">
        <Field label="Valor pago (R$)" type="number" min="0.01" step="0.01" value={draft.amount} onChange={set("amount")} required />
        <Field label="Data do pagamento" type="date" value={draft.date} onChange={set("date")} required />
        <Field label="Forma de pagamento" value={draft.method} onChange={set("method")} options={PAYMENT_OPTIONS} />
      </div>
      <label className="editor-field">Observações da baixa (Opcional)
        <textarea rows={3} value={draft.notes} onChange={(event) => set("notes")(event.target.value)} />
      </label>
      <button className="primary-button" disabled={saving || !draft.date || !Number.isFinite(amount) || amount <= 0} onClick={onSave}>Salvar pagamento</button>
      <button className="secondary-button" onClick={onCancel}>Cancelar</button>
    </div>
  </FormDialog>;
}
