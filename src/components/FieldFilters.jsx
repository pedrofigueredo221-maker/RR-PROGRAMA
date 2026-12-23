import { useId } from "react";
import { activeFilters, filterOptions } from "../lib/recordFilters.js";
import "../styles/field-filters.css";

/** Linha de filtros por campo específico (data, motorista, placa...), igual em todas as telas. */
export default function FieldFilters({ fields, rows, values, onChange, children }) {
  const baseId = useId();
  const active = activeFilters(fields, values).length;
  const set = (key) => (event) => onChange({ ...values, [key]: event.target.value });
  return (
    <div className="rr-field-filters" role="group" aria-label="Filtros por campo">
      <div className="rr-field-filters-grid">
        {fields.map((field) => {
          const id = `${baseId}-${field.key}`;
          const value = values[field.key] || "";
          const options = field.type === "date" ? [] : filterOptions(rows, field);
          return (
            <div key={field.key} className={value ? "rr-field-filter active" : "rr-field-filter"}>
              <label htmlFor={id}>{field.label}</label>
              {field.type === "date" ? (
                <input id={id} type="date" value={value} onChange={set(field.key)} />
              ) : (
                <select id={id} value={value} onChange={set(field.key)}>
                  <option value="">Todos</option>
                  {value && !options.includes(value) && <option value={value}>{value}</option>}
                  {options.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              )}
            </div>
          );
        })}
      </div>
      {active > 0 && (
        <p className="rr-field-filters-status" role="status">
          {active === 1 ? "1 filtro ativo" : `${active} filtros ativos`}
          {values.date ? " · com data específica, o período não é usado" : ""}
          {children}
          <button type="button" onClick={() => onChange({})}>Limpar estes filtros</button>
        </p>
      )}
    </div>
  );
}
