# Wiremaze councils: terms review (plan 017, slice S5)

Checked 2027-01-02 by reading each council's terms pages (the `terms` list in [municipalities.json](municipalities.json)) and footer links such as termos, aviso legal, ficha técnica and política. Search words: robôs, robots, scrap, crawl, bots, scripts, sistema automatizado, ferramentas automáticas, comercial. Every match was read in context.

Result: no council's terms forbid automated reading or reuse for commercial purposes, so all 28 are enabled with `commercialUse: "unknown"`. Nothing was found that says commercial reuse is allowed either. Register: these entries are in [data/event-sources.json](../../data/event-sources.json), with the date filters removed from the feed addresses (the feeds return the same items without them). Councils excluded by the owner (Azambuja, Belmonte, Cascais, Elvas, Guarda, Penedono, Penela, Sabugal, São João da Madeira, Soure) are not listed.

Judgement calls: Murça reserves copyright in its pages (facts only are stored, so kept on). Moita's terms forbid tampering and damage to its systems, and say that access should be free; a read-only feed request does neither, so kept on.

| Council | URLs read | Matches | Decision | Date |
| --- | --- | --- | --- | --- |
| Alvaiázere | 7 pages (www.cm-alvaiazere.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Anadia | 5 pages (www.cm-anadia.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Batalha | 4 pages (www.cm-batalha.pt/avisos-legais first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Boticas | 5 pages (www.cm-boticas.pt/acessibilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Carregal do Sal | 5 pages (www.cm-carregal.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | one footer page returned 404, no match | enabled (commercialUse unknown) | 2027-01-02 |
| Chamusca | 3 pages (www.cm-chamusca.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | one footer page returned 404, no match | enabled (commercialUse unknown) | 2027-01-02 |
| Lagoa | 5 pages (www.cm-lagoa.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Lamego | 4 pages (www.cm-lamego.pt/avisos-legais first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Marinha Grande | 4 pages (www.cm-mgrande.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Moita | 5 pages (www.cm-moita.pt/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Montalegre | 5 pages (www.cm-montalegre.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | "comercial" in the personal-data clause (no sharing of personal data for commercial purposes); not about reading the site | enabled (commercialUse unknown) | 2027-01-02 |
| Montemor-o-Velho | 8 pages (www.cm-montemorvelho.pt/avisos-legais first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Murça | 6 pages (www.cm-murca.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos/ first) | "Bots" only in a glossary definition; site copyright reservation (not a ban on reading); "Comercial" only in place names | enabled (commercialUse unknown) | 2027-01-02 |
| Odemira | 6 pages (www.cm-odemira.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | "Comercial" only in place names (Bairro Comercial) | enabled (commercialUse unknown) | 2027-01-02 |
| Oliveira do Bairro | 5 pages (www.cm-olb.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | "Comercial" only in place names (Bairro Comercial Digital) | enabled (commercialUse unknown) | 2027-01-02 |
| Pampilhosa da Serra | 5 pages (www.cm-pampilhosadaserra.pt/ficha-tecnica first) | "bot" only in app-privacy text (botoes), no ban | enabled (commercialUse unknown) | 2027-01-02 |
| Pedrógão Grande | 5 pages (www.cm-pedrogaogrande.pt/avisos-legais first) | "Comercial" only in place names (Bairro Comercial Digital) | enabled (commercialUse unknown) | 2027-01-02 |
| Penafiel | 5 pages (www.cm-penafiel.pt/acessibilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Penamacor | 5 pages (www.cm-penamacor.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos-53 first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Ponta Delgada | 5 pages (www.cm-pontadelgada.pt/glossario-de-termos-complexos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Ponte da Barca | 5 pages (www.cmpb.pt/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Ribeira Grande | 4 pages (www.cm-ribeiragrande.pt/avisos-legais first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Ribeira de Pena | 6 pages (www.cm-rpena.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| São João da Pesqueira | 6 pages (www.sjpesqueira.pt/1738 first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Valpaços | 7 pages (valpacos.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Viana do Castelo | 4 pages (www.cm-viana-castelo.pt/acessibilidade/glossario-de-termos-complexos-ou-tecnicos first) | "Comercial" only in place names; one footer page returned 404 | enabled (commercialUse unknown) | 2027-01-02 |
| Vila Nova de Paiva | 5 pages (www.cm-vnpaiva.pt/glossario-de-termos-complexos first) | none | enabled (commercialUse unknown) | 2027-01-02 |
| Águeda | 8 pages (www.cm-agueda.pt/ficha-tecnica/declaracao-de-acessibilidade-e-usabilidade/glossario-de-termos-complexos-ou-tecnicos-54 first) | none | enabled (commercialUse unknown) | 2027-01-02 |

## Also reviewed (not changed)

- **Viral Agenda** (`https://www.viralagenda.com/pt/info/terms`, sections 6 and 7): no word on the list is a ban on automated reading. Section 6(c) says material on the site (logo, layout, and content licensed from third parties) may not be reproduced without permission. Section 7(c) says the site itself uses automatic tools to collect and publish events, and section 6(a) licenses submitted content to the Viral API and partners. Commercial use is not addressed. Left as `commercialUse: "unknown"`, still with the owner's off switch.
- **AML** (`https://www.aml.pt/` and its privacy page): no terms page found in the footer; no matches.
- **Agenda Porto** (`https://www.agenda-porto.pt/` and its privacy page): no terms page found in the footer; no matches.
