// Snapshot the Lisbon forecast from DWD (MOSMIX station 08579) during the scheduled build. Keep visitor IPs local.
import { get } from 'node:https';
import { crc32, inflateRawSync } from 'node:zlib';

const KMZ_URL = 'https://opendata.dwd.de/weather/local_forecasts/mos/MOSMIX_L/single_stations/08579/kml/MOSMIX_L_LATEST_08579.kmz';
const STATION = '08579';
const SOURCE = 'dwd-mosmix-08579';
const MAX_DOWNLOAD = 1 << 20; // bytes of KMZ we accept
const MAX_UNPACKED = 8 << 20; // bytes of KML we accept
const TIMEOUT_MS = 8000;
const lisbonDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' });

// Resolves to the KMZ bytes. Only status 200 is accepted; no redirects, no identifying headers.
export function fetchKmz(url = KMZ_URL, { get: httpGet = get, timeoutMs = TIMEOUT_MS, maxBytes = MAX_DOWNLOAD } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpGet(url, { agent: false }, response => {
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error('DWD status ' + response.statusCode));
        return;
      }
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) {
          reject(new Error('DWD download too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
    const timer = setTimeout(() => req.destroy(new Error('DWD timeout')), timeoutMs);
    req.once('close', () => clearTimeout(timer));
  });
}

function need(buffer, offset, length) {
  if (offset < 0 || offset + length > buffer.length) throw new Error('zip offset out of range');
}

// Reads the single .kml entry of a one-entry zip with node:zlib. Returns its text (ISO-8859-1).
function unzipKml(zip) {
  let end = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff) && end < 0; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) end = i;
  }
  if (end < 0) throw new Error('no zip directory');
  if (zip.readUInt16LE(end + 10) !== 1) throw new Error('zip must have exactly one entry');
  const central = zip.readUInt32LE(end + 16);
  need(zip, central, 46);
  if (zip.readUInt32LE(central) !== 0x02014b50) throw new Error('bad zip directory');
  const flags = zip.readUInt16LE(central + 8);
  const method = zip.readUInt16LE(central + 10);
  const crc = zip.readUInt32LE(central + 16);
  const packedSize = zip.readUInt32LE(central + 20);
  const size = zip.readUInt32LE(central + 24);
  const local = zip.readUInt32LE(central + 42);
  if (flags & 1 || packedSize === 0xffffffff || size === 0xffffffff) throw new Error('unsupported zip');
  if (size > MAX_UNPACKED) throw new Error('DWD file too large unpacked');
  need(zip, local, 30);
  if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error('bad zip entry');
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  need(zip, start, packedSize);
  const packed = zip.subarray(start, start + packedSize);
  let kml;
  if (method === 0) kml = packed;
  else if (method === 8) kml = inflateRawSync(packed, { maxOutputLength: MAX_UNPACKED });
  else throw new Error('unsupported zip method ' + method);
  if (kml.length !== size) throw new Error('KML size mismatch');
  if (crc32(kml) !== crc) throw new Error('KML checksum mismatch');
  return kml.toString('latin1');
}

// "-" and non-finite numbers are missing.
function number(text) {
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

// Values of one element, one per time step. A count mismatch means the file is unusable.
function values(text, element, steps) {
  const match = text.match(new RegExp(`<dwd:Forecast dwd:elementName="${element}">\\s*<dwd:value>([^<]*)</dwd:value>`));
  if (!match) throw new Error(`no ${element} values`);
  const list = match[1].trim().split(/\s+/);
  if (list.length !== steps) throw new Error(`${element} has ${list.length} values for ${steps} steps`);
  return list;
}

// Kelvin to one-decimal Celsius. Rounding to hundredths first removes float noise; `|| 0` avoids -0.
const celsius = kelvin => Math.round(Math.round((kelvin - 273.15) * 100) / 10) / 10 || 0;

function parseKml(text) {
  if (text.match(/<kml:name>([^<]+)<\/kml:name>/)?.[1] !== STATION) throw new Error('wrong station');
  const issued = new Date(text.match(/<dwd:IssueTime>([^<]+)<\/dwd:IssueTime>/)?.[1] ?? '');
  // Match the opening tag only: a looser pattern also matches closing tags and misaligns the values.
  const steps = [...text.matchAll(/<dwd:TimeStep>([^<]+)<\/dwd:TimeStep>/g)].map(match => match[1]);
  if (Number.isNaN(issued.getTime()) || steps.length === 0) throw new Error('no issue time or steps');
  const tx = values(text, 'TX', steps.length);
  const rain = values(text, 'Rh02', steps.length);
  const data = [];
  steps.forEach((step, i) => {
    if (!step.endsWith('T18:00:00.000Z')) return;
    const entry = { forecastDate: lisbonDay.format(new Date(step)) };
    const probability = number(rain[i]);
    if (probability !== null && probability >= 0 && probability <= 100) entry.precipitaProb = probability;
    const kelvin = number(tx[i]);
    if (kelvin !== null) entry.tMax = celsius(kelvin);
    if ('precipitaProb' in entry || 'tMax' in entry) data.push(entry);
  });
  if (data.length === 0) throw new Error('no usable day');
  return { issued: issued.toISOString(), data };
}

export async function forecast(request = fetchKmz, now = new Date()) {
  try {
    const text = unzipKml(await request(KMZ_URL));
    return { fetchedAt: now.toISOString(), source: SOURCE, ...parseKml(text) };
  } catch (error) {
    console.warn('DWD forecast unavailable', error.message);
    return { fetchedAt: null, data: [] };
  }
}
