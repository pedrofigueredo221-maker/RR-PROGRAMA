/**
 * CÁLCULOS DE FRETES CONGELADOS (pedido do proprietário em 23/12/2026).
 *
 * Compara o código que calcula, salva e mostra os valores das viagens com a
 * versão aprovada em security/freight-baseline.json. Roda junto com `npm test`.
 *
 * Só com autorização expressa do proprietário:
 *   node scripts/freight-lock.mjs --aprovar
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const baselineUrl = new URL("security/freight-baseline.json", root);
const read = (path) => readFileSync(new URL(path, root), "utf8").replaceAll("\r\n", "\n");
const hash = (text) => createHash("sha256").update(text).digest("hex");
const between = (path, pattern) => {
  const found = read(path).match(pattern)?.[0];
  if (!found) throw new Error(`Trecho congelado não encontrado em ${path}.`);
  return found;
};

export function currentFreightCode() {
  return {
    "src/domain/freightCalculations.js": hash(read("src/domain/freightCalculations.js")),
    "src/domain/freightStages.js": hash(read("src/domain/freightStages.js")),
    "src/domain/freightValidation.js": hash(read("src/domain/freightValidation.js")),
    "src/screens/FreightForm.jsx": hash(read("src/screens/FreightForm.jsx")),
    "src/screens/FreightStagesForm.jsx": hash(read("src/screens/FreightStagesForm.jsx")),
    "src/EditablePage.jsx (gravação do frete)": hash(between("src/EditablePage.jsx", /const saveFreight = [\s\S]*?\n {2}};\n/)),
    "src/screens/Fretes.jsx (tabela de viagens)": hash(between("src/screens/Fretes.jsx", /<table[\s\S]*?<\/table>/)),
  };
}

/** Trechos diferentes da versão aprovada. */
export function changedFreightCode(current = currentFreightCode()) {
  const approved = JSON.parse(readFileSync(baselineUrl, "utf8"));
  return [...new Set([...Object.keys(approved), ...Object.keys(current)])].filter((key) => approved[key] !== current[key]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--aprovar")) {
    writeFileSync(baselineUrl, `${JSON.stringify(currentFreightCode(), null, 2)}\n`);
    console.log("Nova versão dos cálculos de Fretes aprovada.");
  } else {
    const changed = changedFreightCode();
    if (changed.length) {
      console.error(`BLOQUEIO DOS CÁLCULOS DE FRETES:\n${changed.map((item) => `- ${item}`).join("\n")}`);
      process.exit(1);
    }
    console.log("Cálculos de Fretes iguais à versão aprovada.");
  }
}
