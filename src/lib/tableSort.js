/**
 * Ordenação por coluna em TODAS as tabelas do sistema.
 *
 * Clique no título de uma coluna: 1º clique ordena crescente (▲), 2º decrescente (▼),
 * 3º volta à ordem original. Quando o usuário ordena por outra coluna (ex.: Motorista),
 * a DATA entra como segunda prioridade: linhas empatadas ficam do mais recente para o mais antigo.
 * Reconhece datas (dd/mm/aaaa), valores em R$, números,
 * percentuais e texto. Funciona também nas tabelas que forem criadas depois, sem
 * precisar alterar cada tela.
 *
 * Como as linhas são renderizadas pelo React, um MutationObserver reaplica a ordem
 * escolhida sempre que a tabela é atualizada (novo frete, filtro, busca etc.).
 */

const EMPTY = new Set(["", "—", "-", "–"]);
const IGNORED_HEADERS = new Set(["ações", "acoes", "ação", "acao", ""]);

/** Converte o texto de uma célula num valor comparável. */
export function cellSortValue(text) {
  const raw = String(text ?? "").replace(/\s+/g, " ").trim();
  if (EMPTY.has(raw)) return { type: "empty", value: null };

  const date = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (date) return { type: "number", value: Number(`${date[3]}${date[2]}${date[1]}`) };

  const month = raw.match(/^(\d{2})\/(\d{4})$/);
  if (month) return { type: "number", value: Number(`${month[2]}${month[1]}00`) };

  const numeric = raw.replace(/^R\$\s?/, "").replace(/\s?(%|km\/L|km|L)$/i, "");
  if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(numeric)) {
    return { type: "number", value: Number(numeric.replace(/\./g, "").replace(",", ".")) };
  }
  if (/^-?\d+\.\d+$/.test(numeric)) return { type: "number", value: Number(numeric) };

  return { type: "text", value: raw.toLocaleLowerCase("pt-BR") };
}

/** Compara dois textos de célula. Vazios ficam sempre no fim. */
export function compareCells(a, b, direction = "asc") {
  const left = cellSortValue(a);
  const right = cellSortValue(b);
  if (left.type === "empty" || right.type === "empty") {
    if (left.type === right.type) return 0;
    return left.type === "empty" ? 1 : -1;
  }
  const sign = direction === "desc" ? -1 : 1;
  if (left.type === "number" && right.type === "number") return (left.value - right.value) * sign;
  return String(left.value).localeCompare(String(right.value), "pt-BR", { numeric: true }) * sign;
}

/**
 * Descobre a coluna de data da tabela para usar como 2ª prioridade.
 * Prefere a coluna "Data"; depois qualquer título que comece com "Data";
 * por último "Vencimento". Retorna -1 se a tabela não tiver data.
 */
export function findDateColumn(headers) {
  const names = headers.map((text) => String(text ?? "").replace(/[▲▼↕]/g, "").trim().toLocaleLowerCase("pt-BR"));
  let index = names.indexOf("data");
  if (index < 0) index = names.findIndex((name) => name.startsWith("data"));
  if (index < 0) index = names.indexOf("vencimento");
  return index;
}

/**
 * Compara duas linhas (arrays com o texto das células).
 * 1ª prioridade: coluna clicada. 2ª: data (mais recente primeiro), se não for a própria coluna clicada.
 */
export function compareRows(a, b, column, direction, dateColumn = -1) {
  if (!direction) return 0;
  const primary = compareCells(a[column], b[column], direction);
  if (primary) return primary;
  if (dateColumn >= 0 && dateColumn !== column) return compareCells(a[dateColumn], b[dateColumn], "desc");
  return 0;
}

/* ---------- Integração com o navegador ---------- */

const state = new WeakMap(); // table -> { column, direction, observer, applying }

const headerCells = (table) => Array.from(table.tHead?.rows[0]?.cells || []);
const dataRows = (tbody) => Array.from(tbody.rows).filter((row) => !row.querySelector("td[colspan]"));

function isSortable(th) {
  if (th.dataset.sort === "off") return false;
  return !IGNORED_HEADERS.has(th.textContent.replace(/[▲▼↕]/g, "").trim().toLocaleLowerCase("pt-BR"));
}

function markOriginalOrder(tbody) {
  let next = 0;
  for (const row of tbody.rows) {
    if (row.dataset.sortIndex !== undefined) next = Math.max(next, Number(row.dataset.sortIndex) + 1);
  }
  for (const row of tbody.rows) {
    if (row.dataset.sortIndex === undefined) row.dataset.sortIndex = String(next++);
  }
}

function applySort(table) {
  const current = state.get(table);
  const tbody = table.tBodies[0];
  if (!current || !tbody) return;
  current.applying = true;
  markOriginalOrder(tbody);
  const rows = dataRows(tbody);
  const dateColumn = findDateColumn(headerCells(table).map((th) => th.textContent));
  const texts = new Map(rows.map((row) => [row, Array.from(row.cells, (cell) => cell.textContent ?? "")]));
  rows.sort((a, b) => {
    const result = compareRows(texts.get(a), texts.get(b), current.column, current.direction, dateColumn);
    if (result) return result;
    return Number(a.dataset.sortIndex) - Number(b.dataset.sortIndex);
  });
  const trailing = Array.from(tbody.rows).filter((row) => !rows.includes(row));
  const ordered = [...rows, ...trailing];
  const unchanged = ordered.every((row, index) => tbody.rows[index] === row);
  if (!unchanged) ordered.forEach((row) => tbody.appendChild(row));
  current.observer.takeRecords();
  current.applying = false;
}

function updateIndicators(table) {
  const current = state.get(table);
  headerCells(table).forEach((th, index) => {
    if (!isSortable(th)) return;
    const active = current && current.direction && current.column === index;
    th.classList.add("rr-sortable");
    th.classList.toggle("rr-sorted", Boolean(active));
    th.setAttribute("aria-sort", active ? (current.direction === "asc" ? "ascending" : "descending") : "none");
    th.dataset.sortIcon = active ? (current.direction === "asc" ? "▲" : "▼") : "↕";
    th.title = "Clique para ordenar por esta coluna";
  });
}

function handleClick(event) {
  const th = event.target.closest?.("thead th");
  if (!th || event.target.closest("button, a, input, select, textarea")) return;
  const table = th.closest("table");
  if (!table || table.dataset.sort === "off" || !isSortable(th)) return;
  const column = headerCells(table).indexOf(th);
  if (column < 0 || !table.tBodies[0]) return;

  let current = state.get(table);
  if (!current) {
    const observer = new MutationObserver(() => {
      const live = state.get(table);
      if (!live || live.applying) return;
      if (!table.isConnected) return;
      updateIndicators(table);
      applySort(table);
    });
    observer.observe(table, { childList: true, subtree: true, characterData: true });
    current = { column, direction: null, observer, applying: false };
    state.set(table, current);
  }
  if (current.column !== column) {
    current.column = column;
    current.direction = "asc";
  } else {
    current.direction = current.direction === "asc" ? "desc" : current.direction === "desc" ? null : "asc";
  }
  applySort(table);
  updateIndicators(table);
}

function handleHover(event) {
  const th = event.target.closest?.("thead th");
  const table = th?.closest("table");
  if (table && !table.dataset.sortReady) {
    table.dataset.sortReady = "1";
    updateIndicators(table);
  }
}

/** Ativa a ordenação por coluna em todas as tabelas da página. */
export function installTableSort(root = document) {
  if (typeof window === "undefined" || root.__rrTableSort) return;
  root.__rrTableSort = true;
  root.addEventListener("click", handleClick);
  root.addEventListener("mouseover", handleHover);
  const markAll = () => root.querySelectorAll?.("table").forEach((table) => {
    if (table.tHead && !table.dataset.sortReady) {
      table.dataset.sortReady = "1";
      updateIndicators(table);
    }
  });
  new MutationObserver(markAll).observe(root.body || root, { childList: true, subtree: true });
  markAll();
}
