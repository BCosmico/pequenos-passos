# Event sources · screening of 2 January 2027

Research only. No source is active. Implementation: plans [017](../../plans/017-events-nationwide.md) and [018](../../plans/018-more-event-sources.md). Report: https://claude.ai/artifact/XpCnfv4GWuLDnhodGgKCfv

**Owner rule (2 January 2027):** a site may be read if it does not expressly prohibit it. Also required: `robots.txt` allows our client, refusals (403 and similar) are not bypassed, the client identifies itself, few requests, and only facts plus a link are stored. Absence of a ban is not permission: EU database rights still apply, most of all to aggregators.

- [municipalities.json](municipalities.json): 307 sites of 305 municipalities, with status, platform, terms pages read, agenda and RSS URLs.
- [probe.py](probe.py): the screening script (`python probe.py targets.json out.json`, targets `{"name": ["url"]}`). Its term detection has false positives and misses; confirm by reading. It missed Ticketline's "bots, scripts" wording: also search `\bbots?\b|sistemas? automatizad|ferramentas? autom`.

## First phase proposed
1. Agenda LX read to the end (`per_page=50`).
2. Agenda Porto family section (`https://www.agenda-porto.pt/seccao/familias/`).
3. Lisbon Metropolitan Area agenda, theme "Infantil" (`https://www.aml.pt/agenda/?eventos[]=infantil`; REST `/wp-json/wp/v2/agenda`).
4. Teatro Para Bebés (`https://teatroparabebes.com/`).

Then one Wiremaze reader (93 councils use the platform, 28 publish agenda RSS; event pages carry start and end time), then iCal and event APIs.

**Owner, 2 January 2027:** include single venues and organisers (an earlier "not needed" was a misunderstanding of the word). Third phase, one reader each, structured data first: Serralves, Teatro Gil Vicente, CCB, Pavilhão do Conhecimento, Jardim Zoológico, Exploratório, Portugal dos Pequenitos, Fundação Oriente, Ohana Eco Park, Casa da Música (non-commercial only).

Also included by the owner, not readable with a plain request (fourth phase): Coimbra Agenda, Visit Portugal, Museus e Monumentos (need a browser), Lifecooler (articles, not events).

## Do not use
Restricted councils: Azambuja, Belmonte, Cascais, Elvas, Guarda, Penedono, Penela, Sabugal, São João da Madeira, Soure. Also Pumpkin, Fever, Eventbrite, Ticketline (bans bots and scripts), Time Out, Visit Lisboa (bans derivative works), Bertrand, See Tickets and Fnac (refused or unreadable), Pais e Filhos (domain now leads to a casino site), BOL (needs permission even to link), Gulbenkian (personal use only), New in Oeiras, Miudos.pt, Portal da Cultura (`robots.txt` disallows the data path), Blueticket (owner dropped it: sends requests to a waiting queue).

## Coverage of the app's municipalities (2 January 2027)
Agenda LX, future events: 329, of which 29 family and 8 baby. Porto family section: 20 (outside the app today). AML "Infantil", January to June: 9 titles, none in Cascais, Oeiras or Amadora. **The first phase improves Lisbon only.** Oeiras: `https://www.oeiras.pt/eventos-1-` reads with a plain request (`/agenda` does not list events); one clearly parent-and-baby item. Amadora: council event pages list nothing upcoming. Cascais: council site is restricted; only venues and, if the owner opts in, Viral Agenda.

## Decisions (2 January 2027)
- Events cover all of Portugal; places stay in the four municipalities for now.
- Viral Agenda is included, with the database-rights risk accepted. Only the first 20 rows of each district page are reachable (`?page=2` answers 403).
- Amadora council material is for non-profit use only: remove it before ads.
