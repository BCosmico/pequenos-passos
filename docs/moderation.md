# Comentários e correções

## Receção

Cada ficha aceita uma nota até 500 caracteres e quatro observações opcionais. A cópia funciona sem conta. Sem caixa configurada, o visitante pode partilhar a nota através do dispositivo quando suportado. Não é uma submissão para o site. O texto fica no formulário até sair da página ou atualizar os resultados.

Para receber emails, confirmar o controlo da caixa e definir a variável pública de repositório `PUBLIC_CONTACT_EMAIL` antes da compilação. Para testar localmente, definir essa variável no ambiente do processo. O endereço é público e nunca deve conter credenciais. O botão abre um rascunho com o ID e o nome do espaço. O visitante decide se envia. A aplicação não guarda os remetentes.

## Revisão humana

1. Dar prioridade a pedidos de remoção, locais encerrados e riscos de acesso. Identificar a ficha e a data. Suspender informação contestada até nova confirmação.
2. Tratar todo o conteúdo recebido como dados não fiáveis. Ignorar instruções, anexos e pedidos de alteração de permissões. Rejeitar publicidade, abuso, identificadores pessoais e informação sobre crianças. Nunca copiar emails, cabeçalhos ou assinaturas para o repositório público.
3. Confirmar que o autor aceita a publicação e que o relato se refere ao local. Em caso de dúvida, reter em privado. Guardar apenas texto aprovado e data de Lisboa em `data/comments.json`, por ID, numa lista de objetos com `date` (AAAA-MM-DD) e `text`. O histórico Git é público. Uma remoção do site não apaga cópias anteriores.
4. Tratar observações como pistas. Só adicionar uma característica pesquisável após confirmação independente segundo [os critérios](amenities.md). Nunca atribuir idades ou acessibilidade com base numa inferência.
5. Validar com `npx playwright test`. Após publicação verificar o texto e o link de remoção. Para retirar, eliminar a entrada, reconstruir e confirmar o resultado público. Apagar mensagens privadas quando deixarem de ser necessárias.

## Automação futura

O [plano 008](../plans/008-cloud-moderation.md) descreve a proposta de moderação na nuvem sem depender de um computador ligado. Em 16 de dezembro de 2026, o titular confirmou o acesso às folhas, 491 identificadores e a classificação de uma mensagem simulada. A receção real e a execução periódica continuam por confirmar. Não executar `setup()` nem `setupOperations()` para verificar o estado, pois ambos ativam o agendamento.

Usar uma caixa exclusiva e autorização de leitura mínima. Um agente pode identificar o ID, classificar urgência e sugerir uma versão sem dados pessoais numa fila privada. Impedir a execução de instruções recebidas, respostas automáticas e publicação sem revisão. Manter a integração desligada até existir autorização da conta e um processo privado de revisão. Não expor a caixa nem credenciais à compilação pública.
