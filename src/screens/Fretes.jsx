import FreightForm from "./FreightForm.jsx";
import { FREIGHT_LABELS } from "../lib/freightLabels.js";
import AddRecordButton from "../components/AddRecordButton.jsx";
import RouteDisplay from "../components/RouteDisplay.jsx";
import "../styles/freight-table-standard.css";
import "../styles/freight-payment-status.css";
import FormDialog from "../components/FormDialog.jsx";
import { freightCommission, freightCost, freightProfit } from "../domain/freightCalculations.js";

// Tabela VIAGENS no mesmo formato de ÚLTIMAS VIAGENS (Balanço Geral):
// sem colunas de pagamento e ações. Editar e excluir ficam dentro do frete.
export default function Fretes({ controller }) {
  const { data, readOnly, loading, saving, form, setForm, editingId, startCreate, startEdit, saveFreight, showError, toolbar, filteredFreights, dateLabel, money, remove, allFreights } = controller;
  const editingFreight = editingId ? allFreights.find((item) => item.id === editingId) : null;
  return <section className="panel rr-freights-panel">
    <div className="panel-heading"><div><h3>VIAGENS</h3><p>Cadastre viagens e acompanhe custos, comissão e lucro.</p></div>{!readOnly && <AddRecordButton disabled={loading || saving} onClick={() => startCreate("freight")} title="Adicionar frete" />}</div>
    {showError}
    {!readOnly && form && <FormDialog label={editingId ? "Editar frete" : "Adicionar frete"} onClose={() => setForm(null)}>{showError}<FreightForm value={form} setValue={setForm} saving={saving} onCancel={() => setForm(null)} onSubmit={saveFreight} onDelete={editingFreight ? () => remove("freights", editingFreight) : undefined} employees={data.employees || []} trucks={data.trucks || []} freights={allFreights} editing={Boolean(editingId)} /></FormDialog>}
    {toolbar}
    <p className="freight-search-count" role="status">{filteredFreights.length} {filteredFreights.length === 1 ? "viagem encontrada" : "viagens encontradas"} nos filtros selecionados.</p>
    <div className="table-scroll"><table className="rr-freight-table rr-balance-freight-table"><thead><tr><th>{FREIGHT_LABELS.date}</th><th>{FREIGHT_LABELS.driver}</th><th>{FREIGHT_LABELS.route}</th><th>{FREIGHT_LABELS.value}</th><th>{FREIGHT_LABELS.totalCost}</th><th>{FREIGHT_LABELS.commission}</th><th>{FREIGHT_LABELS.profit}</th></tr></thead><tbody>
      {filteredFreights.map((freight) => <tr key={freight.id} className={[!readOnly ? "editable-row balance-data-row" : "", freight.incomplete ? "freight-row-incomplete" : ""].join(" ").trim() || undefined} title={!readOnly ? "Clique para abrir o frete" : undefined} onClick={!readOnly ? () => startEdit("freight", freight) : undefined}>
        <td className="freight-date-cell">{dateLabel(freight.date)}{freight.incomplete && <span className="freight-incomplete-badge" title="Abra o frete para completar os dados que faltam">Inacabado</span>}</td><td>{freight.driver || "—"}</td><td><RouteDisplay origin={freight.origin} destination={freight.destination} /></td>
        <td className="numeric">{money(freight.value)}</td><td className="numeric">{money(freightCost(freight))}</td><td className="numeric">{money(freightCommission(freight))}</td><td className="numeric">{money(freightProfit(freight))}</td>
      </tr>)}
    </tbody></table></div>
    {filteredFreights.length === 0 && <div className="empty-state">Nenhum frete encontrado para os filtros selecionados.</div>}
  </section>;
}
