// Where each council file lives. The dados.gov.pt catalogue says the current address; GitHub Actions cannot reach it,
// so each feed also records the address on the council's own server, used only when the catalogue does not answer.
const ARCGIS = 'https://services.arcgis.com/1dSrzEWVQn5kHHyK/arcgis/rest/services';
const arcgis = (layer) => `${ARCGIS}/${layer}/query?outFields=*&where=1%3D1&f=geojson`;
// Cascais renames the file on every update; this address has no file name and always serves the current one.
// Its API is not used: the portal's robots.txt disallows /api/.
const cascais = (dataset, resource) => `https://dadosabertos.cascais.pt/dataset/${dataset}/resource/${resource}/download`;

const feed = (slug, credit, license, url) => ({
  slug, format: 'geojson', credit,
  ...(url && { fallback: { url, license, page: `https://dados.gov.pt/datasets/${slug}` } }),
});
const LISBON = 'Câmara Municipal de Lisboa (CC0)';
const CASCAIS = 'Câmara Municipal de Cascais (CC BY)';

export const SOURCES = {
  lisbonPlay: feed('parques-infantis', LISBON, 'cc-zero', arcgis('POIArLivre/FeatureServer/2')),
  cascaisPlay: feed('parques-infantis-3', CASCAIS, 'cc-by',
    cascais('40b314ff-b12e-4326-8dd2-44268ddf2a03', '684f9e58-2c4f-4f5b-b0a1-a5455acbed64')),
  lisbonParks: feed('jardins-parques-urbanos', LISBON, 'cc-zero', arcgis('POIArLivre/FeatureServer/0')),
  lisbonLibs: feed('bibliotecas-arquivos-e-centros-de-documentacao', LISBON, 'cc-zero', arcgis('POICultura/FeatureServer/1')),
  lisbonMuseums: feed('museus', LISBON, 'cc-zero', arcgis('POICultura/FeatureServer/3')),
  cascaisCulture: feed('geocascais-equipamentocultural', CASCAIS, 'cc-by',
    cascais('d15a57db-7311-4e13-abac-c567e7fb816c', '9b899d53-8e7f-4d61-bac1-86449853a87b')),
  // No recorded address: the Oeiras server turns automated clients away with a bot check, which is not worked around.
  oeirasCulture: feed('equipamentos-de-utilizacao-coletiva-cultura-lazer-e-turismo', 'Câmara Municipal de Oeiras (CC BY)'),
};

export async function feedAddress(source, getJson) {
  try {
    const d = await getJson(`https://dados.gov.pt/api/1/datasets/${source.slug}/`, 2);
    const r = d.resources.find((x) => x.format?.toLowerCase() === source.format) ?? d.resources[0];
    return { url: r.url, license: d.license, page: d.page };
  } catch (error) {
    if (!source.fallback) throw error;
    console.warn(`Catalogue unreachable for ${source.slug}, using the recorded address: ${error.message}`);
    return source.fallback;
  }
}
