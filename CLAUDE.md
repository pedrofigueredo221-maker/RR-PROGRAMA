# Regras do projeto

- **Cálculos de Fretes congelados.** Não altere o que calcula, grava ou mostra valores das viagens (lista em `scripts/freight-lock.mjs`). Isso inclui fórmulas, comissão, custo, lucro, KM, média e etapas. `npm test` falha se algo mudar.
- Se um pedido exigir mudar esses cálculos, pare, explique o efeito nos valores e peça autorização expressa do proprietário. Só depois rode `node scripts/freight-lock.mjs --aprovar`.
- Relatórios e outras telas devem **usar** `src/domain/freightCalculations.js`, sem copiar nem refazer as fórmulas.
