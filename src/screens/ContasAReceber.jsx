import { useEffect, useRef, useState } from "react";
import { matchesRecordSearch } from "../lib/recordSearch.js";
import { withDueCreditReceipts } from "../domain/creditInstallments.js";
import { freightReceivableBalance, freightReceivableStatus } from "../domain/freightReceivables.js";
import {
  applyFreightAccountEdit,
  freightFilterStatus,
  manualFilterStatus,
  manualReceivableBalance,
  manualReceivableStatus,
  syncDueCreditReceipts,
} from "../domain/receivableAccounts.js";
import "../styles/accounts-standard.css";
import AccountActions from "../components/AccountActions.jsx";
import AddRecordButton from "../components/AddRecordButton.jsx";
import ReceivableAccountDialog from "../components/ReceivableAccountDialog.jsx";

const STATUS_FILTERS = ["Todos", "Pendente", "Parcial", "Fechada"];
const ORIGIN_FILTERS = ["Todas", "Fretes", "Manuais"];
const CLOSED_MESSAGE = "CONTA FECHADA — Não é possível alterar.";
const isInteractive = (event) => event.target.closest("button, a, input, select, textarea, [role=button]");
const statusClass = (status) => `rr-account-status rr-account-status-${status.toLocaleLowerCase("pt-BR")}`;
const newId = () => globalThis.crypto?.randomUUID?.() || String(Date.now());

export default function ContasAReceber({ controller }) {
  const { data, readOnly, saving, showError, toolbar, filteredFreights, dateLabel, money, allFreights, number, commit, remove } = controller;
  // undefined = fechado; null = nova conta; objeto = conta em edição.
  const [manualEditor, setManualEditor] = useState(undefined);
  const [freightEditor, setFreightEditor] = useState(null);
  const [statusFilter, setStatusFilter] = useState("Todos");
  const [originFilter, setOriginFilter] = useState("Todas");
  const fmt = { money, dateLabel };
  const matchesStatus = (status) => statusFilter === "Todos" || statusFilter === status;

  // Parcelas de cartão vencidas entram como recebidas automaticamente.
  const autoCreditSync = useRef(false);
  useEffect(() => {
    if (readOnly || saving || autoCreditSync.current) return;
    const changes = syncDueCreditReceipts(data, new Date().toLocaleDateString("en-CA"), number);
    if (!changes) return;
    autoCreditSync.current = true;
    Promise.resolve(commit({ ...data, ...changes }))
      .catch((error) => console.error("Falha ao sincronizar parcelas vencidas:", error))
      .finally(() => { autoCreditSync.current = false; });
  }, [data, readOnly, saving, commit, number]);

  // Frete inacabado ainda sem valor não é conta a receber: aparece quando o valor for informado.
  const freightRows = (originFilter === "Manuais" ? [] : filteredFreights)
    .filter((freight) => !(freight.incomplete && (freight.blankFields || []).includes("value")))
    .filter((freight) => matchesStatus(freightFilterStatus(freight, number)));
  // Observação: o controlador não envia startDate/endDate, então as contas
  // manuais não são filtradas pelo período (comportamento atual preservado).
  const manualRows = (data.receivables || [])
    .map((item) => withDueCreditReceipts(item))
    .filter((item) => matchesRecordSearch(item, controller.query, ["title", "description", "id"])
      && (!controller.startDate || item.created >= controller.startDate)
      && (!controller.endDate || item.created <= controller.endDate))
    .filter((item) => matchesStatus(manualFilterStatus(item, number)));

  return <section className="panel rr-accounts">
    <div className="panel-heading">
      <div>
        <h3>CONTROLE DE RECEBIMENTOS</h3>
        <p>Cada frete gera um recebível vinculado ao mesmo registro. O status é atualizado conforme os pagamentos.</p>
      </div>
      {!readOnly && <AddRecordButton disabled={saving} onClick={() => setManualEditor(null)} title="Adicionar conta a receber" />}
    </div>

    {!readOnly && manualEditor !== undefined && <ReceivableAccountDialog
      key={manualEditor?.id || "new"} account={manualEditor} saving={saving} money={money} dateLabel={dateLabel}
      onCancel={() => setManualEditor(undefined)}
      onSave={async (record) => {
        const id = manualEditor?.id || newId();
        const next = { ...record, id };
        await commit({
          ...data,
          receivables: manualEditor
            ? (data.receivables || []).map((item) => item.id === id ? next : item)
            : [...(data.receivables || []), next],
        });
        setManualEditor(undefined);
      }}
    />}
    {!readOnly && freightEditor && <ReceivableAccountDialog
      key={freightEditor.id} account={freightEditor} freightLinked saving={saving} money={money} dateLabel={dateLabel}
      onCancel={() => setFreightEditor(null)}
      onSave={async (record) => {
        await commit({ ...data, freights: applyFreightAccountEdit(allFreights, freightEditor.id, record, number) });
        setFreightEditor(null);
      }}
    />}

    {showError}
    {toolbar}
    <div className="rr-account-filter-bar">
      <label>Situação <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
        {STATUS_FILTERS.map((value) => <option key={value}>{value}</option>)}
      </select></label>
      <label>Origem <select value={originFilter} onChange={(event) => setOriginFilter(event.target.value)}>
        {ORIGIN_FILTERS.map((value) => <option key={value}>{value}</option>)}
      </select></label>
    </div>

    <FreightReceivablesTable rows={freightRows} fmt={fmt} number={number} readOnly={readOnly} saving={saving} onOpen={setFreightEditor} />
    {originFilter !== "Fretes" && <>
      <h4 className="rr-manual-receivables-heading">CONTAS A RECEBER MANUAIS</h4>
      <ManualReceivablesTable rows={manualRows} fmt={fmt} number={number} readOnly={readOnly} saving={saving}
        onOpen={setManualEditor} onRemove={(item) => remove("receivables", item)} />
    </>}
    {filteredFreights.length === 0 && <div className="empty-state">Nenhuma conta a receber encontrada para os filtros selecionados.</div>}
  </section>;
}

/** Recebíveis gerados pelos fretes (só a parte financeira é editável aqui). */
function FreightReceivablesTable({ rows, fmt, number, readOnly, saving, onOpen }) {
  return <div className="table-scroll"><table>
    <thead><tr>
      <th>Data</th><th>Cliente</th><th>Rota</th><th>Valor do frete</th><th>Recebido</th><th>Saldo em aberto</th><th>Situação</th>
      {!readOnly && <th>Ação</th>}
    </tr></thead>
    <tbody>{rows.map((freight) => {
      const balance = freightReceivableBalance(freight, number);
      const status = freightReceivableStatus(freight, number);
      const open = balance > 0 ? () => onOpen(freight) : null;
      return <tr key={freight.id} className={!readOnly ? "editable-row" : undefined}
        title={!readOnly ? "Clique para editar apenas os dados financeiros desta conta" : undefined}
        onClick={!readOnly ? (event) => {
          if (isInteractive(event)) return;
          if (!open) { window.alert(CLOSED_MESSAGE); return; }
          open();
        } : undefined}>
        <td>{fmt.dateLabel(freight.date)}</td>
        <td>{freight.customer || "—"}</td>
        <td>{[freight.origin, freight.destination].filter(Boolean).join(" → ") || "—"}</td>
        <td className="numeric">{fmt.money(freight.value)}</td>
        <td className="numeric">{fmt.money(freight.received)}</td>
        <td className="numeric">{fmt.money(balance)}</td>
        <td className={statusClass(status)}>{status}</td>
        {!readOnly && <td><AccountActions onDelete={null} onEdit={open} onPayment={open}
          paymentLabel="Registrar recebimento parcial ou total" disabled={saving} /></td>}
      </tr>;
    })}</tbody>
  </table></div>;
}

/** Contas a receber lançadas à mão (fora dos fretes). */
function ManualReceivablesTable({ rows, fmt, number, readOnly, saving, onOpen, onRemove }) {
  return <div className="table-scroll"><table>
    <thead><tr>
      <th>Data</th><th>Título</th><th>Vencimento</th><th>Valor</th><th>Recebido</th><th>Saldo em aberto</th><th>Situação</th>
      {!readOnly && <th>Ações</th>}
    </tr></thead>
    <tbody>{rows.map((item) => {
      const balance = manualReceivableBalance(item, number);
      const status = manualReceivableStatus(item, number);
      const closed = balance <= 0;
      const hasReceipts = number(item.received) > 0 || (item.receipts || []).length > 0;
      return <tr key={item.id} onClick={closed ? () => window.alert(CLOSED_MESSAGE) : undefined}>
        <td>{fmt.dateLabel(item.created)}</td>
        <td>{item.title || item.description}</td>
        <td>{fmt.dateLabel(item.due)}</td>
        <td>{fmt.money(number(item.value) + number(item.interest))}</td>
        <td>
          {fmt.money(item.received)}
          {(item.receipts || []).length > 0 && <details className="rr-payment-history">
            <summary>Histórico ({item.receipts.length})</summary>
            {item.receipts.map((receipt, index) => <div key={receipt.id || index}>
              {fmt.dateLabel(receipt.date)} · {receipt.method || "Não informado"} ·{" "}{fmt.money(receipt.amount)}
            </div>)}
          </details>}
        </td>
        <td>{fmt.money(balance)}</td>
        <td className={statusClass(status)}>{status}</td>
        {!readOnly && <td><AccountActions
          onEdit={closed ? null : () => onOpen(item)}
          onPayment={closed ? null : () => onOpen(item)}
          onDelete={closed || hasReceipts ? null : () => onRemove(item)}
          paymentLabel="Registrar recebimento"
          disabled={saving}
        /></td>}
      </tr>;
    })}</tbody>
  </table></div>;
}
