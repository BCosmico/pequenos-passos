import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { bandsFor, cascaisAges } from '../src/ages.mjs';
import { openPanel, openSearch } from './fixtures/plan012.mjs';

const places = JSON.parse(readFileSync(new URL('../public/data/places.json', import.meta.url), 'utf8'));
const cascais = places.filter((p) => p.source === 'cascaisPlay');
const count = async (page) => Number((await page.locator('#status').innerText()).match(/^(\d+)/)[1]);

test.describe('bandsFor: lenient overlap, half-open intervals in months', () => {
  const y = (min, max) => ({ min, max, unit: 'years' });
  const m = (min, max) => ({ min, max, unit: 'months' });
  test('any overlap counts', () => {
    expect(bandsFor(y(2, 4))).toEqual(['toddler', 'preschool']);
    expect(bandsFor(y(0, 3))).toEqual(['baby', 'toddler']);
    expect(bandsFor(y(3, 12))).toEqual(['preschool', 'school']);
    expect(bandsFor(y(0, 12))).toEqual(['baby', 'toddler', 'preschool', 'school']);
    expect(bandsFor(y(5, 7))).toEqual(['preschool', 'school']);
  });
  test('months are preserved', () => {
    expect(bandsFor(m(6, 18))).toEqual(['baby', 'toddler']);
    expect(bandsFor(m(0, 6))).toEqual(['baby']);
    expect(bandsFor(m(13, 35))).toEqual(['toddler']);
  });
  test('a max with no min starts at 0', () => {
    expect(bandsFor({ max: 2, unit: 'years' })).toEqual(['baby', 'toddler']);
    expect(bandsFor({ max: 6, unit: 'months' })).toEqual(['baby']);
  });
  test('a min with no max is open-ended', () => {
    expect(bandsFor({ min: 2, unit: 'years' })).toEqual(['toddler', 'preschool', 'school']);
    expect(bandsFor({ min: 11, unit: 'years' })).toEqual(['school']);
  });
  test('boundaries at exactly 12, 36 and 72 months', () => {
    expect(bandsFor(m(0, 12))).toEqual(['baby']);
    expect(bandsFor(m(12, 36))).toEqual(['toddler']);
    expect(bandsFor(m(36, 72))).toEqual(['preschool']);
    expect(bandsFor(m(72, 144))).toEqual(['school']);
    expect(bandsFor(m(11, 13))).toEqual(['baby', 'toddler']);
    expect(bandsFor(m(35, 37))).toEqual(['toddler', 'preschool']);
    expect(bandsFor(m(71, 73))).toEqual(['preschool', 'school']);
    expect(bandsFor({ min: 72, unit: 'months' })).toEqual(['school']);
    expect(bandsFor({ max: 12, unit: 'months' })).toEqual(['baby']);
  });
  test('unknown or empty ranges match nothing', () => {
    expect(bandsFor({})).toEqual([]);
    expect(bandsFor()).toEqual([]);
    expect(bandsFor({ min: 5, max: 5, unit: 'years' })).toEqual([]);
    expect(bandsFor({ min: 14, unit: 'years' })).toEqual([]);
  });
});

test.describe('Cascais mapping', () => {
  test('zones map to bands and keep the source wording', () => {
    const none = cascaisAges({ faixas_etarias_ate_tres_anos: 'Não', faixas_etarias_ate_doze_anos: 'Não' });
    expect(none).toEqual({ ages: [], ageNote: undefined });
    expect(cascaisAges({ faixas_etarias_ate_tres_anos: 'Sim' })).toEqual({ ages: ['baby', 'toddler'], ageNote: { source: 'cascais', zones: ['upto3'] } });
    expect(cascaisAges({ faixas_etarias_ate_doze_anos: 'Sim' })).toEqual({ ages: ['preschool', 'school'], ageNote: { source: 'cascais', zones: ['upto12'] } });
    expect(cascaisAges({ faixas_etarias_ate_tres_anos: 'Sim', faixas_etarias_ate_doze_anos: 'Sim' }))
      .toEqual({ ages: ['baby', 'toddler', 'preschool', 'school'], ageNote: { source: 'cascais', zones: ['upto3', 'upto12'] } });
  });
  test('published data follows the rule; only Cascais has ages; Lisbon stays unknown', () => {
    expect(cascais.filter((p) => p.ages.length).length).toBeGreaterThan(0);
    for (const p of cascais) {
      const z = p.ageNote?.zones ?? [];
      expect(p.ages).toEqual([...new Set(z.flatMap((k) => ({ upto3: ['baby', 'toddler'], upto12: ['preschool', 'school'] })[k]))]);
      if (!p.ages.length) expect(p.ageNote).toBeUndefined();
    }
    for (const p of places.filter((p) => p.municipality === 'Lisboa')) { expect(p.ages).toEqual([]); expect(p.ageNote).toBeUndefined(); }
  });
});

test.describe('UI', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('.card').first()).toBeVisible();
    await openPanel(page);
    await page.selectOption('#muni', 'Cascais');
  });

  test('the 3–6 chip now returns Cascais playgrounds', async ({ page }) => {
    const expected = cascais.filter((p) => p.ages.includes('preschool')).length;
    expect(expected).toBeGreaterThan(0);
    await page.click('[data-age=preschool]');
    await expect.poll(() => count(page)).toBe(expected);
    await expect(page.locator('.card').first()).toContainText('Indicado para');
  });

  test('provider wording shows in Portuguese and English', async ({ page }) => {
    const both = cascais.find((p) => p.ageNote?.zones.length === 2);
    await openSearch(page);
    await page.fill('#q', both.name);
    const card = page.locator('.card', { hasText: both.name }).first();
    await expect(card).toContainText('Idades (segundo a Câmara de Cascais): zona até 3 anos · zona até 12 anos');
    await expect(card).toContainText('Indicado para: Bebé (0–1), 1–3 anos, 3–6 anos, 6–12 anos');
    await page.click('#lang');
    await expect(card).toContainText('Ages (per Cascais Municipality): area up to 3 · area up to 12');
    await expect(card).toContainText('Suitable for: Baby (0–1), 1–3 yrs, 3–6 yrs, 6–12 yrs');
  });

  test('unknown ages stay hidden and counted', async ({ page }) => {
    const unknown = places.filter((p) => p.municipality === 'Cascais' && !p.ages.length).length;
    expect(unknown).toBeGreaterThan(0);
    await page.click('[data-age=baby]');
    // Only places with NO age data count as "hidden: age not confirmed"; places with other known ages are simply filtered out.
    await expect(page.locator('#status')).toContainText(`${unknown} ocultos por falta de idade confirmada`);
    await expect(page.locator('.card:has-text("Idades: desconhecido")')).toHaveCount(0);
  });
});
