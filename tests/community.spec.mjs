import { test, expect } from '@playwright/test';
import community, { prepareCommunity } from '../scripts/community.mjs';
import { openSearch } from './fixtures/plan012.mjs';

test('approved comments have only public fields and missing places stay hidden', () => {
  const review = {date:'2026-12-14', text:' Test ', email:'private@example.org'};
  const data = prepareCommunity([{id:'one'}], {}, {one:[review], two:[review]});
  expect(data.comments).toEqual({one:[{date:review.date,text:'Test'}]});
  expect(() => prepareCommunity([{id:'one'}], {}, {one:[{...review,text:' '}]})).toThrow();
  const invalid = {value:'free', url:'javascript:void(0)', checked:review.date, evidence:'Test'};
  expect(() => prepareCommunity([{id:'one'}], {one:{parking:invalid}}, {})).toThrow();
  expect(Object.values(community.amenities).some(facts => Object.keys(facts).length === 4)).toBe(true);
});

test('free text and optional observations can be copied without submitting or tracking', async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {value:{
    writeText: async text => {window.copied = text;}
  }}));
  await page.goto('./');
  const panel = page.locator('[data-community]').first();
  await panel.locator('summary').click();
  await panel.getByText('Copiar mensagem').click();
  await expect(panel.getByRole('alert')).toBeVisible();
  await panel.locator('textarea').fill('Ótimo & perto <b>teste</b>');
  await panel.locator('[name=hasShade]').selectOption({label:'Sim'});
  await panel.getByText('Copiar mensagem').click();
  await expect(panel.locator('output')).toHaveText('Mensagem copiada');
  const copied = await page.evaluate(() => window.copied);
  expect(copied).toContain(await panel.getAttribute('data-community'));
  expect(copied).toContain('Ótimo & perto <b>teste</b>');
  expect(copied).toContain('Sombra · Sim');
  expect(copied).not.toContain('Não sei');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.click('#lang');
  await expect(panel.locator('summary')).toHaveText('Comments and corrections');
});

test('approved text is rendered literally and has a removal channel', async ({page}) => {
  const text = '<img src=x onerror=alert(1)>';
  const id = 'cs-pi-66';
  await page.route('**/pequenos-passos/', async route => {
    const response = await route.fetch();
    const data = JSON.stringify({...community, comments:{[id]:[{date:'2026-12-14', text}]}}).replace(/</g,'\\u003c');
    const body = (await response.text()).replace(/(<script[^>]+id="community"[^>]*>).*?<\/script>/s,
      (_, start) => start + data + '</script>');
    await route.fulfill({response,body});
  });
  await page.goto('./');
  await openSearch(page);
  await page.locator('#q').fill('Ribeira dos Mochos');
  const panel = page.locator('[data-community="cs-pi-66"]');
  await panel.locator('summary').click();
  await expect(panel.locator('article p')).toHaveText(text);
  await expect(panel.locator('article img')).toHaveCount(0);
  if (process.env.PUBLIC_CONTACT_EMAIL) {
    await expect(panel.locator('article a')).toHaveAttribute('href', /^mailto:.*cs-pi-66/);
    await expect(panel.locator('strong')).toHaveText(process.env.PUBLIC_CONTACT_EMAIL);
  } else {
    await expect(panel.locator('article a')).toHaveCount(0);
    await expect(panel.locator('form')).toContainText('Ainda não recebemos');
  }
});
