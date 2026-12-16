# Coordenação de agentes · Pequenos Passos

Ler [AGENTS.md](../AGENTS.md), [estado](../README.md), [arquitetura](architecture.md) e a ficha da tarefa. Antes de editar, identificar o responsável e os ficheiros partilhados. Um único agente coordena contratos, testes finais e publicação.

| Frente | Responsabilidade e ficheiros | Entrega verificável |
| --- | --- | --- |
| Fontes e elegibilidade | `scripts/import.mjs`, `scripts/audit.mjs`, `public/data/`, [auditoria](audit.md) | Contagem por fonte, exclusões por motivo e testes do recuo para dados anteriores |
| Investigação | `data/amenities.json`, [características](amenities.md) | Identificador, fonte primária, data, alcance e razão para cada afirmação |
| Experiência móvel | `src/pages/index.astro`, `tests/app.spec.mjs` | PT e EN, temas, leitor de ecrã, 360 px, resultados vazios e filtros combinados |
| Comunidade | `src/community.*`, `scripts/community.mjs`, `data/comments.json`, [moderação](moderation.md) | Apenas comentários aprovados, texto simples, privacidade e teste de remoção |
| Integração | Versões, documentação, workflows e publicação | Rever diferenças, executar a bateria completa, verificar a versão pública e registar a release |

## Ordem de trabalho

1. Fixar os identificadores e acordar novas chaves, valores e significado antes de alterar o esquema. Usar testes com exemplos fictícios isolados do catálogo.
2. Executar investigação e interface em paralelo sobre a mesma versão dos dados. Reservar cada lote por município e IDs para evitar sobreposição. Só o responsável da importação regenera os JSON públicos.
3. Na passagem de trabalho, indicar ficheiros, IDs afetados, fontes, comandos executados, resultados, dúvidas e decisões pendentes. Não incluir texto bruto de emails nem dados de contacto dos autores.
4. A integração cruza os IDs com o catálogo final e revê as exclusões. Executar `npm run build` e `npx playwright test`. Seguir o [runbook](runbook.md) para publicar com autorização. As tarefas individuais terminam sem push.

Antes de terminar ou pausar, seguir a [lista de passagem de trabalho](../plans/README.md#handoff-checklist). Em trabalho paralelo, o responsável pela integração atualiza o índice, o resumo de AGENTS.md e os planos afetados.

## Próximos lotes

- **Confiança** — 39 casos revistos no plano 002. Reabrir os 33 casos retidos apenas com novas provas de acesso.
- **P0 · Comunidade** — seguir o [plano 008](../plans/008-cloud-moderation.md). O titular confirmou o acesso às duas folhas, 491 IDs e o teste sintético. Confirmar o estado dos acionadores antes de qualquer ensaio real.
- **P1 · Carrinhos** — verificar entradas e percurso até à zona infantil separadamente nos parques de Cascais e Lisboa. Registar o piso, degraus e localização da entrada. Testar limites e casos desconhecidos.
- **P1 · Interior** — avaliar fontes para teatros, ateliers, museus e parques cobertos, incluindo centros comerciais. Cada publicação exige evidência de oferta infantil, condições de acesso, licença e fonte de atualização.
- **P2 · Cobertura** — procurar eventos de Cascais, quintas com animais, praias, matas e coworking com oferta familiar. Antes de abrir outra região, validar o percurso de descoberta com famílias em Portugal e documentar as lacunas.
