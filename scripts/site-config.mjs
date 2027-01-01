// Public build settings: where the site will live, and the optional AdSense IDs. None of them is a secret.
// Pure function over an environment object; astro.config.mjs calls it once per build. See docs/hosting.md.
// NOTE: scripts/recovery.mjs also reads SITE_URL, during the import, with a different meaning (the full URL of the
// live site that holds the previous data). Only set SITE_URL for `astro build`, never for `npm run import`.

export const DEFAULT_SITE = 'https://bcosmico.github.io';
export const DEFAULT_BASE = '/pequenos-passos/';
const ADSENSE_SELLER_ID = 'f08c47fec0942fa0'; // Google's fixed certification authority ID, the same for every publisher

// Unset, empty and blank all mean "not set".
const read = (env, name) => String(env[name] ?? '').trim();

// Messages never echo the value: CI logs are public and a pasted value may hold a secret.
const fail = (name, rule) => { throw new Error(`Invalid ${name}: ${rule}`); };

function siteOrigin(value) {
  if (!value) return DEFAULT_SITE;
  const rule = 'use only the origin, such as https://example.pages.dev';
  const match = /^(https?):\/\/([^/\\?#\s]+)([\s\S]*)$/i.exec(value);
  if (!match) fail('SITE_URL', rule);
  const [, , authority, rest] = match;
  if (authority.includes('@')) fail('SITE_URL', `credentials are not allowed; ${rule}`);
  // Checked on the raw text, because the URL parser silently drops an empty "?" or "#" and resolves "..".
  if (rest !== '' && rest !== '/') fail('SITE_URL', `no path, query or hash; put the path in BASE_PATH`);
  let url;
  try { url = new URL(value); } catch { fail('SITE_URL', rule); }
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    fail('SITE_URL', 'it must start with https:// (http is allowed only for localhost)');
  }
  return url.origin;
}

function basePath(value) {
  if (!value) return DEFAULT_BASE;
  // The character list also catches Git Bash rewriting "/" into a Windows path such as C:/Program Files/Git/.
  if (!/^[A-Za-z0-9._~/-]+$/.test(value) || value.includes('..') || value.includes('//') || value.split('/').includes('.')) {
    fail('BASE_PATH', 'use a plain path such as / or /name/ (no "..", "//", spaces, query or hash)');
  }
  return `${value.startsWith('/') ? '' : '/'}${value}${value.endsWith('/') ? '' : '/'}`;
}

export function siteConfig(env = process.env) {
  const client = read(env, 'PUBLIC_ADSENSE_CLIENT');
  const slot = read(env, 'PUBLIC_ADSENSE_SLOT');
  if (client && !/^ca-pub-\d{16}$/.test(client)) fail('PUBLIC_ADSENSE_CLIENT', 'leave it empty or use ca-pub- followed by 16 digits');
  if (slot && !/^\d+$/.test(slot)) fail('PUBLIC_ADSENSE_SLOT', 'leave it empty or use digits only');
  const on = Boolean(client && slot); // a slot without a client means ads are off: removing the client is the rollback
  return {
    site: siteOrigin(read(env, 'SITE_URL')),
    base: basePath(read(env, 'BASE_PATH')),
    ads: { client: on ? client : '', slot: on ? slot : '' },
    // Written with a client alone, because AdSense reviews a site before an ad slot exists.
    adsTxt: client ? `google.com, ${client.slice('ca-'.length)}, DIRECT, ${ADSENSE_SELLER_ID}\n` : null,
  };
}
