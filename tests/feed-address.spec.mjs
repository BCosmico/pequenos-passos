import { test, expect } from '@playwright/test';
import { SOURCES, feedAddress } from '../scripts/feed-address.mjs';

test('the catalogue address wins while the catalogue answers', async () => {
  const got = await feedAddress(SOURCES.cascaisPlay, async () => ({
    license: 'cc-by', page: 'https://dados.gov.pt/datasets/x', resources: [{ format: 'GeoJSON', url: 'https://example.org/new.geojson' }],
  }));
  expect(got.url).toBe('https://example.org/new.geojson');
});

const down = async () => { throw new Error('fetch failed'); };

test('Lisbon and Cascais feeds have a recorded address for when the catalogue is unreachable', async () => {
  for (const [key, source] of Object.entries(SOURCES)) {
    if (key === 'oeirasCulture') continue;
    const got = await feedAddress(source, down);
    expect(got.url).toMatch(/^https:\/\/(services\.arcgis\.com|dadosabertos\.cascais\.pt)\//);
    expect(got.license).toMatch(/^cc-/);
    expect(got.page).toBe(`https://dados.gov.pt/datasets/${source.slug}`);
  }
});

test('Oeiras has none, so it keeps its previous rows', async () => {
  await expect(feedAddress(SOURCES.oeirasCulture, down)).rejects.toThrow('fetch failed');
});
