// The only description of each published source. Used by Node and the browser; no dependencies.
// `title` and `publisher` are the publisher's own names and stay untranslated.
// Licence evidence and open items: workstreams/ads-readiness/audit.md.

const CC0 = { licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' };
const CC_BY = { licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/' };
const ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/';
const DATASETS = 'https://dados.gov.pt/datasets/';

const entry = (id, publisher, title, url, { licence, licenceUrl }, pt, en) =>
  Object.freeze({ id, publisher, title, url, licence, licenceUrl, changes: Object.freeze({ pt, en }) });

export const sources = Object.freeze([
  entry('lisbonPlay', 'Câmara Municipal de Lisboa', 'Parques Infantis', `${DATASETS}parques-infantis`, CC0,
    'Filtrámos os registos, escolhemos alguns campos, arredondámos as coordenadas e juntámos uma ilustração.',
    'We filtered the records, kept a few fields, rounded the coordinates and added an illustration.'),
  entry('lisbonParks', 'Câmara Municipal de Lisboa', 'Jardins - Parques Urbanos', `${DATASETS}jardins-parques-urbanos`, CC0,
    'Filtrámos os registos, escolhemos alguns campos, extraímos o horário da descrição, arredondámos as coordenadas e juntámos uma ilustração.',
    'We filtered the records, kept a few fields, took opening hours from the description, rounded the coordinates and added an illustration.'),
  entry('lisbonLibs', 'Câmara Municipal de Lisboa', 'Bibliotecas Arquivos e Centros de Documentação', `${DATASETS}bibliotecas-arquivos-e-centros-de-documentacao`, CC0,
    'Mantivemos apenas bibliotecas com espaço família confirmado, marcámo-las como interiores, substituímos a ligação pela página desse espaço, arredondámos as coordenadas e juntámos uma ilustração.',
    'We kept only libraries with a confirmed family area, marked them as indoor, replaced the link with the family area page, rounded the coordinates and added an illustration.'),
  entry('cascaisPlay', 'Câmara Municipal de Cascais', 'Parques Infantis', `${DATASETS}parques-infantis-3`, CC_BY,
    'Filtrámos os registos, convertemos as zonas etárias e o equipamento para as nossas categorias, usámos o centro do polígono como marcador e juntámos uma ilustração.',
    'We filtered the records, converted age zones and equipment into our categories, used the polygon centre as the pin and added an illustration.'),
  entry('lisbonMuseums', 'Câmara Municipal de Lisboa', 'Museus', `${DATASETS}museus`, CC0,
    'Escolhemos alguns campos, retirámos notas de encerramento antigas, marcámo-los como interiores, arredondámos as coordenadas e juntámos uma ilustração.',
    'We kept a few fields, removed old closure notes, marked them as indoor, rounded the coordinates and added an illustration.'),
  entry('cascaisCulture', 'Câmara Municipal de Cascais', 'Equipamento Cultural', `${DATASETS}geocascais-equipamentocultural`, CC_BY,
    'Mantivemos museus, núcleos museológicos, casas-memória, bibliotecas não escolares e ludotecas, marcámo-los como interiores, usámos o centro do polígono como marcador e juntámos uma ilustração.',
    'We kept museums, museum rooms, memorial houses, non-school libraries and toy libraries, marked them as indoor, used the polygon centre as the pin and added an illustration.'),
  entry('oeirasCulture', 'Câmara Municipal de Oeiras', 'Equipamentos de Utilização Coletiva - Cultura, Lazer e Turismo', `${DATASETS}equipamentos-de-utilizacao-coletiva-cultura-lazer-e-turismo`, CC_BY,
    'Mantivemos bibliotecas, museus, a ludoteca e o aquário em funcionamento, marcámo-los como interiores, convertemos as coordenadas para latitude e longitude e juntámos uma ilustração.',
    'We kept operating libraries, museums, the toy library and the aquarium, marked them as indoor, converted the coordinates to latitude and longitude and added an illustration.'),
  entry('amadoraOsm', 'OpenStreetMap contributors', 'OpenStreetMap, Portugal extract', 'https://www.openstreetmap.org/copyright',
    { licence: 'ODbL 1.0', licenceUrl: ODBL },
    'Selecionámos e revimos alguns locais, usámos o centro de cada um como marcador e juntámos uma ilustração.',
    'We selected and reviewed a few places, used the centre of each as the pin and added an illustration.'),
  entry('oeirasOsm', 'OpenStreetMap contributors', 'OpenStreetMap, Oeiras', 'https://www.openstreetmap.org/copyright',
    { licence: 'ODbL 1.0', licenceUrl: ODBL },
    'Revimos parques infantis e jardins, arredondámos as coordenadas e juntámos uma ilustração.',
    'We reviewed playgrounds and gardens, rounded the coordinates and added an illustration.'),
  entry('lisboaOsm', 'OpenStreetMap contributors', 'OpenStreetMap, Lisboa', 'https://www.openstreetmap.org/copyright',
    { licence: 'ODbL 1.0', licenceUrl: ODBL },
    'Revimos os locais, excluímos correspondências com os dados municipais e juntámos uma ilustração.',
    'We reviewed the places, excluded matches in the council data and added an illustration.'),
  entry('cascaisOsm', 'OpenStreetMap contributors', 'OpenStreetMap, Cascais', 'https://www.openstreetmap.org/copyright',
    { licence: 'ODbL 1.0', licenceUrl: ODBL },
    'Escolhemos jardins e parques com nome, usámos o centro de cada um como marcador e juntámos uma ilustração.',
    'We picked named gardens and parks, used the centre of each as the pin and added an illustration.'),
  entry('agendaLx', 'Câmara Municipal de Lisboa', 'Agenda Cultural de Lisboa', `${DATASETS}agenda-cultural-de-lisboa`, CC_BY,
    'Mantivemos os eventos para crianças, famílias ou bebés e passámos alguns campos para o nosso formato.',
    'We kept events for children, families or babies and converted a few fields into our own format.'),
  entry('agendaPorto', 'Câmara Municipal do Porto', 'Agenda Porto', 'https://www.agenda-porto.pt/seccao/familias/',
    { licence: 'Termos do editor · publisher’s terms', licenceUrl: 'https://www.agenda-porto.pt/' },
    'Guardamos apenas o título, as datas, o local e a ligação dos eventos da secção Famílias. Sem textos nem imagens.',
    'We keep only the title, dates, venue and link of events in the family section. No texts or images.'),
  entry('aml', 'Área Metropolitana de Lisboa', 'Área Metropolitana de Lisboa', 'https://www.aml.pt/agenda/',
    { licence: 'Termos do editor · publisher’s terms', licenceUrl: 'https://www.aml.pt/' },
    'Guardamos apenas o título, as datas, o concelho e a ligação dos eventos infantis. Sem textos nem imagens.',
    'We keep only the title, dates, municipality and link of children’s events. No texts or images.'),
  entry('councils', 'Câmaras municipais', 'Agendas municipais (RSS)', 'https://github.com/BCosmico/pequenos-passos/blob/main/data/event-sources.json',
    { licence: 'Termos de cada município · each council’s terms', licenceUrl: 'https://github.com/BCosmico/pequenos-passos/blob/main/workstreams/event-sources/wiremaze-terms.md' },
    'Guardamos apenas o título, a data e a ligação de eventos para crianças e famílias. Sem textos nem imagens.',
    'We keep only the title, date and link of events for children and families. No texts or images.'),
  entry('viral', 'Viral Agenda', 'Viral Agenda', 'https://www.viralagenda.com/pt',
    { licence: 'Termos do editor · publisher’s terms', licenceUrl: 'https://www.viralagenda.com/pt/info/terms' },
    'Guardamos apenas o título, as datas, o local, o concelho e a ligação dos eventos da categoria infantil. Sem textos nem imagens.',
    'We keep only the title, dates, venue, municipality and link of events in the children’s category. No texts or images.'),
  entry('caop', 'Direção-Geral do Território', 'Carta Administrativa Oficial de Portugal (CAOP2025)', `${DATASETS}carta-administrativa-oficial-de-portugal-caop2025-continente`, CC_BY,
    'Usámos os nomes dos concelhos e distritos (continente, Açores e Madeira) e juntámos a preposição de cada nome.',
    'We used the names of municipalities and districts (mainland, Azores and Madeira) and added the Portuguese preposition for each.'),
  entry('dwd', 'Deutscher Wetterdienst (DWD)', 'MOSMIX_L, 08579 Lisboa/Gago Coutinho',
    'https://opendata.dwd.de/weather/local_forecasts/mos/MOSMIX_L/single_stations/08579/', CC_BY,
    'Com base em dados do DWD: escolhemos a probabilidade de chuva e a temperatura máxima, convertida para graus Celsius.',
    'Based on DWD data: we picked the chance of rain and the maximum temperature, converted to degrees Celsius.'),
  entry('map', 'OpenFreeMap', 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap', 'https://openfreemap.org/',
    { licence: 'ODbL 1.0 (data), CC BY 4.0 (map design)', licenceUrl: ODBL },
    'Não alteramos os dados do mapa; colocamos os nossos marcadores por cima.',
    'We do not change the map data; we place our own pins on top.'),
]);

export const sourceById = (id) => sources.find((source) => source.id === id);
