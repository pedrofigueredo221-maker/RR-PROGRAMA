import FreightStagesForm from "./FreightStagesForm.jsx";
import MunicipalityField from "../components/MunicipalityField.jsx";
import "../styles/freight-required-fields.css";
import { freightProfit, freightCost, freightCommission, freightBase } from "../domain/freightCalculations.js";
import { money } from "../lib/formatters.js";
import { FREIGHT_LABELS } from "../lib/freightLabels.js";

const amount = (value) => Math.max(0, Number(value) || 0);

function FreightField({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  min,
  step,
  options,
  placeholder,
  readOnly = false,
  multiline = false,
  optional = false,
  className = "",
}) {
  return (
    <label
      className={`editor-field ${type === "checkbox" ? "checkbox-field" : ""} ${className} ${required && String(value ?? "").trim() === "" ? "freight-required-empty" : ""}`}
    >
      <span>
        {label}
        {required ? " *" : ""}
        {optional && <em className="freight-optional-label"> (Opcional)</em>}
      </span>
      {multiline ? (
        <textarea
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          rows={4}
        />
      ) : options ? (
        <select
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
          required={required}
          disabled={readOnly}
        >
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
      ) : type === "checkbox" ? (
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
          disabled={readOnly}
        />
      ) : (
        <input
          type={type}
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value)}
          required={required}
          min={min}
          step={step}
          placeholder={placeholder}
          readOnly={readOnly}
          onWheel={type === "number" ? (event) => event.currentTarget.blur() : undefined}
        />
      )}
    </label>
  );
}

export default function FreightForm({
  value,
  setValue,
  onSubmit,
  onCancel,
  saving,
  employees = [],
  trucks = [],
  editing = false,
}) {
  const patch = (key, next) => setValue((current) => ({ ...current, [key]: next }));
  const selectDriver = (driverName) => {
    const employee = employees.find((item) => item.name === driverName && item.role === "Motorista");
    const linkedTruck = employee
      ? trucks.find((truck) => truck.driverId === employee.id && truck.active !== false)
      : null;
    setValue((current) => ({ ...current, driver: driverName, truck: linkedTruck?.name || "" }));
  };
  if (value.emptyTrip && value.loadedTrip)
    return (
      <FreightStagesForm
        value={value}
        setValue={setValue}
        onSubmit={onSubmit}
        onCancel={onCancel}
        saving={saving}
        employees={employees}
        trucks={trucks}
        editing={editing}
      />
    );
  const estimatedFuel = amount(value.liters) * amount(value.dieselPrice);
  const fuelAverage =
    amount(value.liters) > 0 && String(value.km ?? "").trim() !== ""
      ? `${(amount(value.km) / amount(value.liters)).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km/L`
      : "—";
  const calculationInput = {
    ...value,
    value: amount(value.value),
    discount: amount(value.discount),
    toll: amount(value.toll),
    commission: amount(value.commission),
    bonus: amount(value.bonus),
    fuelActual: amount(value.fuelActual),
  };
  const summary = [
    [FREIGHT_LABELS.value, money(value.value)],
    ["Base da comissão", money(freightBase(calculationInput))],
    [FREIGHT_LABELS.commission, money(freightCommission(calculationInput))],
    ["Saldo pendente", money(Math.max(0, amount(value.value) - amount(value.received)))],
    ["Custo do combustível", money(amount(value.fuelActual))],
    [
      "Saldo atual do frete",
      money(
        value.currentBalance === "" || value.currentBalance == null
          ? Math.max(0, amount(value.value) - amount(value.advance) - amount(value.discount))
          : amount(value.currentBalance),
      ),
    ],
    [FREIGHT_LABELS.totalCost, money(freightCost(calculationInput))],
    [FREIGHT_LABELS.profit, money(freightProfit(calculationInput))],
  ];
  const fields = [
    { key: "date", label: FREIGHT_LABELS.date, type: "date", required: true },
    { key: "customer", label: "Cliente", placeholder: "Nome do cliente", optional: true },
    {
      key: "driver",
      label: FREIGHT_LABELS.driver,
      required: true,
      options: [
        { value: "", label: "Selecione o motorista" },
        ...employees
          .filter((employee) => employee.role === "Motorista" && employee.active !== false)
          .map((employee) => ({ value: employee.name, label: employee.name })),
      ],
    },
    {
      key: "truck",
      label: "Caminhão",
      required: true,
      options: [
        { value: "", label: "Selecione o caminhão" },
        ...trucks.filter((truck) => truck.active !== false).map((truck) => ({ value: truck.name, label: truck.name })),
      ],
    },
    { key: "origin", label: "Origem", required: true, placeholder: "Cidade de origem" },
    { key: "destination", label: "Destino", required: true, placeholder: "Cidade de destino" },
    { key: "value", label: `${FREIGHT_LABELS.value} (R$)`, type: "number", min: "0", step: "0.01", required: true },
    { key: "discount", label: "Descontos gerais (R$)", type: "number", min: "0", step: "0.01", optional: true },
    { key: "toll", label: "Pedágio (R$)", type: "number", min: "0", step: "0.01", required: true },
    {
      key: "commissionType",
      label: "Tipo de comissão",
      required: true,
      options: [
        { value: "", label: "Selecione o tipo de comissão" },
        { value: "percent", label: "Percentual" },
        { value: "fixed", label: "Valor fixo" },
      ],
    },
    {
      key: "commission",
      label: `${FREIGHT_LABELS.commission} (% ou R$)`,
      type: "number",
      min: "0",
      step: "0.01",
      required: true,
    },
    { key: "bonus", label: "Bônus (R$)", type: "number", min: "0", step: "0.01", optional: true },
    { key: "otherCosts", label: "Outros custos (R$)", type: "number", min: "0", step: "0.01", optional: true },
    { key: "currentBalance", label: "Saldo atual (R$)", type: "number", min: "0", step: "0.01" },
    {
      key: "received",
      label: "Valor de adiantamento (R$)",
      type: "number",
      min: "0",
      step: "0.01",
      readOnly: editing,
      required: true,
    },
    {
      key: "notes",
      label: "Observações",
      placeholder: "Informações adicionais",
      optional: true,
      multiline: true,
      className: "freight-notes-full",
    },
  ];
  return (
    <form
      className="record-editor freight-editor"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="editor-heading">
        <h3>FRETE</h3>
        <button className="secondary-button" type="button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
      <div className="editor-grid freight-fields">
        {fields.map((field) =>
          field.key === "origin" || field.key === "destination" ? (
            <MunicipalityField
              key={field.key}
              label={field.label}
              required={field.required}
              placeholder={field.placeholder}
              value={value[field.key]}
              onChange={(next) => patch(field.key, next)}
            />
          ) : (
            <FreightField
              key={field.key}
              {...field}
              value={value[field.key]}
              onChange={(next) => (field.key === "driver" ? selectDriver(next) : patch(field.key, next))}
            />
          ),
        )}
      </div>
      <p className="receipt-sync-note">
        {editing
          ? "Recebimentos do cliente são exibidos para consulta e alterados apenas pelo histórico de recebimentos, preservando registros anteriores."
          : "O valor de adiantamento recebido do cliente na criação será registrado no histórico de recebimentos."}
      </p>
      <section className="fuel-section" aria-labelledby="fuel-section-title">
        <div className="fuel-section-heading">
          <h4 id="fuel-section-title">Combustível</h4>
          <p>Estimativa automática a partir dos litros e do preço por litro.</p>
        </div>
        <div className="fuel-grid">
          <FreightField
            label="Quilometragem (km)"
            type="number"
            min="0"
            step="1"
            required
            value={value.km}
            onChange={(next) => patch("km", next)}
          />
          <FreightField label="Média (km/L)" value={fuelAverage} readOnly />
          <FreightField
            label="Litros estimados"
            type="number"
            min="0"
            step="0.01"
            required
            value={value.liters}
            onChange={(next) => patch("liters", next)}
          />
          <FreightField
            label="Preço do diesel (R$/L)"
            type="number"
            min="0"
            step="0.01"
            required
            value={value.dieselPrice}
            onChange={(next) => patch("dieselPrice", next)}
          />
          <FreightField label="Gasto estimado (R$)" value={money(estimatedFuel)} readOnly />
          <FreightField
            label="Gasto real do combustível (R$)"
            type="number"
            min="0"
            step="0.01"
            required
            value={value.fuelActual}
            onChange={(next) => patch("fuelActual", next)}
          />
        </div>
      </section>
      <div className="toll-checkbox-row">
        <FreightField
          label="Descontar o pedágio da base da comissão"
          type="checkbox"
          value={value.deductToll}
          onChange={(next) => patch("deductToll", next)}
        />
        <p>Quando marcado, o pedágio reduz a base usada para calcular a comissão</p>
      </div>
      <section className="freight-summary" aria-label="Resumo financeiro estimado">
        <div className="freight-summary-heading">
          <h4>Resumo financeiro</h4>
          <span>Valores calculados automaticamente</span>
        </div>
        <div className="freight-summary-grid">
          {summary.map(([label, total]) => (
            <div
              className={`freight-summary-item ${label === FREIGHT_LABELS.totalCost ? "freight-summary-cost" : label === FREIGHT_LABELS.profit ? "freight-summary-profit" : ""}`}
              key={label}
            >
              <span>{label}</span>
              <strong>{total}</strong>
            </div>
          ))}
        </div>
      </section>
      <p className="receipt-sync-note">
        Os custos informados neste frete já entram no lucro estimado. Não lance o mesmo gasto novamente em Despesas para
        evitar contá-lo duas vezes.
      </p>
      <div className="editor-actions">
        <button className="primary-button" type="submit" disabled={saving}>
          {saving ? "Salvando…" : "Salvar frete"}
        </button>
      </div>
    </form>
  );
}
