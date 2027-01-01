import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { siteConfig } from '../scripts/site-config.mjs';

const CLIENT = 'ca-pub-1234567890123456';
const ADS_TXT = 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n';
const OFF = { client: '', slot: '' };

test('defaults are today’s address with ads off', () => {
  expect(siteConfig({})).toEqual({ site: 'https://bcosmico.github.io', base: '/pequenos-passos/', ads: OFF, adsTxt: null });
});

test('blank values are the same as unset', () => {
  const blank = { SITE_URL: '  ', BASE_PATH: '', PUBLIC_ADSENSE_CLIENT: ' ', PUBLIC_ADSENSE_SLOT: '\n' };
  expect(siteConfig(blank)).toEqual(siteConfig({}));
});

test('another address, at the root or under a path', () => {
  expect(siteConfig({ SITE_URL: 'https://example.pages.dev/', BASE_PATH: '/' })).toMatchObject({ site: 'https://example.pages.dev', base: '/' });
  for (const value of ['name', '/name', 'name/', ' /name/ ']) expect(siteConfig({ BASE_PATH: value }).base).toBe('/name/');
  expect(siteConfig({ BASE_PATH: '/a/b' }).base).toBe('/a/b/');
  expect(siteConfig({ SITE_URL: 'http://localhost:4321' }).site).toBe('http://localhost:4321');
});

test('SITE_URL must be an https origin', () => {
  for (const url of ['http://example.com', 'example.com', 'ftp://example.com', 'https://', 'http://localhost.example.com', 'https://exa mple.com']) {
    expect(() => siteConfig({ SITE_URL: url }), url).toThrow(/Invalid SITE_URL/);
  }
  for (const url of ['https://example.com/app', 'https://example.com/app/..', 'https://example.com?', 'https://example.com/?a=1', 'https://example.com#x']) {
    expect(() => siteConfig({ SITE_URL: url }), url).toThrow(/put the path in BASE_PATH/);
  }
  expect(() => siteConfig({ SITE_URL: 'https://user:hunter2@example.com' })).toThrow(/credentials/);
  expect(() => siteConfig({ SITE_URL: 'https://user:hunter2@example.com' })).not.toThrow(/hunter2/);
});

test('BASE_PATH must be a plain path', () => {
  for (const path of ['..', '/a/../b', '//', '/a//b', '/a b/', '/a?x=1', '/a#x', '/./', 'https://example.com/', 'C:/Program Files/Git/', 'a\\b']) {
    expect(() => siteConfig({ BASE_PATH: path }), path).toThrow(/Invalid BASE_PATH/);
  }
});

test('ad values must have the AdSense shape', () => {
  for (const client of ['pub-1234567890123456', 'ca-pub-123', `${CLIENT}7`, 'CA-PUB-1234567890123456', `${CLIENT}"`]) {
    expect(() => siteConfig({ PUBLIC_ADSENSE_CLIENT: client }), client).toThrow(/Invalid PUBLIC_ADSENSE_CLIENT/);
  }
  for (const slot of ['abc', '12 34', '-1', '1.5']) {
    expect(() => siteConfig({ PUBLIC_ADSENSE_SLOT: slot }), slot).toThrow(/Invalid PUBLIC_ADSENSE_SLOT/);
  }
});

test('ads need both values; ads.txt needs only the client', () => {
  expect(siteConfig({ PUBLIC_ADSENSE_CLIENT: ` ${CLIENT} `, PUBLIC_ADSENSE_SLOT: '987' }))
    .toMatchObject({ ads: { client: CLIENT, slot: '987' }, adsTxt: ADS_TXT });
  expect(siteConfig({ PUBLIC_ADSENSE_CLIENT: CLIENT })).toMatchObject({ ads: OFF, adsTxt: ADS_TXT });
  expect(siteConfig({ PUBLIC_ADSENSE_SLOT: '987' })).toMatchObject({ ads: OFF, adsTxt: null });
});

test.describe('workflow', () => {
  const workflow = parse(readFileSync(new URL('../.github/workflows/refresh.yml', import.meta.url), 'utf8'));
  const { refresh, deploy, cloudflare } = workflow.jobs;
  const step = (job, run) => job.steps.find((s) => s.run?.includes(run));
  const address = ['SITE_URL', 'BASE_PATH'];

  test('the import never sees the build address', () => {
    for (const env of [workflow.env, refresh.env, cloudflare.env, step(refresh, 'npm run import').env]) {
      for (const name of address) expect(Object.keys(env ?? {})).not.toContain(name);
    }
    for (const name of address) expect(Object.keys(step(refresh, 'npm run build').env)).not.toContain(name);
  });

  test('ad values reach only the Cloudflare build, never GitHub Pages', () => {
    expect(JSON.stringify([workflow.env, refresh, deploy])).not.toContain('ADSENSE');
    expect(step(cloudflare, 'npm run build').env).toMatchObject({
      PUBLIC_ADSENSE_CLIENT: '${{ vars.PUBLIC_ADSENSE_CLIENT }}', PUBLIC_ADSENSE_SLOT: '${{ vars.PUBLIC_ADSENSE_SLOT }}' });
  });

  test('the Cloudflare job is off by default and cannot hold back or fail the GitHub deploy', () => {
    const off = "vars.CLOUDFLARE_PAGES_PROJECT != ''";
    expect(cloudflare.if).toBe(off);
    expect(cloudflare['continue-on-error']).toBe(true); // recovery only counts successful runs
    expect(deploy.needs).toBe('refresh');
    const upload = refresh.steps.find((s) => s.uses?.startsWith('actions/upload-artifact@'));
    expect(upload.if).toBe(off);
    expect(upload['continue-on-error']).toBe(true);
  });

  test('the Cloudflare job reuses the imported data and keeps its secrets on the deploy step', () => {
    expect(step(cloudflare, 'npm run import')).toBeUndefined();
    expect(step(cloudflare, 'npm run build').env).toMatchObject({ SITE_URL: '${{ vars.CLOUDFLARE_SITE_URL }}', BASE_PATH: '/' });
    expect(step(cloudflare, 'npm run verify-dist')).toBeDefined();
    const deployStep = step(cloudflare, 'wrangler');
    expect(deployStep.run).toMatch(/wrangler@\d+\.\d+\.\d+ pages deploy dist/);
    expect(cloudflare.steps.filter((s) => JSON.stringify(s).includes('secrets.'))).toEqual([deployStep]);
    expect(cloudflare.permissions).toEqual({ contents: 'read' });
  });
});
