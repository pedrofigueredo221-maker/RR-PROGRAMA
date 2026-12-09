import { createPortal } from "react-dom";
import { useLayoutEffect, useRef } from "react";
import MunicipalityField from "../components/MunicipalityField.jsx";
import { freightCommission, freightCost, freightProfit } from "../domain/freightCalculations.js";
import { stageDieselPrice, suggestedKmStart, updateStageField } from "../domain/freightStages.js";
import { money } from "../lib/formatters.js";
import { freightMinimumMissing, freightSaveMode } from "../domain/freightValidation.js";
import "../styles/freight-stages.css";
import "../styles/freight-fit-screen.css";

const n = (v) => Math.max(0, Number(v) || 0);
const stages = [
  { key: "emptyTrip", title: "Viagem Vazia" },
  { key: "loadedTrip", title: "Viagem Carregada" },
];
function inputField(
  label,
  value,
  change,
  { type = "text", required = false, marked = required, minimum = false, readOnly = false, options, placeholder } = {},
) {
  // `required` pinta de vermelho enquanto vazio; `minimum` (mínimo do frete inacabado) pinta de amarelo;
  // `marked` mostra o asterisco no título.
  const empty = String(value ?? "").trim() === "";
  const emptyClass = empty && minimum ? "freight-minimum-empty" : empty && required ? "freight-required-empty" : "";
  return (
    <label className={`editor-field ${emptyClass}`}>
      <span>
        {label}
        {marked ? " *" : ""}
      </span>
      {options ? (
        <select value={value ?? ""} onChange={(e) => change(e.target.value)} required={required}>
          <option value="">Selecione</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          value={value ?? ""}
          onChange={(e) => change(e.target.value)}
          placeholder={placeholder}
          required={required}
          readOnly={readOnly}
          min={type === "number" ? "0" : undefined}
          step={type === "number" ? "any" : undefined}
          onWheel={type === "number" ? (e) => e.currentTarget.blur() : undefined}
        />
      )}
    </label>
  );
}
function Stage({ stage, title, update, loaded = false, suggestedKm = "" }) {
  const km =
    stage.kmStart !== "" && stage.kmEnd !== "" && n(stage.kmEnd) >= n(stage.kmStart)
      ? n(stage.kmEnd) - n(stage.kmStart)
      : null;
  const average = km !== null && n(stage.liters) > 0 ? km / n(stage.liters) : null;
  const dieselPrice = stageDieselPrice(stage);
  const kmSuggested = !loaded && suggestedKm !== "" && String(stage.kmStart ?? "") === suggestedKm;
  const patch = (key) => (next) => update(key, next);
  return (
    <section className="freight-stage">
      <h4>{title}</h4>
      <div className="freight-stage-grid">
        {inputField("Data", stage.date, patch("date"), { type: "date", required: true, minimum: !loaded })}
        <MunicipalityField
          label="Origem"
          value={stage.origin}
          onChange={loaded ? () => {} : patch("origin")}
          required
          minimum={!loaded}
          placeholder="Cidade - UF"
        />
        <MunicipalityField
          label="Destino"
          value={stage.destination}
          onChange={patch("destination")}
          required
          placeholder="Cidade - UF"
        />
        {inputField(kmSuggested ? "KM inicial (sugerido)" : "KM inicial", stage.kmStart, patch("kmStart"), {
          type: "number",
          required: true,
          readOnly: loaded,
        })}
        {inputField("KM final", stage.kmEnd, patch("kmEnd"), { type: "number", required: true })}
        {inputField("KM rodado", km === null ? "" : String(km), () => {}, { readOnly: true })}
        {inputField("Diesel (litros)", stage.liters, patch("liters"), { type: "number", required: true })}
        {inputField("Valor do litro (R$)", dieselPrice, patch("dieselPrice"), { type: "number", required: true })}
        {inputField("Valor abastecido (R$)", stage.fuelTotal === "" || stage.fuelTotal == null ? "" : n(stage.fuelTotal).toFixed(2), () => {}, {
          readOnly: true,
        })}
        {inputField("Média (km/L)", average === null ? "" : average.toFixed(2), () => {}, { readOnly: true })}
        {inputField("Pedágio (R$)", stage.toll, patch("toll"), { type: "number", required: true })}
        {inputField(
          title === "Viagem Carregada" ? "Custo Viagem Carregada" : "Custo Viagem Vazia",
          stage.fuelTotal === "" || stage.toll === "" ? "" : (n(stage.fuelTotal) + n(stage.toll)).toFixed(2),
          () => {},
          { readOnly: true },
        )}
      </div>
      {stage.kmStart !== "" && stage.kmEnd !== "" && n(stage.kmEnd) < n(stage.kmStart) && (
        <p className="freight-stage-error">O KM final não pode ser menor que o inicial.</p>
      )}
    </section>
  );
}
function validCostInputs(value) {
  return (
    ["emptyTrip", "loadedTrip"].every((key) => value[key] && value[key].fuelTotal !== "" && value[key].toll !== "") &&
    value.value !== "" &&
    value.commissionType !== "" &&
    value.commission !== ""
  );
}
export default function FreightStagesForm({
  value,
  setValue,
  onSubmit,
  onCancel,
  onDelete,
  saving,
  employees = [],
  trucks = [],
  editing = false,
  freights = [],
}) {
  const formRef = useRef(null);
  const summaryRef = useRef(null);
  useLayoutEffect(() => {
    const modal = formRef.current?.closest(".form-dialog");
    const summary = summaryRef.current;
    if (!modal || !summary) return undefined;
    const alignSummary = () => {
      summary.style.setProperty("top", `${Math.max(0, modal.getBoundingClientRect().top)}px`, "important");
    };
    alignSummary();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(alignSummary) : null;
    observer?.observe(modal);
    window.addEventListener("resize", alignSummary);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", alignSummary);
    };
  }, []);
  const patch = (key, next) => setValue((current) => ({ ...current, [key]: next }));
  // KM inicial da viagem vazia = último KM final do caminhão (o usuário pode alterar).
  // Só preenche quando o campo está vazio ou ainda tem a sugestão do caminhão anterior.
  const kmSuggestion = (truckName, current) =>
    suggestedKmStart(trucks.find((item) => item.name === truckName), freights, current.id);
  const withSuggestedKm = (current, truckName) => {
    const updated = { ...current, truck: truckName };
    const kmStart = String(current.emptyTrip?.kmStart ?? "");
    const previous = kmSuggestion(current.truck, current);
    if (kmStart !== "" && kmStart !== previous) return updated;
    const next = kmSuggestion(truckName, current);
    if (next === kmStart) return updated;
    return { ...updated, emptyTrip: { ...(current.emptyTrip || {}), kmStart: next } };
  };
  const selectTruck = (truckName) => setValue((current) => withSuggestedKm(current, truckName));
  const selectDriver = (driverName) => {
    const employee = employees.find((item) => item.name === driverName && item.role === "Motorista");
    const linkedTruck = employee
      ? trucks.find((truck) => truck.driverId === employee.id && truck.active !== false)
      : null;
    setValue((current) => ({
      ...withSuggestedKm(current, linkedTruck?.name || ""),
      driver: driverName,
      commissionType:
        employee?.commissionType === "percent" || employee?.commissionType === "fixed" ? employee.commissionType : "",
      commission:
        employee?.commissionValue === "" || employee?.commissionValue == null ? "" : String(employee.commissionValue),
      deductToll: employee?.deductToll === true,
    }));
  };
  const updateStage = (key) => (field, next) =>
    setValue((current) => {
      const updated = { ...current, [key]: updateStageField(current[key], field, next) };
      if (key === "emptyTrip" && field === "destination") {
        updated.loadedTrip = { ...current.loadedTrip, origin: next };
      }
      if (key === "emptyTrip" && field === "kmEnd") {
        updated.loadedTrip = { ...current.loadedTrip, kmStart: next };
      }
      return updated;
    });
  const truck = trucks.find((item) => item.name === value.truck);
  const totalFuel = stages.reduce((sum, item) => sum + n(value[item.key]?.fuelTotal), 0);
  const totalToll = stages.reduce((sum, item) => sum + n(value[item.key]?.toll), 0);
  // Em fretes antigos, as etapas podem estar vazias apesar de os custos totais já estarem salvos:
  // enquanto nenhuma etapa tiver o valor, vale o total persistido.
  // Assim que qualquer etapa tiver o valor digitado, ele já entra no cálculo (comissão instantânea).
  const stagesHave = (field) => stages.some(({ key }) => String(value[key]?.[field] ?? "").trim() !== "");
  const calculation = {
    ...value,
    fuelActual: stagesHave("fuelTotal") ? totalFuel : n(value.fuelActual),
    toll: stagesHave("toll") ? totalToll : n(value.toll),
  };
  // Comissão recalculada a cada tecla: não depende das etapas estarem completas.
  const liveCommission = freightCommission(calculation);
  const costStage = (key) =>
    String(value[key]?.fuelTotal ?? "").trim() === "" && String(value[key]?.toll ?? "").trim() === ""
      ? null
      : n(value[key]?.fuelTotal) + n(value[key]?.toll);
  const summary = [
    ["Custo viagem vazia", costStage("emptyTrip")],
    ["Custo viagem carregada", costStage("loadedTrip")],
    ["Comissão estimada", liveCommission],
    ["Bônus", n(value.bonus)],
    ["Total motorista", liveCommission + n(value.bonus)],
    ["Custo total da viagem", freightCost(calculation)],
    ["Lucro estimado", freightProfit(calculation)],
  ];
  const drivers = employees
    .filter((e) => e.role === "Motorista" && e.active !== false)
    .map((e) => ({ value: e.name, label: e.name }));
  const truckOptions = trucks.filter((t) => t.active !== false).map((t) => ({ value: t.name, label: t.name }));
  const matchingStageKm = String(value.loadedTrip?.kmStart ?? "") === String(value.emptyTrip?.kmEnd ?? "");
  const matchingStageCity =
    String(value.loadedTrip?.origin ?? "").trim() === String(value.emptyTrip?.destination ?? "").trim();
  const validDates = !value.emptyTrip?.date || !value.loadedTrip?.date || value.loadedTrip.date >= value.emptyTrip.date;
  // complete = salva normal; incomplete = salva como INACABADO (botão amarelo); blocked = não salva.
  const saveMode = freightSaveMode(value);
  const canSave = saveMode !== "blocked" && validDates && matchingStageKm && matchingStageCity;
  const minimumMissing = freightMinimumMissing(value);
  const financialSummary = (className) => (
    <section className={`freight-stage-summary ${className}`}>
      <h4>RESUMO FINANCEIRO</h4>
      <div className="freight-stage-summary-grid">
        <div>
          <span>Valor do frete</span>
          <strong>{money(n(value.value))}</strong>
        </div>
        {summary.map(([label, amount]) => (
          <div key={label}>
            <span>{label}</span>
            <strong
              className={
                label === "Custo total da viagem"
                  ? "freight-stage-cost"
                  : label === "Lucro estimado"
                    ? "freight-stage-profit"
                    : ""
              }
            >
              {amount === null ? "—" : money(amount)}
            </strong>
          </div>
        ))}
      </div>
    </section>
  );
  return (
    <>
      <form
        ref={formRef}
        className="record-editor freight-editor freight-stages-editor"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) onSubmit();
        }}
      >
        <div className="editor-heading">
          <h3>{editing ? "EDITAR FRETE" : "ADICIONAR FRETE"}</h3>
          <button type="button" className="secondary-button" onClick={onCancel}>
            Cancelar
          </button>
        </div>
        <div className="freight-stage-top">
          {inputField("Motorista", value.driver, selectDriver, { required: true, minimum: true, options: drivers })}
          {inputField("Valor do frete (R$)", value.value, (v) => patch("value", v), { type: "number", required: true })}
          {inputField("Caminhão", value.truck, selectTruck, { required: true, minimum: true, options: truckOptions })}
          {inputField("Placa", truck?.plate || "", () => {}, { readOnly: true })}
          {inputField(
            "Custo total da viagem (R$)",
            validCostInputs(value) ? freightCost(calculation).toFixed(2) : "",
            () => {},
            { readOnly: true },
          )}
          {inputField("Descontos gerais (R$)", value.discount, (v) => patch("discount", v), { type: "number" })}
          {inputField("Tipo de comissão", value.commissionType, (v) => patch("commissionType", v), {
            required: true,
            options: [
              { value: "percent", label: "Percentual" },
              { value: "fixed", label: "Valor fixo" },
            ],
          })}
          <div className="freight-stage-commission-toll">
            {inputField("Comissão", value.commission, (v) => patch("commission", v), {
              type: "number",
              required: true,
              minimum: true,
            })}
            <label className="editor-field freight-stage-checkbox freight-stage-toll-inline">
              <span>
                Descontar
                <br />
                Pedágio
              </span>
              <input
                type="checkbox"
                checked={Boolean(value.deductToll)}
                onChange={(e) => patch("deductToll", e.target.checked)}
              />
            </label>
          </div>
          {inputField(
            "Valor da comissão (R$)",
            money(liveCommission),
            () => {},
            { readOnly: true },
          )}
          {inputField("Bônus (R$)", value.bonus, (v) => patch("bonus", v), { type: "number" })}
          {inputField("Outros custos (R$)", value.otherCosts, (v) => patch("otherCosts", v), { type: "number" })}
        </div>
        <div className="freight-stages-pair">
          {stages.map(({ key, title }) => (
            <Stage
              key={key}
              title={title}
              stage={value[key] || {}}
              update={updateStage(key)}
              loaded={key === "loadedTrip"}
              suggestedKm={key === "emptyTrip" ? kmSuggestion(value.truck, value) : ""}
            />
          ))}
        </div>
        {!matchingStageCity && (
          <p className="freight-stage-error">A origem da viagem carregada deve ser igual ao destino da viagem vazia.</p>
        )}
        {!matchingStageKm && (
          <p className="freight-stage-error">
            O KM inicial da viagem carregada deve ser igual ao KM final da viagem vazia.
          </p>
        )}
        {!validDates && (
          <p className="freight-stage-error">
            A data da viagem carregada não pode ser anterior à data da viagem vazia.
          </p>
        )}
        {financialSummary("freight-stage-summary-inline")}
        <div className="editor-actions">
          {saveMode === "incomplete" && canSave && (
            <p className="freight-save-hint freight-save-hint-incomplete">
              Faltam dados: o frete será salvo como <strong>INACABADO</strong>.
            </p>
          )}
          {minimumMissing.length > 0 && (
            <p className="freight-save-hint">Para salvar, preencha: {minimumMissing.join(", ")}.</p>
          )}
          {editing && onDelete && (
            <button type="button" className="danger-button freight-delete-button" disabled={saving} onClick={onDelete}>
              Excluir frete
            </button>
          )}
          <button
            type="submit"
            className={`primary-button${saveMode === "incomplete" ? " freight-save-incomplete" : ""}`}
            disabled={saving || !canSave}
            title={saveMode === "incomplete" ? "Salvar como inacabado: os campos em vermelho ainda faltam" : undefined}
          >
            {saving ? "Salvando…" : "Salvar frete"}
          </button>
        </div>
      </form>
      {createPortal(
        <aside
          ref={summaryRef}
          className="freight-detached-summary freight-stages-editor"
          aria-label="Resumo financeiro do frete"
        >
          {financialSummary("freight-stage-summary-detached")}
        </aside>,
        document.body,
      )}
    </>
  );
}
