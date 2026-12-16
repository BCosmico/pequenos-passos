# Auditoria de publicação · v0.2.0

Em 15 de dezembro de 2026, o importador avaliou os 699 candidatos das quatro fontes municipais. A revisão de 16 de dezembro (plano 002) restaurou dois jardins, pelo que os números abaixo já a incluem. A auditoria combinou regras automáticas, análise de nomes e duplicados e cruzamento das bibliotecas com o diretório oficial. Não houve visitas aos locais. Os números abaixo descrevem esta importação e podem mudar nas seguintes.

| Fonte | Candidatos | Publicados | Retidos para revisão |
| --- | ---: | ---: | ---: |
| [Parques infantis de Lisboa](https://dados.gov.pt/datasets/parques-infantis) | 220 | 217 | 3 |
| [Parques infantis de Cascais](https://dados.gov.pt/datasets/parques-infantis-3) | 147 | 142 | 5 |
| [Jardins e parques de Lisboa](https://dados.gov.pt/datasets/jardins-parques-urbanos) | 146 | 117 | 29 |
| [Bibliotecas, arquivos e centros de documentação](https://dados.gov.pt/datasets/bibliotecas-arquivos-e-centros-de-documentacao) | 186 | 15 | 171 |
| **Total** | **699** | **491** | **208** |

As 12 páginas da Agenda LX devolveram nove eventos dirigidos a crianças ou famílias. O local interior de cada evento permanece por confirmar.

## Evidência e limites

- **Bibliotecas.** A Rede BLX confirma a existência do [Espaço Família](https://blx.cm-lisboa.pt/servicos/comunidade/espaco-familia/) em toda a rede exceto na Hemeroteca. Cruzámos o [diretório BLX](https://blx.cm-lisboa.pt/horarios-e-contactos/) com a fonte municipal por nome e guardámos os códigos correspondentes. A regra exige o par código e nome aprovado. A APEDV (`lx-bib-310`) e restantes entidades sem evidência ficam de fora independentemente do seu público. A existência de um espaço para famílias não confirma sessões, idades ou disponibilidade no dia.
- **Parques infantis.** Retivemos seis registos de escolas sem confirmação de acesso público e dois equipamentos sem indicação de brincadeira ou idades. Os campos positivos de Cascais continuam a ser a única base para atribuir faixas etárias a espaços.
- **Jardins.** Retivemos cinco casos com acesso incerto, 20 classificações duvidosas, incluindo ruas e miradouros, e quatro registos redundantes de Alvito, Quinta da Granja, Bela Vista e Jardim Maria de Lourdes Sá Teixeira. O nome de um jardim ou parque na fonte municipal serve como indício de destino para passear. A entrada pública, o horário, o preço e a adequação a cada criança podem exigir verificação adicional.
- **Duplicados.** Mantemos parques infantis distintos do jardim onde se inserem. Um nome igual em dois pontos diferentes não basta para concluir que se trata do mesmo equipamento. A Quinta da Granja tem dois pontos de brincadeira com o mesmo nome. Os dois registos de Bairro Chesol têm localidades e equipamentos diferentes. Ambos os pares precisam de confirmação local.

## Revisão do plano 002 (16 de dezembro de 2026)

Os 39 registos retidos de Lisboa e Cascais foram revistos (ver `workstreams/place-review/decisions.json`). Decisões aprovadas pelo responsável do projeto:

- **Restaurados (2).** `lx-jd-4159` Alameda Keil do Amaral e `lx-jd-4239` Praça Rainha Santa. O registo municipal lista “Parque infantil” e horário de 24 horas ([fonte](https://dados.gov.pt/datasets/jardins-parques-urbanos), verificado em 2026-12-16). A entrada é por **lista explícita de IDs e nomes** em `scripts/audit.mjs`; a expressão regular de nomes não foi alargada. `lx-jd-4160` partilha o ponto de `lx-jd-4159` e continua retido.
- **Fundidos (4).** `lx-jd-4158→4157`, `lx-jd-4209→4208`, `lx-jd-4217→4199`, `lx-jd-4237→4238`. Os duplicados continuam fora do catálogo. O mapa `src/aliases.mjs` converte um ID antigo no canónico: os favoritos guardados no navegador são migrados e deduplicados ao abrir a aplicação, e factos ou comentários indexados a um ID antigo passam para o canónico (o registo canónico prevalece). O teste rejeita aliases para si próprio, cadeias, ciclos e destinos inexistentes.
- **Retidos (33).** Seis escolas, dois registos sem brincadeira e 25 parques continuam retidos. A APEDV (`lx-bib-310`) continua excluída.

## Próxima revisão

1. Consultar `sources.<fonte>.withheld` em [coverage.json](../public/data/coverage.json) e localizar o código na fonte original. Os registos retidos não entram em `places.json`.
2. Verificar a identidade, o endereço e a oferta para famílias numa fonte oficial. Registar o URL, a data e os limites da evidência. Rever as correspondências BLX quando o diretório mudar.
3. Atualizar [as regras](../scripts/audit.mjs) e [os testes](../tests/audit.spec.mjs). Executar `npm run import`, comparar contagens e correr `npx playwright test`. Verificar se algum espaço retirado tinha informação complementar associada.
4. Se uma fonte falhar, repetir identificadores de espaços ou cair abaixo de metade do volume anterior de candidatos válidos ou de espaços elegíveis, o importador reaplica as regras à cópia anterior. Os eventos conservam a cópia anterior se uma página falhar ou se a contagem de identificadores únicos cair abaixo de metade. O fluxo de publicação usa como base a cópia guardada no repositório, pelo que uma atualização automática não substitui essa referência.
