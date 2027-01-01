import { test, expect } from '@playwright/test';

const fakeClient = 'ca-pub-0000000000000000';
const enabled = process.env.PUBLIC_ADSENSE_CLIENT === fakeClient;
const script = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + fakeClient;

test('ads off keeps the default visit local', async ({ page, request }) => {
  test.skip(enabled);
  const external = [];
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).hostname === 'localhost') return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await page.goto('./');
  await expect(page.locator('#list .card').first()).toBeVisible();
  await expect(page.locator('.ad, #privacy-choices, script[src*="googlesyndication"]')).toHaveCount(0);
  expect((await request.get('./ads.txt')).status()).toBe(404);
  expect(external).toEqual([]);
});

test.describe('mocked advertising', () => {
  test.skip(!enabled, 'Run with fake publisher and slot IDs');
  test.beforeEach(async ({ page }) => {
    await page.route('**/*', (route) => (
      new URL(route.request().url()).hostname === 'localhost' ? route.continue() : route.abort()
    ));
  });

  test('one ad follows six cards, preserves its height and reopens choices', async ({ page }) => {
    await page.route(script, async (route) => {
      const ad = page.locator('#list > :nth-child(7).ad');
      await expect(ad).toBeVisible();
      const before = (await ad.boundingBox()).height;
      await route.fulfill({ contentType: 'text/javascript', body:
        'window.fakeAd = { mode: window.adsbygoogle.requestNonPersonalizedAds, args: [...window.adsbygoogle] };' +
        'document.querySelector(".adsbygoogle").dataset.adStatus = "filled";' +
        'window.googlefc.showRevocationMessage = () => document.body.dataset.choices = "open";' +
        'const q = window.googlefc.callbackQueue; const push = q.push.bind(q); q.push = (x) => {const result = push(x); x.CONSENT_API_READY?.(); return result;};'
      });
      expect((await ad.boundingBox()).height).toBe(before);
    });
    await page.goto('./');
    await expect(page.locator('.adsbygoogle')).toHaveAttribute('data-ad-status', 'filled');
    await expect(page.locator('.ad')).toHaveCount(1);
    expect(await page.evaluate(() => window.fakeAd)).toEqual({ mode: 1, args: [{}] });
    await page.locator('#privacy-choices').click();
    await expect(page.locator('body')).toHaveAttribute('data-choices', 'open');
    await page.locator('#lang').click();
    await expect(page.locator('.ad-label')).toHaveText('Advertisement');
  });

  test('a blocked script closes the ad and leaves cards usable', async ({ page }) => {
    await page.route(script, (route) => route.abort());
    await page.goto('./');
    await expect(page.locator('.ad[hidden]')).toBeAttached();
    await expect(page.locator('.adsbygoogle')).toHaveCount(0);
    await expect(page.locator('#list .card').first()).toBeVisible();
  });
});
